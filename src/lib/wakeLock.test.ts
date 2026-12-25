import { describe, expect, it, vi } from 'vitest'
import { createWakeLockHolder } from './wakeLock'

const makeLock = () => ({ release: vi.fn(async () => {}) })

describe('createWakeLockHolder', () => {
  it('releases a lock that is granted after stop()', async () => {
    const lock = makeLock()
    let grant: (granted: typeof lock) => void = () => {}
    const holder = createWakeLockHolder(() => new Promise<typeof lock>((r) => (grant = r)))
    const pending = holder.acquire()
    holder.stop()
    grant(lock)
    await pending
    expect(lock.release).toHaveBeenCalledTimes(1)
  })

  it('releases a held lock on stop() and ignores refused requests', async () => {
    const lock = makeLock()
    const holder = createWakeLockHolder(async () => lock)
    await holder.acquire()
    expect(lock.release).not.toHaveBeenCalled()
    holder.stop()
    expect(lock.release).toHaveBeenCalledTimes(1)

    const refused = createWakeLockHolder(() => Promise.reject(new Error('low battery')))
    await expect(refused.acquire()).resolves.toBeUndefined()
  })
})
