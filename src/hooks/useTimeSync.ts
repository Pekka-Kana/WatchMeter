import { useCallback, useEffect, useRef, useState } from 'react'
import { createDeviceFallbackState, getReferenceTimeMs, syncReferenceTime } from '../lib/timeSync'
import type { TimeSyncState } from '../types'

const STALE_SYNC_MS = 10 * 60 * 1000 // Re-sync if older than 10 minutes on focus

export function useTimeSync() {
  const [syncState, setSyncState] = useState<TimeSyncState>(() => ({
    ...createDeviceFallbackState(),
    status: 'idle',
  }))
  const inFlightRef = useRef(false)
  const latestStateRef = useRef<TimeSyncState>(syncState)

  useEffect(() => {
    latestStateRef.current = syncState
  }, [syncState])

  const resync = useCallback(async () => {
    if (inFlightRef.current) return
    inFlightRef.current = true
    setSyncState((prev) => ({ ...prev, status: 'syncing' }))
    try {
      const next = await syncReferenceTime()
      latestStateRef.current = next
      setSyncState(next)
    } finally {
      inFlightRef.current = false
    }
  }, [])

  // Initial sync on mount
  useEffect(() => {
    void resync()
  }, [resync])

  // Auto-resync when returning to app from background or reconnecting online
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState !== 'visible') return
      const s = latestStateRef.current
      const age = s.syncedAtPerfMs !== null ? performance.now() - s.syncedAtPerfMs : Infinity
      if (s.sourceKind === 'device' || age > STALE_SYNC_MS) {
        void resync()
      }
    }
    const handleOnline = () => {
      void resync()
    }
    document.addEventListener('visibilitychange', handleVisibility)
    window.addEventListener('online', handleOnline)
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility)
      window.removeEventListener('online', handleOnline)
    }
  }, [resync])

  const getNowMs = useCallback(() => {
    return getReferenceTimeMs(latestStateRef.current, performance.now())
  }, [])

  return { syncState, resync, getNowMs }
}
