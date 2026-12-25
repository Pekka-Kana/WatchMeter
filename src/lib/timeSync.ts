import type { TimeSyncState } from '../types'

export interface TimeProbeSample {
  serverUtcMs: number
  rttMs: number
  /** perfBaseUtcMs = (serverUtcMs + rttMs / 2) - t1PerfMs */
  perfBaseUtcMs: number
  wallOffsetMs: number
  precisionPenaltyMs: number
}

export interface TimeProvider {
  id: string
  name: string
  url: string
  parseResponse: (text: string) => ParsedTime | null
}

export interface ParsedTime {
  utcMs: number
  /** Server only reported whole seconds; utcMs is corrected to the midpoint of that second */
  isWholeSecond: boolean
}

/** Half-width of the error when a server only reports whole seconds */
const WHOLE_SECOND_PENALTY_MS = 500

/** Parse an ISO timestamp, noting whether it carries sub-second precision. */
function parseIsoTime(iso: string): ParsedTime | null {
  // Trim sub-millisecond digits so Date.parse handles it reliably across engines
  const ms = Date.parse(iso.replace(/(\.\d{3})\d+/, '$1'))
  if (!Number.isFinite(ms)) return null
  const isWholeSecond = !/:\d{2}\.\d+/.test(iso)
  return { utcMs: isWholeSecond ? ms + WHOLE_SECOND_PENALTY_MS : ms, isWholeSecond }
}

/**
 * Parse https://gettimeapi.dev/v1/time?timezone=UTC
 * Uses date + time fields for microsecond precision (iso8601 is truncated to whole seconds).
 */
export function parseGetTimeApi(text: string): ParsedTime | null {
  try {
    const data = JSON.parse(text) as { date?: string; time?: string; iso8601?: string }
    if (data.date && data.time) {
      const parsed = parseIsoTime(`${data.date}T${data.time}Z`)
      if (parsed) return parsed
    }
    return data.iso8601 ? parseIsoTime(data.iso8601) : null
  } catch {
    return null
  }
}

/**
 * Parse https://time.now/developer/api/timezone/Etc/UTC
 * Uses utc_datetime with microsecond precision.
 */
export function parseTimeNow(text: string): ParsedTime | null {
  try {
    const data = JSON.parse(text) as { utc_datetime?: string; datetime?: string }
    const raw = data.utc_datetime ?? data.datetime
    return raw ? parseIsoTime(raw) : null
  } catch {
    return null
  }
}

/**
 * Parse Cloudflare /cdn-cgi/trace response (ts=1798008357.000).
 * When fractional part is .000 (whole-second truncated), adds +500 ms midpoint correction.
 */
export function parseCloudflareTrace(text: string): ParsedTime | null {
  const match = text.match(/^ts=(\d+)(?:\.(\d+))?$/m)
  if (!match) return null
  const wholeSec = Number(match[1])
  const fracStr = match[2] ?? '000'
  if (!Number.isFinite(wholeSec)) return null
  const isWholeSecond = /^0+$/.test(fracStr)
  const fracMs = isWholeSecond ? 500 : Number(fracStr.padEnd(3, '0').slice(0, 3))
  return { utcMs: wholeSec * 1000 + fracMs, isWholeSecond }
}

export const DEFAULT_TIME_PROVIDERS: TimeProvider[] = [
  {
    id: 'gettimeapi',
    name: 'gettimeapi.dev',
    url: 'https://gettimeapi.dev/v1/time?timezone=UTC',
    parseResponse: parseGetTimeApi,
  },
  {
    id: 'timenow',
    name: 'time.now',
    url: 'https://time.now/developer/api/timezone/Etc/UTC',
    parseResponse: parseTimeNow,
  },
  {
    id: 'cloudflare',
    name: 'Cloudflare Edge',
    url: 'https://1.1.1.1/cdn-cgi/trace',
    parseResponse: parseCloudflareTrace,
  },
]

