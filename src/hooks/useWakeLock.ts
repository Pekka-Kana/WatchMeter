import { useEffect } from 'react'
import { createWakeLockHolder } from '../lib/wakeLock'

/**
 * Keeps the screen awake (where supported by the browser, e.g. Android Chrome)
 * while waiting for the watch's second hand to cross 12 o'clock.
 */
export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || typeof navigator === 'undefined' || !('wakeLock' in navigator)) {
      return
    }

    const holder = createWakeLockHolder(() => navigator.wakeLock.request('screen'))
    const acquireIfVisible = () => {
      if (document.visibilityState === 'visible') void holder.acquire()
    }

    acquireIfVisible()
    document.addEventListener('visibilitychange', acquireIfVisible)
    return () => {
      document.removeEventListener('visibilitychange', acquireIfVisible)
      holder.stop()
    }
  }, [active])
}
