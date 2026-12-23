import { describe, expect, it } from 'vitest'
import {
  analyzeWatchMeasurements,
  computeOffsetSec,
  computeOlsSlope,
  MS_PER_DAY,
  MS_PER_HOUR,
  MS_PER_MINUTE,
  suggestTargetWatchTimeMs,
  summarizeRatesByOrientation,
} from './accuracy'
import type { Measurement, WatchOrientation } from '../types'

function makeMeasurement(
  id: string,
  refMs: number,
  offsetSec: number,
  isBaseline = false,
  orientation?: WatchOrientation,
): Measurement {
  return {
    id,
    watchId: 'w1',
    referenceTimeMs: refMs,
    watchTimeMs: refMs + offsetSec * 1000,
    offsetSec,
    isBaseline,
    timeSource: 'gettimeapi.dev',
    syncUncertaintyMs: 20,
    orientation,
  }
}

describe('computeOffsetSec', () => {
  it('returns positive seconds when watch is fast and negative when slow', () => {
    const ref = Date.UTC(2026, 0, 1, 12, 0, 0)
    expect(computeOffsetSec(ref + 3500, ref)).toBeCloseTo(3.5, 5)
    expect(computeOffsetSec(ref - 2200, ref)).toBeCloseTo(-2.2, 5)
  })
})

describe('suggestTargetWatchTimeMs', () => {
  it('holds the current minute during the 15s grace window after :00 to prevent wrap-around bugs', () => {
    const baseMinute = Date.UTC(2026, 0, 1, 12, 15, 0)
    // 10s before 12:15:00 -> targets 12:15:00
    expect(suggestTargetWatchTimeMs(baseMinute - 10_000, null)).toBe(baseMinute)
    // 0.3s after 12:15:00 (user tapped slightly late) -> STILL targets 12:15:00
    expect(suggestTargetWatchTimeMs(baseMinute + 300, null)).toBe(baseMinute)
    // 14s after 12:15:00 -> STILL targets 12:15:00
    expect(suggestTargetWatchTimeMs(baseMinute + 14_000, null)).toBe(baseMinute)
    // 16s after 12:15:00 -> advances smoothly to 12:16:00
    expect(suggestTargetWatchTimeMs(baseMinute + 16_000, null)).toBe(baseMinute + MS_PER_MINUTE)
  })

  it('uses active run prior offset so watches drifted >30s predict the right minute', () => {
    const t0 = Date.UTC(2026, 0, 1, 12, 0, 0)
    // Watch is +75 seconds fast
    const analysis = analyzeWatchMeasurements([makeMeasurement('m1', t0, 75, true)])
    const now = t0 + 10_000 // Reference is 12:00:10 -> watch is around 12:01:25 -> next minute is 12:02:00
    expect(suggestTargetWatchTimeMs(now, analysis.activeRun)).toBe(Date.UTC(2026, 0, 1, 12, 2, 0))
  })

  it('applies manual minute offset cleanly', () => {
    const baseMinute = Date.UTC(2026, 0, 1, 12, 15, 0)
    expect(suggestTargetWatchTimeMs(baseMinute - 5000, null, 2)).toBe(
      baseMinute + 2 * MS_PER_MINUTE,
    )
    expect(suggestTargetWatchTimeMs(baseMinute - 5000, null, -1)).toBe(
      baseMinute - MS_PER_MINUTE,
    )
  })
})

