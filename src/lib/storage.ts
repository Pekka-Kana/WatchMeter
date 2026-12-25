import type { Measurement, Watch } from '../types'
import { computeOffsetSec, WATCH_ORIENTATIONS } from './accuracy'

export const STORAGE_KEY = 'watchmeter:v1'
const RECOVERY_PREFIX = 'watchmeter:unreadable:'

export interface PersistedStore {
  version: 1
  watches: Watch[]
  measurements: Measurement[]
  selectedWatchId: string | null
}

export interface LoadResult {
  store: PersistedStore
  /** Original text when some or all of it could not be read, otherwise null */
  unreadableRaw: string | null
  /** True when the original text is safe in a separate key, so saving may continue */
  isBackedUp: boolean
}

function emptyStore(): PersistedStore {
  return { version: 1, watches: [], measurements: [], selectedWatchId: null }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isOptionalString(value: unknown): boolean {
  return value === undefined || typeof value === 'string'
}

function isWatch(value: unknown): value is Watch {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    isOptionalString(value.caliber) &&
    Number.isFinite(value.specMinSpd) &&
    Number.isFinite(value.specMaxSpd) &&
    Number.isFinite(value.createdAt)
  )
}

/** Dates outside this range make toLocaleString and friends misbehave */
const MAX_DATE_MS = 8.64e15

function isTimestamp(value: unknown): boolean {
  return Number.isFinite(value) && Math.abs(value as number) <= MAX_DATE_MS
}

function isMeasurement(value: unknown): value is Measurement {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.watchId === 'string' &&
    isTimestamp(value.referenceTimeMs) &&
    isTimestamp(value.watchTimeMs) &&
    typeof value.isBaseline === 'boolean' &&
    typeof value.timeSource === 'string' &&
    (value.syncUncertaintyMs === null || Number.isFinite(value.syncUncertaintyMs)) &&
    (value.orientation === undefined || WATCH_ORIENTATIONS.some((o) => o.id === value.orientation)) &&
    isOptionalString(value.note)
  )
}

/** Parse stored or exported JSON, keeping every valid record. Null when nothing is readable. */
export function parseStore(raw: string): { store: PersistedStore; skipped: number } | null {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return null
  }
  if (
    !isRecord(parsed) ||
    parsed.version !== 1 ||
    !Array.isArray(parsed.watches) ||
    !Array.isArray(parsed.measurements)
  ) {
    return null
  }
  const watches = parsed.watches.filter(isWatch)
  const measurements = parsed.measurements
    .filter(isMeasurement)
    .map((m) => ({ ...m, offsetSec: computeOffsetSec(m.watchTimeMs, m.referenceTimeMs) }))
  return {
    store: {
      version: 1,
      watches,
      measurements,
      selectedWatchId: typeof parsed.selectedWatchId === 'string' ? parsed.selectedWatchId : null,
    },
    skipped:
      parsed.watches.length - watches.length + (parsed.measurements.length - measurements.length),
  }
}

/** Copy unreadable data to its own key (once), so later saves can't destroy it. */
function backUpUnreadable(raw: string): boolean {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (key?.startsWith(RECOVERY_PREFIX) && localStorage.getItem(key) === raw) return true
    }
    localStorage.setItem(`${RECOVERY_PREFIX}${new Date().toISOString()}`, raw)
    return true
  } catch {
    return false
  }
}

export function loadStore(): LoadResult {
  let raw: string | null = null
  try {
    raw = localStorage.getItem(STORAGE_KEY)
  } catch {
    // Storage is blocked; the first save will report it
  }
  if (!raw) return { store: emptyStore(), unreadableRaw: null, isBackedUp: true }

  const result = parseStore(raw)
  if (result && result.skipped === 0) {
    return { store: result.store, unreadableRaw: null, isBackedUp: true }
  }
  return {
    store: result?.store ?? emptyStore(),
    unreadableRaw: raw,
    isBackedUp: backUpUnreadable(raw),
  }
}

/** Returns false when the data could not be saved (storage full or blocked). */
export function saveStore(store: PersistedStore): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store))
    return true
  } catch {
    return false
  }
}

export interface MergeResult {
  store: PersistedStore
  addedWatches: number
  addedMeasurements: number
}

/** Add watches and readings that aren't present yet. Existing records are never changed. */
export function mergeStores(current: PersistedStore, incoming: PersistedStore): MergeResult {
  const addMissing = <T extends { id: string }>(existing: T[], candidates: T[]): T[] => {
    const seen = new Set(existing.map((item) => item.id))
    return candidates.filter((item) => {
      if (seen.has(item.id)) return false
      seen.add(item.id)
      return true
    })
  }
  const newWatches = addMissing(current.watches, incoming.watches)
  const watches = [...current.watches, ...newWatches]
  const watchIds = new Set(watches.map((w) => w.id))
  const newMeasurements = addMissing(current.measurements, incoming.measurements).filter((m) =>
    watchIds.has(m.watchId),
  )
  return {
    store: { ...current, watches, measurements: [...current.measurements, ...newMeasurements] },
    addedWatches: newWatches.length,
    addedMeasurements: newMeasurements.length,
  }
}

export function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
}
