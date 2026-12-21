import { useEffect, useState } from 'react'
import * as api from './api'
import type { Dinner } from './types'
import { capitalise } from './text'
import { stapleAmount } from './staples'
import type { Addon } from '../supabase/functions/_shared/addons'

/** The tip added to a plan dinner, as a line under the recipe's ingredients. */
export function AddedTip({ dinner, servings, people }: { dinner: Dinner; servings: number; people: number }) {
  const [tip, setTip] = useState<{ addon: Addon; text: string } | null>(null)
  const id = dinner.addonId
  const main = dinner.main?.id
  useEffect(() => {
    if (!id || !main) return
    let live = true
    Promise.all([api.addonKit(), api.addonFacts([main])]).then(([kit, [facts]]) => {
      const addon = kit.addons.find((a) => a.id === id)
      const pick = facts?.picks.find((p) => p.addon_id === id)
      if (live && addon && pick) setTip({ addon, text: pick.tip })
    }).catch(() => {})
    return () => { live = false }
  }, [id, main])
  if (!tip) return null
  return (
    <table className="addon-ing">
      <tbody>
        <tr className="ing-group"><th colSpan={2}>Tip</th></tr>
        <tr>
          <td className="amt">{stapleAmount(tip.addon, servings, people)}</td>
          <td className="item">{capitalise(tip.text)}</td>
        </tr>
      </tbody>
    </table>
  )
}
