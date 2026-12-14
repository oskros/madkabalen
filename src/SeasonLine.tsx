import { useEffect, useId, useState } from 'react'
import * as api from './api'
import { seasonInPlan } from './planner'
import type { Dinner } from './types'
import { loadInSeason, SeasonKinds } from './SeasonPop'
import { listedUnder } from './seasonGroups'
import { showInExplore } from './exploreLink'
import { Down } from './icons'

export function SeasonLine({ dinners }: { dinners: Dinner[] }) {
  const [season, setSeason] = useState<api.SeasonItem[] | null>(null)
  const [open, setOpen] = useState(false)
  const id = useId()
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
      <button type="button" className="link-btn with-icon season-toggle" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        {hits.length > 0 ? 'Se alt i sæson' : 'Se sæsonens råvarer'}<Down />
      </button>
      <div id={id} hidden={!open}>
        {open && <SeasonKinds items={season} onPick={showInExplore} />}
      </div>
    </div>
  )
}
