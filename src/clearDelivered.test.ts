import { describe, expect, it, vi } from 'vitest'
import { clearDelivered } from './delivered'

describe('clearDelivered', () => {
  it('closes every delivered reminder and clears the badge', async () => {
    const close = vi.fn()
    const clearAppBadge = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { clearAppBadge })
    await clearDelivered({ getNotifications: async () => [{ close }, { close }] as unknown as Notification[] })
    expect(close).toHaveBeenCalledTimes(2)
    expect(clearAppBadge).toHaveBeenCalledOnce()
    vi.unstubAllGlobals()
  })

  it('does nothing when the browser cannot list notifications', async () => {
    vi.stubGlobal('navigator', {})
    await expect(clearDelivered({ getNotifications: async () => { throw new Error('nope') } })).resolves.toBeUndefined()
    vi.unstubAllGlobals()
  })
})
