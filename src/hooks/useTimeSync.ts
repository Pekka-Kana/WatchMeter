import { useCallback, useEffect, useRef, useState } from 'react'
import {
  createDeviceFallbackState,
  getReferenceTimeMs,
  isAnchorBroken,
  resolveSyncResult,
  syncReferenceTime,
} from '../lib/timeSync'
import type { TimeSyncState } from '../types'

const STALE_SYNC_MS = 10 * 60 * 1000 // Re-sync if older than 10 minutes
const RETRY_MS = 5 * 60 * 1000 // Wait this long between automatic attempts while on screen
const CHECK_INTERVAL_MS = 30 * 1000

export function useTimeSync() {
  const [syncState, setSyncState] = useState<TimeSyncState>(() => ({
    ...createDeviceFallbackState(),
    status: 'idle',
  }))
  const inFlightRef = useRef(false)
  const lastAttemptPerfRef = useRef(-Infinity)
  const latestStateRef = useRef<TimeSyncState>(syncState)

  const applyState = useCallback((next: TimeSyncState) => {
    latestStateRef.current = next
    setSyncState(next)
  }, [])

  const resync = useCallback(async () => {
    if (inFlightRef.current) return
    inFlightRef.current = true
    lastAttemptPerfRef.current = performance.now()
    applyState({ ...latestStateRef.current, status: 'syncing' })
    try {
      const next = await syncReferenceTime()
      applyState(resolveSyncResult(latestStateRef.current, next))
    } finally {
      inFlightRef.current = false
    }
  }, [applyState])

  /**
   * Returns true when the reference time can be used right now. If the device slept and
   * broke the anchor, falls back to the device clock and starts a re-sync.
   */
  const ensureReliableTime = useCallback((): boolean => {
    const state = latestStateRef.current
    if (isAnchorBroken(state)) {
      applyState({
        ...createDeviceFallbackState('Device slept — re-syncing'),
        status: 'syncing',
        awaitingResync: true,
      })
      void resync()
      return false
    }
    return !state.awaitingResync
  }, [applyState, resync])

  // Initial sync on mount
  useEffect(() => {
    void resync()
  }, [resync])

  // Auto-resync when returning from background, reconnecting, or staying open for long
  useEffect(() => {
    const needsSync = () => {
      const s = latestStateRef.current
      const age = s.syncedAtPerfMs !== null ? performance.now() - s.syncedAtPerfMs : Infinity
      return s.sourceKind === 'device' || age > STALE_SYNC_MS
    }
    const handleVisibility = () => {
      if (document.visibilityState !== 'visible') return
      if (ensureReliableTime() && needsSync()) void resync()
    }
    const handleInterval = () => {
      if (document.visibilityState !== 'visible') return
      const canRetry = performance.now() - lastAttemptPerfRef.current > RETRY_MS
      if (ensureReliableTime() && canRetry && needsSync()) void resync()
    }
    const handleOnline = () => {
      void resync()
    }
    const timer = window.setInterval(handleInterval, CHECK_INTERVAL_MS)
    document.addEventListener('visibilitychange', handleVisibility)
    window.addEventListener('online', handleOnline)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', handleVisibility)
      window.removeEventListener('online', handleOnline)
    }
  }, [ensureReliableTime, resync])

  const getNowMs = useCallback(() => {
    return getReferenceTimeMs(latestStateRef.current, performance.now())
  }, [])

  return { syncState, resync, getNowMs, ensureReliableTime }
}
