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
  precisionPenaltyMs: number
  parseResponse: (text: string) => number | null
}

/**
 * Parse https://gettimeapi.dev/v1/time?timezone=UTC
 * Uses date + time fields for microsecond precision (iso8601 is truncated to whole seconds).
 */
export function parseGetTimeApi(text: string): number | null {
  try {
    const data = JSON.parse(text) as { date?: string; time?: string; iso8601?: string }
    if (data.date && data.time) {
      // Trim sub-millisecond digits so Date.parse handles it reliably across engines
      const normalizedTime = data.time.replace(/(\.\d{3})\d+$/, '$1')
      const ms = Date.parse(`${data.date}T${normalizedTime}Z`)
      if (Number.isFinite(ms)) return ms
    }
    if (data.iso8601) {
      const ms = Date.parse(data.iso8601)
      if (Number.isFinite(ms)) return ms
    }
    return null
  } catch {
    return null
  }
}

/**
 * Parse https://time.now/developer/api/timezone/Etc/UTC
 * Uses utc_datetime with microsecond precision.
 */
export function parseTimeNow(text: string): number | null {
  try {
    const data = JSON.parse(text) as { utc_datetime?: string; datetime?: string }
    const raw = data.utc_datetime ?? data.datetime
    if (!raw) return null
    const normalized = raw.replace(/(\.\d{3})\d+/, '$1')
    const ms = Date.parse(normalized)
    return Number.isFinite(ms) ? ms : null
  } catch {
    return null
  }
}

/**
 * Parse Cloudflare /cdn-cgi/trace response (ts=1798008357.000).
 * When fractional part is .000 (whole-second truncated), adds +500 ms midpoint correction.
 */
export function parseCloudflareTrace(text: string): { utcMs: number; isWholeSecond: boolean } | null {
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
    precisionPenaltyMs: 0,
    parseResponse: parseGetTimeApi,
  },
  {
    id: 'timenow',
    name: 'time.now',
    url: 'https://time.now/developer/api/timezone/Etc/UTC',
    precisionPenaltyMs: 0,
    parseResponse: parseTimeNow,
  },
  {
    id: 'cloudflare',
    name: 'Cloudflare Edge',
    url: 'https://1.1.1.1/cdn-cgi/trace',
    precisionPenaltyMs: 500,
    parseResponse: (text) => parseCloudflareTrace(text)?.utcMs ?? null,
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
    uncertaintyMs: Math.max(5, Math.round(minRtt / 2 + chosen.precisionPenaltyMs)),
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
    const serverUtcMs = provider.parseResponse(text)
    if (serverUtcMs === null) return null

    const rttMs = Math.max(0, t1Perf - t0Perf)
    const estimatedUtcAtT1 = serverUtcMs + rttMs / 2
    return {
      serverUtcMs,
      rttMs,
      perfBaseUtcMs: estimatedUtcAtT1 - t1Perf,
      wallOffsetMs: estimatedUtcAtT1 - wallAtT1,
      precisionPenaltyMs: provider.precisionPenaltyMs,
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

/**
 * Synchronize browser monotonic clock against the first reachable HTTPS time provider.
 * Performs 1 warm-up fetch (connection reuse) + 3 measurement probes for RTT filtering.
 */
export async function syncReferenceTime(
  providers: TimeProvider[] = DEFAULT_TIME_PROVIDERS,
): Promise<TimeSyncState> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return createDeviceFallbackState('Offline — using device clock')
  }

  for (const provider of providers) {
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
    return {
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
  }

  return createDeviceFallbackState('Time servers unreachable — using device clock')
}

/**
 * Read current reference UTC time (ms) synchronously using the monotonic anchor.
 */
export function getReferenceTimeMs(sync: TimeSyncState, perfNow: number = performance.now()): number {
  return sync.perfBaseUtcMs + perfNow
}
