import { useEffect, useState } from 'react'
import * as api from './api'
import { seasonInPlan } from './planner'
import type { Dinner } from './types'
import { loadInSeason, SeasonPop } from './SeasonPop'
import { listedNames, listedUnder } from './seasonGroups'

let seasonNow: Promise<string[]> | null = null
const loadSeasonNow = () =>
  (seasonNow ??= Promise.all([api.includeSuggestions(16), loadInSeason().catch(() => null)])
    .then(([rows, season]) => listedNames(rows.filter((r) => r.in_season).map((r) => r.name), listedUnder(season?.items ?? [])).slice(0, 5))
    .catch(() => {
      seasonNow = null
      return []
    }))

export function SeasonLine({ dinners }: { dinners: Dinner[] }) {
  const [now, setNow] = useState<string[]>([])
  const [season, setSeason] = useState<api.SeasonItem[] | null>(null)
  const planned = dinners.some((s) => s.main)

  useEffect(() => {
    if (!planned) return
    loadSeasonNow().then(setNow)
    loadInSeason().then((s) => setSeason(s.items), () => setSeason([]))
  }, [planned])

  const hits = season ? seasonInPlan(dinners, listedUnder(season)) : []
  if (!planned || (now.length === 0 && hits.length === 0)) return null
  return (
    <p className="season-line">
      {now.length > 0 && <>I sæson nu: <SeasonPop text={now.join(', ')} /></>}
      {now.length > 0 && hits.length > 0 && <br />}
      {hits.length > 0 && <>I planen: <strong>{hits.join(', ')}</strong></>}
    </p>
  )
}
