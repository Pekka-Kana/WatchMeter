import type { Measurement, Watch } from '../types'

const STORAGE_KEY = 'watchmeter:v1'

export interface PersistedStore {
  version: 1
  watches: Watch[]
  measurements: Measurement[]
  selectedWatchId: string | null
}

const EMPTY_STORE: PersistedStore = {
  version: 1,
  watches: [],
  measurements: [],
  selectedWatchId: null,
}

export function loadStore(): PersistedStore {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return { ...EMPTY_STORE }
    const parsed = JSON.parse(raw) as Partial<PersistedStore>
    if (parsed.version !== 1 || !Array.isArray(parsed.watches) || !Array.isArray(parsed.measurements)) {
      return { ...EMPTY_STORE }
    }
    return {
      version: 1,
      watches: parsed.watches,
      measurements: parsed.measurements,
      selectedWatchId: typeof parsed.selectedWatchId === 'string' ? parsed.selectedWatchId : null,
    }
  } catch {
    return { ...EMPTY_STORE }
  }
}

export function saveStore(store: PersistedStore): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store))
  } catch {
    // Ignore storage quota or private mode errors gracefully
  }
}

export function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
}