/**
 * Select the best offset estimate from multiple RTT-measured probes (Cristian's algorithm).
 * Keeps probes within 1.5x + 25ms of minimum RTT and returns the median perfBaseUtcMs.
 */
export function selectBestSample(samples: TimeProbeSample[]): {
  perfBaseUtcMs: number
  wallOffsetMs: number
  bestRttMs: number
  uncertaintyMs: number
} | null {
  if (samples.length === 0) return null
  const sortedByRtt = [...samples].sort((a, b) => a.rttMs - b.rttMs)
  const minRtt = sortedByRtt[0].rttMs
  const rttCutoff = minRtt * 1.5 + 25
  const good = sortedByRtt.filter((s) => s.rttMs <= rttCutoff)

  const byOffset = [...good].sort((a, b) => a.perfBaseUtcMs - b.perfBaseUtcMs)
  const mid = Math.floor(byOffset.length / 2)
  const chosen =
    byOffset.length % 2 === 1
      ? byOffset[mid]
      : {
          ...byOffset[mid],
          perfBaseUtcMs: (byOffset[mid - 1].perfBaseUtcMs + byOffset[mid].perfBaseUtcMs) / 2,
          wallOffsetMs: (byOffset[mid - 1].wallOffsetMs + byOffset[mid].wallOffsetMs) / 2,
        }

  return {
    perfBaseUtcMs: chosen.perfBaseUtcMs,
    wallOffsetMs: chosen.wallOffsetMs,
    bestRttMs: Math.round(minRtt),
    uncertaintyMs: Math.max(
      5,
      Math.round(minRtt / 2 + Math.max(...good.map((s) => s.precisionPenaltyMs))),
    ),
  }
}

async function probeOnce(
  provider: TimeProvider,
  timeoutMs = 3500,
): Promise<TimeProbeSample | null> {
  const controller = new AbortController()
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs)
  try {
    const t0Perf = performance.now()
    const response = await fetch(provider.url, {
      method: 'GET',
      cache: 'no-store',
      mode: 'cors',
      signal: controller.signal,
    })
    if (!response.ok) return null
    const text = await response.text()
    const t1Perf = performance.now()
    const wallAtT1 = Date.now()
    const parsed = provider.parseResponse(text)
    if (parsed === null) return null
    const serverUtcMs = parsed.utcMs

    const rttMs = Math.max(0, t1Perf - t0Perf)
    const estimatedUtcAtT1 = serverUtcMs + rttMs / 2
    return {
      serverUtcMs,
      rttMs,
      perfBaseUtcMs: estimatedUtcAtT1 - t1Perf,
      wallOffsetMs: estimatedUtcAtT1 - wallAtT1,
      precisionPenaltyMs: parsed.isWholeSecond ? WHOLE_SECOND_PENALTY_MS : 0,
    }
  } catch {
    return null
  } finally {
    globalThis.clearTimeout(timer)
  }
}

export function createDeviceFallbackState(errorMessage?: string): TimeSyncState {
  const nowPerf = performance.now()
  const nowWall = Date.now()
  return {
    status: 'fallback',
    sourceKind: 'device',
    providerName: 'Device clock',
    perfBaseUtcMs: nowWall - nowPerf,
    uncertaintyMs: null,
    rttMs: null,
    deviceOffsetMs: 0,
    syncedAtPerfMs: nowPerf,
    syncedAtWallMs: nowWall,
    errorMessage,
  }
}

/** performance.now() and Date.now() may disagree by this much before the anchor is distrusted */
const MAX_CLOCK_DIVERGENCE_MS = 250
/** How long a good sync may be kept when re-syncing fails */
export const MAX_SYNC_AGE_MS = 60 * 60 * 1000
/** Allowance for oscillator drift since the last sync (50 ppm) */
const OSCILLATOR_DRIFT = 50e-6

/**
 * performance.now() can stop while a device sleeps, which leaves the monotonic anchor
 * behind real time. Date.now() keeps going, so a gap between the two exposes it.
 */
