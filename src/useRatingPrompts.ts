import { useCallback, useEffect, useState } from 'react'
import * as api from './api'
import { today as todayIn } from './dates'
import { pendingRatings } from './ratingPrompt'
import type { Slot } from './types'

function useMinute() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000)
    return () => clearInterval(t)
  }, [])
  return now
}

export function useRatingPrompts(dinnerTime: string, version: unknown) {
  const now = useMinute()
  const today = todayIn(now)
  const [data, setData] = useState<{ dinners: Slot[]; skipped: Set<string> } | null>(null)
  const [skipped, setSkipped] = useState<Set<string>>(() => new Set())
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

  const skip = useCallback((date: string) => {
    setSkipped((s) => new Set(s).add(date))
    api.skipRating(date).catch(() => {})
  }, [])

  const pending = data ? pendingRatings(data.dinners, new Set([...data.skipped, ...skipped]), now, dinnerTime) : []
  return { pending, today, skip }
}
