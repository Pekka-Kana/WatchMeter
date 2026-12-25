import { afterEach, describe, expect, it, vi } from 'vitest'
import type { TimeSyncState } from '../types'
import {
  createDeviceFallbackState,
  DEFAULT_TIME_PROVIDERS,
  getReferenceTimeMs,
  getUncertaintyMs,
  isAnchorBroken,
  MAX_SYNC_AGE_MS,
  parseCloudflareTrace,
  parseGetTimeApi,
  parseTimeNow,
  resolveSyncResult,
  selectBestSample,
  syncReferenceTime,
  type TimeProbeSample,
} from './timeSync'

describe('time provider parsers', () => {
  it('parses gettimeapi.dev microsecond date + time accurately', () => {
    const sample = JSON.stringify({
      timestamp: 1798008338,
      time: '06:45:38.447145',
      date: '2026-12-23',
      timezone: 'UTC',
      iso8601: '2026-12-23T06:45:38Z',
    })
    expect(parseGetTimeApi(sample)).toEqual({
      utcMs: Date.UTC(2026, 11, 23, 6, 45, 38, 447),
      isWholeSecond: false,
    })
  })

  it('parses time.now microsecond utc_datetime accurately', () => {
    const sample = JSON.stringify({
      utc_datetime: '2026-12-23T06:46:10.802680Z',
    })
    expect(parseTimeNow(sample)).toEqual({
      utcMs: Date.UTC(2026, 11, 23, 6, 46, 10, 802),
      isWholeSecond: false,
    })
  })

  it('parses Cloudflare trace and adds +500ms midpoint correction for whole-second values', () => {
    const wholeSec = parseCloudflareTrace('fl=520\nts=1798008357.000\ncolo=AMS\n')
    expect(wholeSec).toEqual({ utcMs: 1798008357500, isWholeSecond: true })

    const subSec = parseCloudflareTrace('fl=520\nts=1798008357.245\ncolo=AMS\n')
    expect(subSec).toEqual({ utcMs: 1798008357245, isWholeSecond: false })
  })
})

describe('selectBestSample', () => {
  it('rejects high-RTT outlier probes and picks median of fast probes', () => {
    const samples: TimeProbeSample[] = [
      {
        serverUtcMs: 1000,
        rttMs: 420, // huge spike outlier
        perfBaseUtcMs: 50_250,
        wallOffsetMs: 250,
        precisionPenaltyMs: 0,
      },
      {
        serverUtcMs: 1000,
        rttMs: 40,
        perfBaseUtcMs: 50_010,
        wallOffsetMs: 10,
        precisionPenaltyMs: 0,
      },
      {
        serverUtcMs: 1000,
        rttMs: 48,
        perfBaseUtcMs: 50_018,
        wallOffsetMs: 18,
        precisionPenaltyMs: 0,
      },
      {
        serverUtcMs: 1000,
        rttMs: 44,
        perfBaseUtcMs: 50_014,
        wallOffsetMs: 14,
        precisionPenaltyMs: 0,
      },
    ]

    const best = selectBestSample(samples)
    expect(best).not.toBeNull()
    expect(best!.perfBaseUtcMs).toBe(50_014)
    expect(best!.bestRttMs).toBe(40)
    expect(best!.uncertaintyMs).toBe(20)
  })
})

describe('whole-second time servers', () => {
  afterEach(() => vi.unstubAllGlobals())

  const wholeSecondIso = () => `${new Date().toISOString().slice(0, 19)}Z`

  it('reports honest uncertainty when only whole seconds are available', async () => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ iso8601: wholeSecondIso() })))
    const state = await syncReferenceTime([DEFAULT_TIME_PROVIDERS[0]])
    expect(state.sourceKind).toBe('http')
    expect(state.uncertaintyMs).toBeGreaterThanOrEqual(500)
    expect(Math.abs(getReferenceTimeMs(state) - Date.now())).toBeLessThanOrEqual(
      state.uncertaintyMs! + 50,
    )
  })

  it('prefers a later provider with sub-second precision', async () => {
    vi.stubGlobal('fetch', async (url: string) =>
      url.includes('gettimeapi')
        ? new Response(JSON.stringify({ iso8601: wholeSecondIso() }))
        : new Response(JSON.stringify({ utc_datetime: new Date().toISOString() })),
    )
    const state = await syncReferenceTime()
    expect(state.providerName).toBe('time.now')
    expect(state.uncertaintyMs).toBeLessThan(500)
  })

  it('discards probes during which the device slept', async () => {
    const realNow = Date.now
    let sleptMs = 0
    const spy = vi.spyOn(Date, 'now').mockImplementation(() => realNow() + sleptMs)
    vi.stubGlobal('fetch', async () => {
      sleptMs += 60_000
      return new Response(JSON.stringify({ utc_datetime: new Date(Date.now()).toISOString() }))
    })
    const state = await syncReferenceTime([DEFAULT_TIME_PROVIDERS[1]])
    spy.mockRestore()
    expect(state.sourceKind).toBe('device')
  })
})

describe('anchor health', () => {
  const synced: TimeSyncState = {
    status: 'synced',
    sourceKind: 'http',
    providerName: 'gettimeapi.dev',
    perfBaseUtcMs: 1_000_000,
    uncertaintyMs: 20,
    rttMs: 40,
    deviceOffsetMs: 0,
    syncedAtPerfMs: 1_000,
    syncedAtWallMs: 1_001_000,
  }
  const device = createDeviceFallbackState('offline')

  it('detects a monotonic clock that paused while the device slept', () => {
    expect(isAnchorBroken(synced, 61_000, 1_061_000)).toBe(false)
    // One hour of real time passed but performance.now() only advanced a minute
    expect(isAnchorBroken(synced, 61_000, 1_001_000 + 3_600_000)).toBe(true)
  })

  it('keeps a valid sync when a re-sync fails', () => {
    const kept = resolveSyncResult(synced, device, 61_000, 1_061_000)
    expect(kept).toMatchObject({ status: 'synced', sourceKind: 'http', perfBaseUtcMs: 1_000_000 })
    expect(kept.errorMessage).toBeTruthy()
  })

  it('drops a sync that is too old or broken, and always takes a new network sync', () => {
    const old = 1_000 + MAX_SYNC_AGE_MS
    expect(resolveSyncResult(synced, device, old, 1_000_000 + old)).toBe(device)
    expect(resolveSyncResult(synced, device, 61_000, 5_000_000)).toBe(device)
    const fresh = { ...synced, perfBaseUtcMs: 2 }
    expect(resolveSyncResult(synced, fresh, 61_000, 1_061_000)).toBe(fresh)
  })

  it('widens uncertainty as the sync ages', () => {
    expect(getUncertaintyMs(synced, 1_000)).toBe(20)
    expect(getUncertaintyMs(synced, 1_000 + 3_600_000)).toBe(200)
    expect(getUncertaintyMs(device)).toBeNull()
  })
})
