import { useEffect, useState } from 'react'
import * as api from './api'
import { addonPart } from './category'
import { displayName } from './recipeText'
import { capitalise } from './text'
import { isFresh, stapleLabel, type Staple, type StapleKit } from '../supabase/functions/_shared/staples'
import type { Addon } from '../supabase/functions/_shared/addons'
import type { Dinner, Recipe } from './types'

/** The parts of a dinner, each with its own tab on the recipe sheet: the main, its side recipe, the staple, the topping, the added protein tip and the added sauce. */
export type DinnerPart = 'main' | 'side' | 'staple' | 'topping' | 'addon' | 'sauce'

/**
 * `part` names the role ("Tilbehør"), `tab` is the phone switch's short label, `name` the dish as the plan names it.
 * A part without a recipe (the protein tip) is one ingredient bought per person: `plain` carries its amount.
 */
export type PartTab = {
  key: DinnerPart
  part: string
  tab: string
  name: string
  recipe: Recipe | null
  plain?: Pick<Staple, 'per_person' | 'unit' | 'is_vegetarian' | 'is_vegan'> & { protein_groups?: Recipe['protein_groups']; kcal?: number | null }
}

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

/** The household's protein tips by id, once `on`; null until loaded. */
export function useAddonKit(avoid: readonly string[], on: boolean): ReadonlyMap<string, Addon> | null {
  const key = [...avoid].sort().join('|')
  const [kit, setKit] = useState<{ key: string; addons: Map<string, Addon> } | null>(null)
  useEffect(() => {
    if (!on) return
    let live = true
    api.addonKit(key ? key.split('|') : []).then((k) => live && setKit({ key, addons: new Map(k.addons.map((a) => [a.id, a])) }), () => {})
    return () => {
      live = false
    }
  }, [key, on])
  return kit?.key === key ? kit.addons : null
}

/** The dinner's parts in tab order; `addon` is the added tip's add-on, once known. */
export function dinnerParts(d: Dinner, known: ReadonlyMap<string, Recipe>, addon: Addon | null = null): PartTab[] {
  if (!d.main) return []
  const out: PartTab[] = [{ key: 'main', part: 'Ret', tab: 'Ret', name: displayName(d.main.name), recipe: d.main }]
  if (d.side) out.push({ key: 'side', part: 'Tilbehør', tab: 'Tilbehør', name: displayName(d.side.name), recipe: d.side })
  const plain = (key: 'staple' | 'topping', s: Staple | null | undefined, name: string) => {
    if (!s) return
    const recipe = stapleRecipe(s, name, known)
    out.push({ key, part: key === 'topping' && !isFresh(s) ? 'Topping' : 'Tilbehør', tab: s.short_name || name, name, recipe, plain: recipe ? undefined : s })
  }
  plain('staple', d.staple, d.staple ? capitalise(stapleLabel(d.main, d.staple)) : '')
  plain('topping', d.topping, d.topping ? capitalise(d.topping.name) : '')
  if (d.addonAdded && addon) {
    const name = capitalise(addon.name)
    out.push({ key: 'addon', part: 'Tilføjet', tab: capitalise(addon.ingredient), name, recipe: null, plain: { ...addon, ...addonPart(addon) } })
  }
  if (d.sauceAdded && d.sauce) out.push({ key: 'sauce', part: 'Tilbehør', tab: 'Sauce', name: displayName(d.sauce.name), recipe: d.sauce })
  return out
}
