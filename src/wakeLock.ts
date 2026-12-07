import { useEffect, useState } from 'react'

const key = 'keep-screen-on'

export const wakeLockSupported = () => typeof navigator !== 'undefined' && 'wakeLock' in navigator

export function useKeepScreenOn() {
  const [on, setOn] = useState(() => wakeLockSupported() && sessionStorage.getItem(key) === '1')

  useEffect(() => {
    if (!on) return
    let lock: WakeLockSentinel | null = null
    let live = true
    const acquire = async () => {
      if (document.visibilityState !== 'visible' || (lock && !lock.released)) return
      try {
        const next = await navigator.wakeLock.request('screen')
        if (live) lock = next
        else next.release()
      } catch {
        lock = null
      }
    }
    acquire()
    document.addEventListener('visibilitychange', acquire)
    return () => {
      live = false
      document.removeEventListener('visibilitychange', acquire)
      lock?.release().catch(() => {})
    }
  }, [on])

  const toggle = (next: boolean) => {
    sessionStorage.setItem(key, next ? '1' : '0')
    setOn(next)
  }
  return [on, toggle] as const
}
