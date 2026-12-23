import { describe, expect, it } from 'vitest'
import {
  parseCloudflareTrace,
  parseGetTimeApi,
  parseTimeNow,
  selectBestSample,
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
    expect(parseGetTimeApi(sample)).toBe(Date.UTC(2026, 11, 23, 6, 45, 38, 447))
  })

  it('parses time.now microsecond utc_datetime accurately', () => {
    const sample = JSON.stringify({
      utc_datetime: '2026-12-23T06:46:10.802680Z',
    })
    expect(parseTimeNow(sample)).toBe(Date.UTC(2026, 11, 23, 6, 46, 10, 802))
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