describe('computeOlsSlope & analyzeWatchMeasurements', () => {
  it('computes exact OLS slope and smooths single-tap jitter', () => {
    const slope = computeOlsSlope([
      { xDays: 0, yOffsetSec: 0 },
      { xDays: 1, yOffsetSec: 4.4 },
      { xDays: 2, yOffsetSec: 7.6 },
      { xDays: 3, yOffsetSec: 12.0 },
    ])
    expect(slope).not.toBeNull()
    expect(slope!).toBeCloseTo(3.92, 2)
  })

  it('splits runs at baseline flags and recalculates rates independently', () => {
    const day0 = Date.UTC(2026, 0, 1, 8, 0, 0)
    const measurements = [
      makeMeasurement('m1', day0, 0.0, true),
      makeMeasurement('m2', day0 + MS_PER_DAY, 5.0, false),
      // User resets watch and starts Run #2
      makeMeasurement('m3', day0 + 2 * MS_PER_DAY, -0.2, true),
      makeMeasurement('m4', day0 + 3 * MS_PER_DAY, -2.2, false),
      makeMeasurement('m5', day0 + 4 * MS_PER_DAY, -4.2, false),
    ]

    const result = analyzeWatchMeasurements(measurements)
    expect(result.runs).toHaveLength(2)

    expect(result.runs[0].bestRateSpd).toBeCloseTo(5.0, 4)
    expect(result.runs[1].bestRateSpd).toBeCloseTo(-2.0, 4)
    expect(result.activeRun?.runIndex).toBe(1)
    expect(result.latestMeasurement?.id).toBe('m5')
  })

  it('flags intervals shorter than 12 hours', () => {
    const t0 = Date.UTC(2026, 0, 1, 8, 0, 0)
    const result = analyzeWatchMeasurements([
      makeMeasurement('m1', t0, 0, true),
      makeMeasurement('m2', t0 + 4 * MS_PER_HOUR, 0.5, false),
      makeMeasurement('m3', t0 + 24 * MS_PER_HOUR, 2.5, false),
    ])
    expect(result.allEntries[0].isShortInterval).toBe(false)
    expect(result.allEntries[1].isShortInterval).toBe(true)
    expect(result.allEntries[2].isShortInterval).toBe(false)
  })
})

describe('summarizeRatesByOrientation', () => {
  it('computes time-weighted average rates per orientation and ignores baselines', () => {
    const t0 = Date.UTC(2026, 0, 1, 8, 0, 0)
    const analysis = analyzeWatchMeasurements([
      makeMeasurement('m1', t0, 0.0, true, 'worn'), // baseline -> ignored for rate
      makeMeasurement('m2', t0 + 12 * MS_PER_HOUR, 2.0, false, 'worn'), // +4.0 s/d for 0.5d
      makeMeasurement('m3', t0 + 24 * MS_PER_HOUR, 1.0, false, 'crown-down'), // -2.0 s/d for 0.5d
      makeMeasurement('m4', t0 + 48 * MS_PER_HOUR, 5.0, false, 'worn'), // +4.0 s/d for 1.0d
      makeMeasurement('m5', t0 + 60 * MS_PER_HOUR, 3.5, false, 'crown-down'), // -3.0 s/d for 0.5d
    ])

    const summary = summarizeRatesByOrientation(analysis.allEntries)
    expect(summary).toHaveLength(2)
    expect(summary[0]).toMatchObject({ orientation: 'worn', label: 'Worn', count: 2 })
    expect(summary[0].weightedRateSpd).toBeCloseTo(4.0, 4)
    expect(summary[1]).toMatchObject({ orientation: 'crown-down', label: 'Crown down', count: 2 })
    expect(summary[1].weightedRateSpd).toBeCloseTo(-2.5, 4)
  })
})

describe('successive gain/loss (deltaOffsetSec)', () => {
  it('computes exact gain/loss between consecutive readings and resets at baseline', () => {
    const t0 = Date.UTC(2026, 0, 1, 8, 0, 0)
    const analysis = analyzeWatchMeasurements([
      makeMeasurement('m1', t0, 10.0, true), // baseline: +10s ahead
      makeMeasurement('m2', t0 + MS_PER_DAY, 2.0, false), // +2s ahead -> lost 8s (-8.0)
      makeMeasurement('m3', t0 + 2 * MS_PER_DAY, 5.5, false), // +5.5s ahead -> gained 3.5s (+3.5)
      makeMeasurement('m4', t0 + 3 * MS_PER_DAY, 0.0, true), // new baseline -> null
    ])

    expect(analysis.allEntries[0].deltaOffsetSec).toBeNull()
    expect(analysis.allEntries[1].deltaOffsetSec).toBeCloseTo(-8.0, 5)
    expect(analysis.allEntries[2].deltaOffsetSec).toBeCloseTo(3.5, 5)
    expect(analysis.allEntries[3].deltaOffsetSec).toBeNull()
  })
})
