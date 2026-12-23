import { useEffect } from 'react'

/**
 * Keeps the screen awake (where supported by the browser, e.g. Android Chrome)
 * while waiting for the watch's second hand to cross 12 o'clock.
 */
export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || typeof navigator === 'undefined' || !('wakeLock' in navigator)) {
      return
    }

    let sentinel: WakeLockSentinel | null = null
    let cancelled = false

    const acquire = async () => {
      try {
        if (document.visibilityState !== 'visible' || cancelled) return
        sentinel = await navigator.wakeLock.request('screen')
      } catch {
        // Wake lock can fail on low battery or unsupported contexts; ignore gracefully
      }
    }

    void acquire()

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void acquire()
      }
    }
    document.addEventListener('visibilitychange', handleVisibility)

    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', handleVisibility)
      if (sentinel) {
        void sentinel.release().catch(() => {})
      }
    }
  }, [active])
}
