import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  analyzeWatchMeasurements,
  computeOffsetSec,
  removeMeasurement,
  restoreMeasurement,
  type DeletedMeasurement,
} from '../lib/accuracy'
import {
  createId,
  loadStore,
  mergeStores,
  parseStore,
  saveStore,
  STORAGE_KEY,
  type PersistedStore,
} from '../lib/storage'
import type { Measurement, Watch, WatchAnalysis, WatchOrientation } from '../types'

export interface WatchInput {
  name: string
  caliber?: string
  specMinSpd: number
  specMaxSpd: number
}

export interface NewMeasurementInput {
  watchId: string
  referenceTimeMs: number
  watchTimeMs: number
  isBaseline: boolean
  timeSource: string
  syncUncertaintyMs: number | null
  orientation?: WatchOrientation
  note?: string
}

export interface StorageProblem {
  raw: string
  isBackedUp: boolean
}

export interface ImportSummary {
  addedWatches: number
  addedMeasurements: number
  skipped: number
}

export function useWatches() {
  const [loaded] = useState(() => loadStore())
  const [store, setStore] = useState<PersistedStore>(loaded.store)
  const [storageProblem, setStorageProblem] = useState<StorageProblem | null>(() =>
    loaded.unreadableRaw === null
      ? null
      : { raw: loaded.unreadableRaw, isBackedUp: loaded.isBackedUp },
  )
  const [saveFailed, setSaveFailed] = useState(false)

  /** The store object that matches what is on disk; anything else still needs saving */
  const persistedRef = useRef<PersistedStore>(loaded.store)
  const latestRef = useRef<PersistedStore>(loaded.store)
  const isSavingPaused = storageProblem !== null && !storageProblem.isBackedUp

  const persist = useCallback((next: PersistedStore) => {
    const ok = saveStore(next)
    if (ok) persistedRef.current = next
    setSaveFailed(!ok)
  }, [])

  useEffect(() => {
    latestRef.current = store
    if (isSavingPaused || store === persistedRef.current) return
    persist(store)
  }, [store, isSavingPaused, persist])

  // Pick up changes made in another tab, so this tab never overwrites them with old data
  useEffect(() => {
    const adoptStored = () => {
      if (latestRef.current !== persistedRef.current) return // Unsaved changes here win
      let raw: string | null = null
      try {
        raw = localStorage.getItem(STORAGE_KEY)
      } catch {
        return
      }
      const result = raw ? parseStore(raw) : null
      if (!result || result.skipped > 0) return
      const current = latestRef.current
      // Each tab keeps its own selected watch
      const next = { ...result.store, selectedWatchId: current.selectedWatchId }
      if (JSON.stringify(next) === JSON.stringify(current)) return
      persistedRef.current = next
      latestRef.current = next
      setStore(next)
    }
    const handleStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) adoptStored()
    }
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') adoptStored()
    }
    window.addEventListener('storage', handleStorage)
    document.addEventListener('visibilitychange', handleVisibility)
    return () => {
      window.removeEventListener('storage', handleStorage)
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [])

  const acceptStorageProblem = useCallback(() => {
    persist(latestRef.current)
    setStorageProblem(null)
  }, [persist])

  const getExportText = useCallback(() => JSON.stringify(latestRef.current, null, 2), [])

  const importStore = useCallback((text: string): ImportSummary | null => {
    const parsed = parseStore(text)
    if (!parsed) return null
    const { addedWatches, addedMeasurements } = mergeStores(latestRef.current, parsed.store)
    setStore((prev) => mergeStores(prev, parsed.store).store)
    return { addedWatches, addedMeasurements, skipped: parsed.skipped }
  }, [])

  const selectedWatchId = useMemo(() => {
    if (store.selectedWatchId && store.watches.some((w) => w.id === store.selectedWatchId)) {
      return store.selectedWatchId
    }
    return store.watches[0]?.id ?? null
  }, [store.selectedWatchId, store.watches])

  const analysesByWatchId = useMemo(() => {
    const map = new Map<string, WatchAnalysis>()
    for (const w of store.watches) {
      const list = store.measurements.filter((m) => m.watchId === w.id)
      map.set(w.id, analyzeWatchMeasurements(list))
    }
    return map
  }, [store.watches, store.measurements])

  const selectWatch = useCallback((watchId: string) => {
    setStore((prev) => ({ ...prev, selectedWatchId: watchId }))
  }, [])

  const addWatch = useCallback((input: WatchInput): Watch => {
    const watch: Watch = {
      id: createId('w'),
      name: input.name.trim(),
      caliber: input.caliber?.trim() || undefined,
      specMinSpd: input.specMinSpd,
      specMaxSpd: input.specMaxSpd,
      createdAt: Date.now(),
    }
    setStore((prev) => ({
      ...prev,
      watches: [...prev.watches, watch],
      selectedWatchId: watch.id,
    }))
    return watch
  }, [])

  const updateWatch = useCallback((watchId: string, input: WatchInput) => {
    setStore((prev) => ({
      ...prev,
      watches: prev.watches.map((w) =>
        w.id === watchId
          ? {
              ...w,
              name: input.name.trim(),
              caliber: input.caliber?.trim() || undefined,
              specMinSpd: input.specMinSpd,
              specMaxSpd: input.specMaxSpd,
            }
          : w,
      ),
    }))
  }, [])

  const deleteWatch = useCallback((watchId: string) => {
    setStore((prev) => {
      const watches = prev.watches.filter((w) => w.id !== watchId)
      const measurements = prev.measurements.filter((m) => m.watchId !== watchId)
      const nextSelected =
        prev.selectedWatchId === watchId ? (watches[0]?.id ?? null) : prev.selectedWatchId
      return { ...prev, watches, measurements, selectedWatchId: nextSelected }
    })
  }, [])

  const addMeasurement = useCallback((input: NewMeasurementInput): Measurement => {
    const measurement: Measurement = {
      id: createId('m'),
      watchId: input.watchId,
      referenceTimeMs: input.referenceTimeMs,
      watchTimeMs: input.watchTimeMs,
      offsetSec: computeOffsetSec(input.watchTimeMs, input.referenceTimeMs),
      isBaseline: input.isBaseline,
      timeSource: input.timeSource,
      syncUncertaintyMs: input.syncUncertaintyMs,
      orientation: input.orientation,
      note: input.note?.trim() || undefined,
    }
    setStore((prev) => ({
      ...prev,
      measurements: [...prev.measurements, measurement],
    }))
    return measurement
  }, [])

  const updateMeasurement = useCallback(
    (
      measurementId: string,
      patch: Partial<Pick<Measurement, 'watchTimeMs' | 'isBaseline' | 'note' | 'orientation'>>,
    ) => {
      setStore((prev) => ({
        ...prev,
        measurements: prev.measurements.map((m) => {
          if (m.id !== measurementId) return m
          const watchTimeMs = patch.watchTimeMs ?? m.watchTimeMs
          return {
            ...m,
            ...patch,
            watchTimeMs,
            offsetSec: computeOffsetSec(watchTimeMs, m.referenceTimeMs),
            orientation: 'orientation' in patch ? patch.orientation : m.orientation,
            note: patch.note !== undefined ? patch.note.trim() || undefined : m.note,
          }
        }),
      }))
    },
    [],
  )

  const deleteMeasurement = useCallback((measurementId: string): DeletedMeasurement | null => {
    const { deleted } = removeMeasurement(latestRef.current.measurements, measurementId)
    setStore((prev) => ({
      ...prev,
      measurements: removeMeasurement(prev.measurements, measurementId).measurements,
    }))
    return deleted
  }, [])

  const undoDeleteMeasurement = useCallback((deleted: DeletedMeasurement) => {
    setStore((prev) => ({
      ...prev,
      measurements: restoreMeasurement(prev.measurements, deleted),
    }))
  }, [])

  return {
    watches: store.watches,
    measurements: store.measurements,
    selectedWatchId,
    analysesByWatchId,
    selectWatch,
    addWatch,
    updateWatch,
    deleteWatch,
    addMeasurement,
    updateMeasurement,
    deleteMeasurement,
    undoDeleteMeasurement,
    storageProblem,
    saveFailed,
    acceptStorageProblem,
    getExportText,
    importStore,
  }
}
