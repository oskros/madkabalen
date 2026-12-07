import { useCallback, useEffect, useState } from 'react'
import * as api from './api'
import { today as todayIn } from './dates'
import { ratingEntries } from './ratingPrompt'
import type { Slot } from './types'

export function useMinute() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000)
    return () => clearInterval(t)
  }, [])
  return now
}

const union = (a: Set<string>, b: Iterable<string>) => new Set([...a, ...b])

export function useRatingPrompts(dinnerTime: string, version: unknown) {
  const now = useMinute()
  const today = todayIn(now)
  const [data, setData] = useState<{ dinners: Slot[]; dismissed: Set<string>; seen: Set<string> } | null>(null)
  const [dismissed, setDismissed] = useState<Set<string>>(() => new Set())
  const [seen, setSeen] = useState<Set<string>>(() => new Set())
  const [tick, setTick] = useState(0)

  useEffect(() => {
    const refresh = () => setTick((t) => t + 1)
    const onVisible = () => document.visibilityState === 'visible' && refresh()
    window.addEventListener(api.ratedEvent, refresh)
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.removeEventListener(api.ratedEvent, refresh)
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  useEffect(() => {
    let live = true
    api.ratingDinners(today).then((d) => live && setData(d)).catch(() => {})
    return () => {
      live = false
    }
  }, [today, version, tick])

  const dismiss = useCallback((dates: string[]) => {
    setDismissed((s) => union(s, dates))
    api.dismissRatings(dates).catch(() => {})
  }, [])

  const markSeen = useCallback((dates: string[]) => {
    setSeen((s) => union(s, dates))
    api.markRatingsSeen(dates).catch(() => {})
  }, [])

  const entries = data ? ratingEntries(data.dinners, union(data.dismissed, dismissed), union(data.seen, seen), now, dinnerTime) : []
  return { entries, today, dismiss, markSeen }
}
