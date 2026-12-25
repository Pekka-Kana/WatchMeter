export interface ReleasableLock {
  release: () => Promise<void>
}

/**
 * Holds at most one wake lock. A lock granted after stop() is released straight away,
 * so leaving a screen quickly can't keep the display on.
 */
export function createWakeLockHolder(request: () => Promise<ReleasableLock>) {
  let sentinel: ReleasableLock | null = null
  let stopped = false

  const release = (lock: ReleasableLock) => lock.release().catch(() => {})

  return {
    async acquire(): Promise<void> {
      if (stopped) return
      try {
        const next = await request()
        if (stopped) {
          await release(next)
          return
        }
        const previous = sentinel
        sentinel = next
        if (previous) await release(previous)
      } catch {
        // Wake lock can fail on low battery or unsupported contexts; ignore gracefully
      }
    },
    stop(): void {
      stopped = true
      if (sentinel) void release(sentinel)
      sentinel = null
    },
  }
}
