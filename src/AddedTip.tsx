import { useEffect, useState } from 'react'
import * as api from './api'
import type { Dinner } from './types'
import { capitalise } from './text'
import { stapleAmount } from './staples'
import type { Addon } from '../supabase/functions/_shared/addons'

/** The tip added to a plan dinner, as a line under the recipe's ingredients. */
export function AddedTip({ dinner, servings, people }: { dinner: Dinner; servings: number; people: number }) {
  const [addon, setAddon] = useState<Addon | null>(null)
  const id = dinner.addonId
  useEffect(() => {
    if (!id) return
    let live = true
    api.addonKit().then((kit) => {
      const hit = kit.addons.find((a) => a.id === id)
      if (live && hit) setAddon(hit)
    }).catch(() => {})
    return () => { live = false }
  }, [id])
  if (!addon) return null
  return (
    <table className="addon-ing">
      <tbody>
        <tr className="ing-group"><th colSpan={2}>Tilføjet</th></tr>
        <tr>
          <td className="amt"><span className="amt-lead">{stapleAmount(addon, servings, people)}</span></td>
          <td className="item">{capitalise(addon.name)}</td>
        </tr>
      </tbody>
    </table>
  )
}
