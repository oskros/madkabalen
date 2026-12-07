import { useEffect, useState } from 'react'
import * as api from './api'
import { seasonInPlan } from './planner'
import type { Slot } from './types'

let seasonNow: Promise<string[]> | null = null
const loadSeasonNow = () =>
  (seasonNow ??= api.includeSuggestions(16).then((rows) => rows.filter((r) => r.in_season).slice(0, 5).map((r) => r.name)).catch(() => {
    seasonNow = null
    return []
  }))

export function SeasonLine({ slots }: { slots: Slot[] }) {
  const hits = seasonInPlan(slots)
  const [now, setNow] = useState<string[]>([])
  const empty = hits.length === 0 && slots.some((s) => s.main)

  useEffect(() => {
    if (empty) loadSeasonNow().then(setNow)
  }, [empty])

  if (hits.length > 0) return <p className="basket">I sæson: <strong>{hits.join(', ')}</strong></p>
  if (!empty || now.length === 0) return null
  return (
    <p className="basket">
      Ingen råvarer i sæson i planens retter. I sæson nu: <strong>{now.join(', ')}</strong>
    </p>
  )
}
