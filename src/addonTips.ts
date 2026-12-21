import { useEffect, useState } from 'react'
import * as api from './api'
import type { Plan } from './api'
import type { Dinner } from './types'
import type { Diet } from '../supabase/functions/_shared/diet'
import { addonTips, shownTip, type AddonFacts, type AddonKit, type AddonTip } from '../supabase/functions/_shared/addons'

export type DinnerTips = { tips: AddonTip[]; shown: AddonTip | null }

type Loaded = { kit: AddonKit; facts: Map<string, AddonFacts> }

/** The protein tips of each dinner of the plan, by its evening's diet. */
export function useAddonTips(plan: Plan, diets: ReadonlyMap<number, Diet>): (d: Dinner) => DinnerTips {
  const ids = [...new Set(plan.dinners.flatMap((d) => [d.main?.id, d.side?.id]).filter((id): id is string => Boolean(id)))].sort()
  const key = `${ids.join(',')}|${[...plan.settings.avoid].sort().join(',')}`
  const [loaded, setLoaded] = useState<{ key: string; data: Loaded } | null>(null)
  useEffect(() => {
    if (!ids.length) return
    let live = true
    Promise.all([api.addonKit(plan.settings.avoid), api.addonFacts(ids)])
      .then(([kit, rows]) => live && setLoaded({ key, data: { kit, facts: new Map(rows.map((r) => [r.recipe_id, r])) } }))
      .catch(() => {})
    return () => { live = false }
  }, [key])
  const data = loaded?.data
  return (d) => {
    if (!data || !d.main || !data.facts.has(d.main.id)) return { tips: [], shown: null }
    const tips = addonTips(d, data.facts, data.kit, diets.get(d.day))
    const added = d.addonAdded ? addedTip(d, data) : null
    return { tips, shown: added ?? shownTip(tips, d.addonId) }
  }
}

/** An added tip stays shown as added, even when the plan around it changed. */
function addedTip(d: Dinner, data: Loaded): AddonTip | null {
  const addon = data.kit.addons.find((a) => a.id === d.addonId)
  const pick = data.facts.get(d.main!.id)?.picks.find((p) => p.addon_id === d.addonId)
  return addon && pick ? { addon, tip: pick.tip, gain: addon.protein } : null
}
