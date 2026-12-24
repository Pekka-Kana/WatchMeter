import type {
  AnalyzedMeasurement,
  Measurement,
  OrientationRateSummary,
  WatchAnalysis,
  WatchOrientation,
  WatchRun,
} from '../types'

export const MS_PER_MINUTE = 60_000
export const MS_PER_HOUR = 3_600_000
export const MS_PER_DAY = 86_400_000
export const SHORT_INTERVAL_HOURS = 12
export const DEFAULT_SPEC_MIN_SPD = -4 // COSC chronometer lower bound
export const DEFAULT_SPEC_MAX_SPD = 6 // COSC chronometer upper bound

/**
 * Watch offset in seconds: positive = watch is fast (ahead of reference),
 * negative = watch is slow (behind reference).
 */
export function computeOffsetSec(watchTimeMs: number, referenceTimeMs: number): number {
  return (watchTimeMs - referenceTimeMs) / 1000
}

/**
 * Predict the full minute (HH:MM:00.000) the user's watch second hand is approaching.
 *
 * Uses a 15-second post-minute grace window so the target does NOT jump forward
 * at the exact instant the watch crosses 12:00 (preventing a +60s off-by-one bug
 * when tapping slightly after 12).
 *
 * If a prior measurement exists in the active run, predicts the watch's current drift
 * so watches off by > 30 seconds still default to the right minute.
 */
export function suggestTargetWatchTimeMs(
  referenceTimeMs: number,
  activeRun: WatchRun | null,
  manualMinuteOffset = 0,
): number {
  let predictedOffsetSec = 0
  if (activeRun && activeRun.entries.length > 0) {
    const latest = activeRun.entries[activeRun.entries.length - 1]
    const elapsedDays = Math.max(0, (referenceTimeMs - latest.referenceTimeMs) / MS_PER_DAY)
    const rate = activeRun.bestRateSpd ?? 0
    // Cap extrapolation conservatively if watch hasn't been measured in a long time
    const extrapolatedDrift = Math.max(-600, Math.min(600, rate * elapsedDays))
    predictedOffsetSec = latest.offsetSec + extrapolatedDrift
  }

  const estimatedWatchMs = referenceTimeMs + predictedOffsetSec * 1000
  // Hold the current minute until 15 seconds past :00, then advance to the next minute
  const suggestedMinuteMs = Math.round((estimatedWatchMs + 15_000) / MS_PER_MINUTE) * MS_PER_MINUTE
  return suggestedMinuteMs + manualMinuteOffset * MS_PER_MINUTE
}

/**
 * Ordinary Least Squares (OLS) linear regression slope (seconds per day)
 * for offsetSec vs elapsedDays. Reduces human tap-reaction jitter across >= 3 readings.
 */
export function computeOlsSlope(points: Array<{ xDays: number; yOffsetSec: number }>): number | null {
  const n = points.length
  if (n < 2) return null

  let sumX = 0
  let sumY = 0
  for (const p of points) {
    sumX += p.xDays
    sumY += p.yOffsetSec
  }
  const meanX = sumX / n
  const meanY = sumY / n

  let num = 0
  let den = 0
  for (const p of points) {
    const dx = p.xDays - meanX
    num += dx * (p.yOffsetSec - meanY)
    den += dx * dx
  }

  if (den <= 1e-12) return null
  return num / den
}

/**
 * Group a watch's measurements into runs (split at baselines) and compute interval,
 * cumulative, and OLS best-fit rates (s/day).
 */
export function analyzeWatchMeasurements(measurements: Measurement[]): WatchAnalysis {
  if (measurements.length === 0) {
    return { runs: [], activeRun: null, latestMeasurement: null, allEntries: [] }
  }

  const sorted = [...measurements].sort((a, b) => a.referenceTimeMs - b.referenceTimeMs)
  const rawGroups: Measurement[][] = []

  for (let i = 0; i < sorted.length; i++) {
    const item = sorted[i]
    if (i === 0 || item.isBaseline) {
      rawGroups.push([item])
    } else {
      rawGroups[rawGroups.length - 1].push(item)
    }
  }

  const runs: WatchRun[] = []
  const allEntries: AnalyzedMeasurement[] = []

  rawGroups.forEach((group, runIndex) => {
    const baseline = group[0]
    const analyzedEntries: AnalyzedMeasurement[] = []

    group.forEach((entry, idx) => {
      const isEffectiveBaseline = idx === 0
      const elapsedSinceBaselineDays =
        (entry.referenceTimeMs - baseline.referenceTimeMs) / MS_PER_DAY

      let deltaOffsetSec: number | null = null
      let elapsedSincePrevDays: number | null = null
      let intervalRateSpd: number | null = null
      let isShortInterval = false

      if (idx > 0) {
        const prev = group[idx - 1]
        const dtMs = entry.referenceTimeMs - prev.referenceTimeMs
        deltaOffsetSec = entry.offsetSec - prev.offsetSec
        elapsedSincePrevDays = dtMs / MS_PER_DAY
        if (elapsedSincePrevDays > 1e-6) {
          intervalRateSpd = deltaOffsetSec / elapsedSincePrevDays
        }
        isShortInterval = dtMs < SHORT_INTERVAL_HOURS * MS_PER_HOUR
      }

      const analyzed: AnalyzedMeasurement = {
        ...entry,
        runIndex,
        isEffectiveBaseline,
        deltaOffsetSec,
        elapsedSincePrevDays,
        elapsedSinceBaselineDays,
        intervalRateSpd,
        isShortInterval,
      }
      analyzedEntries.push(analyzed)
      allEntries.push(analyzed)
    })

    const last = analyzedEntries[analyzedEntries.length - 1]
    const totalElapsedDays = (last.referenceTimeMs - baseline.referenceTimeMs) / MS_PER_DAY
    const totalDriftSec = last.offsetSec - baseline.offsetSec
    const cumulativeRateSpd = totalElapsedDays > 1e-6 ? totalDriftSec / totalElapsedDays : null

    const olsRateSpd = computeOlsSlope(
      analyzedEntries.map((e) => ({
        xDays: e.elapsedSinceBaselineDays,
        yOffsetSec: e.offsetSec,
      })),
    )

    runs.push({
      runIndex,
      startedAtMs: baseline.referenceTimeMs,
      endedAtMs: last.referenceTimeMs,
      entries: analyzedEntries,
      totalElapsedDays,
      totalDriftSec,
      cumulativeRateSpd,
      olsRateSpd,
      bestRateSpd: olsRateSpd ?? cumulativeRateSpd,
      latestOffsetSec: last.offsetSec,
    })
  })

  const activeRun = runs[runs.length - 1] ?? null
  const latestMeasurement = allEntries[allEntries.length - 1] ?? null

  return { runs, activeRun, latestMeasurement, allEntries }
}

