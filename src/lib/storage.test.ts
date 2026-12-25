import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Measurement, Watch } from '../types'
import {
  loadStore,
  mergeStores,
  parseStore,
  saveStore,
  STORAGE_KEY,
  type PersistedStore,
} from './storage'

const watch = (id: string): Watch => ({ id, name: id, specMinSpd: -4, specMaxSpd: 6, createdAt: 1 })
const reading = (id: string, watchId = 'w1'): Measurement => ({
  id,
  watchId,
  referenceTimeMs: 1_000_000,
  watchTimeMs: 1_002_000,
  offsetSec: 2,
  isBaseline: true,
  timeSource: 'gettimeapi.dev',
  syncUncertaintyMs: 20,
})
const store = (watches: Watch[], measurements: Measurement[]): PersistedStore => ({
  version: 1,
  watches,
  measurements,
  selectedWatchId: null,
})

let data: Map<string, string>
let isFull: boolean

beforeEach(() => {
  data = new Map()
  isFull = false
  vi.stubGlobal('localStorage', {
    get length() {
      return data.size
    },
    key: (i: number) => [...data.keys()][i] ?? null,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (isFull) throw new Error('QuotaExceededError')
      data.set(k, v)
    },
  })
})
afterEach(() => vi.unstubAllGlobals())

const backups = () => [...data.entries()].filter(([k]) => k !== STORAGE_KEY).map(([, v]) => v)

describe('loadStore & saveStore', () => {
  it('round-trips valid data', () => {
    const original = store([watch('w1')], [reading('m1')])
    expect(saveStore(original)).toBe(true)
    expect(loadStore()).toEqual({ store: original, unreadableRaw: null, isBackedUp: true })
  })

  it.each(['{broken', '{"version":2,"watches":[],"measurements":[]}'])(
    'backs up unreadable data once: %s',
    (raw) => {
      data.set(STORAGE_KEY, raw)
      expect(loadStore()).toMatchObject({ unreadableRaw: raw, isBackedUp: true })
      loadStore()
      expect(backups()).toEqual([raw])
    },
  )

  it('keeps valid records when others are damaged', () => {
    const raw = JSON.stringify({
      ...store([watch('w1')], [reading('m1')]),
      measurements: [reading('m1'), { id: 'm2', watchId: 'w1', referenceTimeMs: null }],
    })
    data.set(STORAGE_KEY, raw)
    const result = loadStore()
    expect(result.store.measurements.map((m) => m.id)).toEqual(['m1'])
    expect(backups()).toEqual([raw])
  })

  it('reports when neither a backup nor a save is possible', () => {
    data.set(STORAGE_KEY, '{broken')
    isFull = true
    expect(loadStore().isBackedUp).toBe(false)
    expect(saveStore(store([], []))).toBe(false)
    expect(data.get(STORAGE_KEY)).toBe('{broken')
  })
})

describe('parseStore & mergeStores', () => {
  it('rejects files that are not backups', () => {
    expect(parseStore('hello')).toBeNull()
    expect(parseStore('[]')).toBeNull()
    expect(parseStore('null')).toBeNull()
  })

  it('adds only missing records and never changes existing ones', () => {
    const current = store([watch('w1')], [reading('m1')])
    const incoming = store(
      [{ ...watch('w1'), name: 'renamed' }, watch('w2')],
      [reading('m1'), reading('m2', 'w2'), reading('m2', 'w2'), reading('m3', 'missing')],
    )
    const result = mergeStores(current, incoming)
    expect(result).toMatchObject({ addedWatches: 1, addedMeasurements: 1 })
    expect(result.store.watches.map((w) => w.name)).toEqual(['w1', 'w2'])
    expect(result.store.measurements.map((m) => m.id)).toEqual(['m1', 'm2'])
  })
})