export function isAnchorBroken(
  sync: TimeSyncState,
  perfNow: number = performance.now(),
  wallNow: number = Date.now(),
): boolean {
  if (sync.syncedAtPerfMs === null || sync.syncedAtWallMs === null) return false
  const perfElapsed = perfNow - sync.syncedAtPerfMs
  const wallElapsed = wallNow - sync.syncedAtWallMs
  return Math.abs(wallElapsed - perfElapsed) > MAX_CLOCK_DIVERGENCE_MS
}

/** Keep a still-valid network sync when a re-sync attempt could only offer the device clock. */
export function resolveSyncResult(
  prev: TimeSyncState,
  next: TimeSyncState,
  perfNow: number = performance.now(),
  wallNow: number = Date.now(),
): TimeSyncState {
  const prevIsUsable =
    prev.sourceKind === 'http' &&
    prev.syncedAtPerfMs !== null &&
    perfNow - prev.syncedAtPerfMs < MAX_SYNC_AGE_MS &&
    !isAnchorBroken(prev, perfNow, wallNow)
  if (next.sourceKind === 'http' || !prevIsUsable) return next
  return { ...prev, status: 'synced', errorMessage: 'Re-sync failed — keeping the last sync' }
}

/** Sync uncertainty including possible clock drift since the sync completed. */
export function getUncertaintyMs(
  sync: TimeSyncState,
  perfNow: number = performance.now(),
): number | null {
  if (sync.uncertaintyMs === null || sync.syncedAtPerfMs === null) return sync.uncertaintyMs
  return Math.round(sync.uncertaintyMs + Math.max(0, perfNow - sync.syncedAtPerfMs) * OSCILLATOR_DRIFT)
}

/**
 * Synchronize browser monotonic clock against the first reachable HTTPS time provider.
 * A provider that only reports whole seconds is used only if no precise one answers.
 * Performs 1 warm-up fetch (connection reuse) + 3 measurement probes for RTT filtering.
 */
export async function syncReferenceTime(
  providers: TimeProvider[] = DEFAULT_TIME_PROVIDERS,
): Promise<TimeSyncState> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return createDeviceFallbackState('Offline — using device clock')
  }

  let coarse: TimeSyncState | null = null

  for (const provider of providers) {
    const startPerf = performance.now()
    const startWall = Date.now()
    // Warm-up request establishes TLS/HTTP2 so subsequent RTT probes reflect clean latency
    const warmup = await probeOnce(provider, 3500)
    if (!warmup) continue

    const samples: TimeProbeSample[] = []
    for (let i = 0; i < 3; i++) {
      const sample = await probeOnce(provider, 3000)
      if (sample) samples.push(sample)
    }

    // Use measured samples if available, otherwise fall back to the warm-up probe
    const chosen = selectBestSample(samples.length > 0 ? samples : [warmup])
    if (!chosen) continue

    const nowPerf = performance.now()
    const state: TimeSyncState = {
      status: 'synced',
      sourceKind: 'http',
      providerName: provider.name,
      perfBaseUtcMs: chosen.perfBaseUtcMs,
      uncertaintyMs: chosen.uncertaintyMs,
      rttMs: chosen.bestRttMs,
      deviceOffsetMs: Math.round(chosen.wallOffsetMs),
      syncedAtPerfMs: nowPerf,
      syncedAtWallMs: Date.now(),
    }
    // Device slept or its clock was changed mid-probe: these samples can't be trusted
    if (isAnchorBroken({ ...state, syncedAtPerfMs: startPerf, syncedAtWallMs: startWall })) continue
    if (chosen.uncertaintyMs < WHOLE_SECOND_PENALTY_MS) return state
    coarse ??= state
  }

  if (coarse && !isAnchorBroken(coarse)) return coarse
  return createDeviceFallbackState('Time servers unreachable — using device clock')
}

/**
 * Read current reference UTC time (ms) synchronously using the monotonic anchor.
 */
export function getReferenceTimeMs(sync: TimeSyncState, perfNow: number = performance.now()): number {
  return sync.perfBaseUtcMs + perfNow
}
