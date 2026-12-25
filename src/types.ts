export type TimeSourceKind = 'http' | 'device'

export interface TimeSyncState {
  status: 'idle' | 'syncing' | 'synced' | 'fallback'
  sourceKind: TimeSourceKind
  providerName: string
  /**
   * Monotonic anchor: trueUtcMs(perfNow) = perfBaseUtcMs + perfNow
   */
  perfBaseUtcMs: number
  /**
   * Estimated ± uncertainty in milliseconds
   */
  uncertaintyMs: number | null
  /**
   * Best observed round-trip time in milliseconds
   */
  rttMs: number | null
  /**
   * Device clock error relative to reference time (syncedUtc - Date.now()) in ms
   */
  deviceOffsetMs: number
  /**
   * performance.now() timestamp when last sync completed
   */
  syncedAtPerfMs: number | null
  /**
   * Wall-clock timestamp when last sync completed
   */
  syncedAtWallMs: number | null
  errorMessage?: string
  /** True after the clock anchor broke (device slept); readings must wait for the re-sync */
  awaitingResync?: boolean
}

export interface Watch {
  id: string
  name: string
  caliber?: string
  /** Lower spec bound in seconds/day (default COSC: -4) */
  specMinSpd: number
  /** Upper spec bound in seconds/day (default COSC: +6) */
  specMaxSpd: number
  createdAt: number
}

export type WatchOrientation =
  | 'worn'
  | 'face-up'
  | 'face-down'
  | 'crown-up'
  | 'crown-down'

export interface Measurement {
  id: string
  watchId: string
  /** Reference UTC time (ms) at the instant user tapped */
  referenceTimeMs: number
  /** Watch displayed UTC time (ms), typically HH:MM:00.000 */
  watchTimeMs: number
  /** (watchTimeMs - referenceTimeMs) / 1000. Positive = watch is fast */
  offsetSec: number
  /** Marks the start of a new timing run (e.g. after setting/resetting watch) */
  isBaseline: boolean
  /** Name of time source used (e.g. "gettimeapi.dev", "Device clock") */
  timeSource: string
  /** Estimated ±ms sync uncertainty at capture time */
  syncUncertaintyMs: number | null
  /** Watch resting/wearing orientation during the interval leading up to this reading */
  orientation?: WatchOrientation
  note?: string
}

export interface AnalyzedMeasurement extends Measurement {
  runIndex: number
  isEffectiveBaseline: boolean
  /** Gain (+) or loss (-) in seconds since the previous measurement in the same run */
  deltaOffsetSec: number | null
  elapsedSincePrevDays: number | null
  elapsedSinceBaselineDays: number
  intervalRateSpd: number | null
  isShortInterval: boolean
}

export interface OrientationRateSummary {
  orientation: WatchOrientation
  label: string
  count: number
  totalDays: number
  weightedRateSpd: number
}

export interface WatchRun {
  runIndex: number
  startedAtMs: number
  endedAtMs: number
  entries: AnalyzedMeasurement[]
  totalElapsedDays: number
  totalDriftSec: number
  cumulativeRateSpd: number | null
  olsRateSpd: number | null
  /** Primary displayed rate: OLS best-fit (matches cumulative for 2 points), null until the run spans 12 h */
  bestRateSpd: number | null
  latestOffsetSec: number
}

export interface WatchAnalysis {
  runs: WatchRun[]
  activeRun: WatchRun | null
  latestMeasurement: AnalyzedMeasurement | null
  allEntries: AnalyzedMeasurement[]
}

export type AppTab = 'watches' | 'measure' | 'clock'
