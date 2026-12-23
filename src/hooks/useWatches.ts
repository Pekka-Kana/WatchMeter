import { useCallback, useEffect, useMemo, useState } from 'react'
import { analyzeWatchMeasurements, computeOffsetSec } from '../lib/accuracy'
import { createId, loadStore, saveStore, type PersistedStore } from '../lib/storage'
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

export function useWatches() {
  const [store, setStore] = useState<PersistedStore>(() => loadStore())

  useEffect(() => {
    saveStore(store)
  }, [store])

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

  const deleteMeasurement = useCallback((measurementId: string) => {
    setStore((prev) => ({
      ...prev,
      measurements: prev.measurements.filter((m) => m.id !== measurementId),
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
  }
}