export function formatSignedNumber(value: number | null, decimals = 1): string {
  if (value === null || !Number.isFinite(value)) return '—'
  const rounded = Number(value.toFixed(decimals))
  const sign = rounded > 0 ? '+' : rounded < 0 ? '−' : '±'
  return `${sign}${Math.abs(rounded).toFixed(decimals)}`
}

export function formatSignedSeconds(seconds: number, decimals = 1): string {
  return `${formatSignedNumber(seconds, decimals)} s`
}

export function formatSignedRate(rateSpd: number | null, decimals = 1): string {
  if (rateSpd === null || !Number.isFinite(rateSpd)) return '—'
  return `${formatSignedNumber(rateSpd, decimals)} s/d`
}

export function formatDuration(ms: number): string {
  if (ms < 0) return '0m'
  const totalMinutes = Math.floor(ms / MS_PER_MINUTE)
  const days = Math.floor(totalMinutes / (60 * 24))
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60)
  const mins = totalMinutes % 60
  if (days > 0) return `${days}d ${hours}h`
  if (hours > 0) return `${hours}h ${mins}m`
  return `${mins}m`
}

export function formatTimeHHMM(utcMs: number): string {
  const d = new Date(utcMs)
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  return `${hh}:${mm}`
}

export function formatTimeHHMMSS(utcMs: number, includeTenths = false): string {
  const d = new Date(utcMs)
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  const ss = String(d.getSeconds()).padStart(2, '0')
  if (!includeTenths) return `${hh}:${mm}:${ss}`
  const tenths = Math.floor(d.getMilliseconds() / 100)
  return `${hh}:${mm}:${ss}.${tenths}`
}

export function isWithinSpec(rateSpd: number | null, minSpd: number, maxSpd: number): boolean | null {
  if (rateSpd === null || !Number.isFinite(rateSpd)) return null
  return rateSpd >= minSpd && rateSpd <= maxSpd
}

export const WATCH_ORIENTATIONS: ReadonlyArray<{ id: WatchOrientation; label: string }> = [
  { id: 'worn', label: 'Worn' },
  { id: 'face-up', label: 'Face up' },
  { id: 'face-down', label: 'Face down' },
  { id: 'crown-up', label: 'Crown up' },
  { id: 'crown-down', label: 'Crown down' },
]

export function getOrientationLabel(orientation?: WatchOrientation): string | null {
  if (!orientation) return null
  return WATCH_ORIENTATIONS.find((o) => o.id === orientation)?.label ?? null
}

/**
 * Compute time-weighted average rate (s/day) for each orientation that has
 * at least one non-baseline interval measurement.
 */
export function summarizeRatesByOrientation(
  entries: AnalyzedMeasurement[],
): OrientationRateSummary[] {
  const buckets = new Map<WatchOrientation, { count: number; totalDays: number; totalDriftSec: number }>()

  for (const entry of entries) {
    if (!entry.orientation) continue
    if (entry.intervalRateSpd === null || entry.elapsedSincePrevDays === null) continue
    if (entry.elapsedSincePrevDays <= 1e-6) continue

    const driftSec = entry.intervalRateSpd * entry.elapsedSincePrevDays
    const bucket = buckets.get(entry.orientation) ?? { count: 0, totalDays: 0, totalDriftSec: 0 }
    bucket.count += 1
    bucket.totalDays += entry.elapsedSincePrevDays
    bucket.totalDriftSec += driftSec
    buckets.set(entry.orientation, bucket)
  }

  const summaries: OrientationRateSummary[] = []
  for (const { id, label } of WATCH_ORIENTATIONS) {
    const bucket = buckets.get(id)
    if (!bucket || bucket.totalDays <= 1e-6) continue
    summaries.push({
      orientation: id,
      label,
      count: bucket.count,
      totalDays: bucket.totalDays,
      weightedRateSpd: bucket.totalDriftSec / bucket.totalDays,
    })
  }
  return summaries
}
