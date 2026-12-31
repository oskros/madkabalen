import { useEffect, useState } from 'react'
import * as api from './api'
import { displayName } from './recipeText'
import { capitalise } from './text'
import { isFresh, stapleLabel, type Staple, type StapleKit } from '../supabase/functions/_shared/staples'
import type { Dinner, Recipe } from './types'

/** The parts of a dinner that open as a recipe: the main, its side recipe, the staple and the topping. */
export type DinnerPart = 'main' | 'side' | 'staple' | 'topping'

/** `part` names the role ("Tilbehør"), `tab` is the phone switch's short label, `name` the dish as the plan names it. */
export type PartTab = { key: DinnerPart; part: string; tab: string; name: string; recipe: Recipe }

const cards = new Map<string, Recipe>()

/** The recipe cards of these staples' recipes, kept for the session. */
export function useStapleCards(ids: (string | null | undefined)[]): ReadonlyMap<string, Recipe> {
  const key = [...new Set(ids.filter((id): id is string => Boolean(id)))].sort().join(',')
  const [, setLoaded] = useState(0)
  useEffect(() => {
    const missing = key ? key.split(',').filter((id) => !cards.has(id)) : []
    if (!missing.length) return
    let live = true
    api.recipeCards(missing).then((found) => {
      found.forEach((r, id) => cards.set(id, { ...r, house: true }))
      if (live) setLoaded((n) => n + 1)
    }, () => {})
    return () => {
      live = false
    }
  }, [key])
  return cards
}

/** The household's staples with these avoided ingredients applied, once `on`; null until loaded. */
export function useStapleKit(avoid: readonly string[], on: boolean): StapleKit | null {
  const key = [...avoid].sort().join('|')
  const [kit, setKit] = useState<{ key: string; kit: StapleKit } | null>(null)
  useEffect(() => {
    if (!on) return
    let live = true
    api.stapleKit(key ? key.split('|') : []).then((k) => live && setKit({ key, kit: k }), () => {})
    return () => {
      live = false
    }
  }, [key, on])
  return kit?.key === key ? kit.kit : null
}

/** The staple's recipe as its card, or a stand-in carrying the id while the card loads; the sheet fetches the recipe itself. */
function stapleRecipe(s: Staple, name: string, known: ReadonlyMap<string, Recipe>): Recipe | null {
  if (!s.recipe_id) return null
  return known.get(s.recipe_id) ?? {
    id: s.recipe_id, name, source_url: null, active_minutes: 0, passive_minutes: null, tags: [], dish_type: [], needs_side: false,
    is_vegetarian: s.is_vegetarian, is_vegan: s.is_vegan, proteins: [], heroes: [], season_hits: [], rating: null, meal_type: 'side', house: true,
  }
}

export function dinnerParts(d: Dinner, known: ReadonlyMap<string, Recipe>): PartTab[] {
  if (!d.main) return []
  const out: PartTab[] = [{ key: 'main', part: 'Ret', tab: 'Ret', name: displayName(d.main.name), recipe: d.main }]
  if (d.side) out.push({ key: 'side', part: 'Tilbehør', tab: 'Tilbehør', name: displayName(d.side.name), recipe: d.side })
  const plain = (key: 'staple' | 'topping', s: Staple | null | undefined, name: string) => {
    const recipe = s && stapleRecipe(s, name, known)
    if (recipe) out.push({ key, part: key === 'topping' && !isFresh(s) ? 'Topping' : 'Tilbehør', tab: s.short_name || name, name, recipe })
  }
  plain('staple', d.staple, d.staple ? capitalise(stapleLabel(d.main, d.staple)) : '')
  plain('topping', d.topping, d.topping ? capitalise(d.topping.name) : '')
  return out
}
