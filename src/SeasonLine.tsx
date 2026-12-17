import { useEffect, useState } from 'react'
import * as api from './api'
import { seasonInPlan } from './planner'
import type { Dinner } from './types'
import { loadInSeason, SeasonPop } from './SeasonPop'
import { listedUnder } from './seasonGroups'

export function SeasonLine({ dinners }: { dinners: Dinner[] }) {
  const [season, setSeason] = useState<api.SeasonItem[] | null>(null)
  const planned = dinners.some((s) => s.main)

  useEffect(() => {
    if (!planned) return
    loadInSeason().then((s) => setSeason(s.items), () => setSeason([]))
  }, [planned])

  if (!planned || !season?.length) return null
  const hits = seasonInPlan(dinners, listedUnder(season))
  return (
    <div className="season-line">
      {hits.length > 0 && <p>I sæson i planen: <strong>{hits.join(', ')}</strong></p>}
      <SeasonPop className="link-btn">{hits.length > 0 ? 'Se alt i sæson' : 'Se sæsonens råvarer'}</SeasonPop>
    </div>
  )
}
