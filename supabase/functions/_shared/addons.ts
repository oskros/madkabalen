import type { Diet } from './diet.ts'

/** Dinners measuring up to this many grams of protein per person, side and staple included, get a tip; above it a tip is noise. */
export const TIP_MAX = 18

/** A tip must add at least this much protein per person at its realistic amount. */
export const MIN_GAIN = 5

/** Grams per portion from which an egg is a main part of the dish rather than a binder. */
export const EGG_MAIN_G = 40

/** Grams per portion from which pulses or other plant protein carry the dish. */
export const PLANT_MAIN_G = 30

export type AddonKind = 'egg' | 'pork' | 'cheese' | 'legume' | 'soy' | 'seed' | 'nut'

/** One add-on of `protein_addons`, as `addon_kit` gives it: `protein` per person at `per_person`, `allowed` by the household's diet, allergies and avoided ingredients. */
export type Addon = {
  id: string
  ingredient: string
  name: string
  kind: AddonKind
  per_person: number
  unit: 'g' | 'stk'
  protein: number
  is_vegetarian: boolean
  is_vegan: boolean
  allowed: boolean
  /** kcal per person at `per_person`; null when the ingredient has no estimate. */
  kcal: number | null
}

/** `staples`: protein per person of each staple by id. */
export type AddonKit = { addons: Addon[]; staples: Record<string, number> }

/** A recipe as `recipe_addon_facts` measures it, per portion; `protein` is null when a protein-dense line has no grams. */
export type AddonFacts = {
  recipe_id: string
  protein: number | null
  egg_g: number
  cheese_g: number
  plant_g: number
  pork_g: number
  fish_g: number
  has_addons: string[]
  picks: { addon_id: string; tip: string }[]
}

export type AddonDinner = {
  main: { id: string; dish_type?: string[] | null } | null
  side?: { id: string } | null
  staple?: { id: string } | null
  topping?: { id: string; ingredient: string; protein_groups?: string[] } | null
}

export type AddonTip = { addon: Addon; tip: string; gain: number }

/** Protein per person of the whole dinner, or null when the main or side is not measured. */
export function dinnerProtein(d: AddonDinner, facts: ReadonlyMap<string, AddonFacts>, kit: AddonKit): number | null {
  if (!d.main) return null
  const main = facts.get(d.main.id)?.protein
  const side = d.side ? facts.get(d.side.id)?.protein : 0
  if (main == null || side == null) return null
  return main + side + (d.staple ? kit.staples[d.staple.id] ?? 0 : 0) + (d.topping ? kit.staples[d.topping.id] ?? 0 : 0)
}

const fitsEvening = (a: Addon, diet: Diet | undefined) => diet !== 'vegan' || a.is_vegan

/** Why this add-on does not fit the dinner, or null when it fits. */
export function whyNot(a: Addon, d: AddonDinner, facts: ReadonlyMap<string, AddonFacts>, diet: Diet | undefined): string | null {
  const main = facts.get(d.main!.id)!
  const side = d.side ? facts.get(d.side.id) : undefined
  const dishes = side ? [main, side] : [main]
  const pork = d.topping?.protein_groups?.includes('pork')
  if (!a.allowed) return 'household rule'
  if (!fitsEvening(a, diet)) return 'vegan evening'
  if (a.protein < MIN_GAIN) return 'too little protein'
  if (a.kind !== 'egg' && dishes.some((x) => x.has_addons.includes(a.id))) return 'already in the dinner'
  if (d.topping?.ingredient === a.ingredient) return 'already the topping'
  switch (a.kind) {
    case 'egg':
      return dishes.some((x) => x.egg_g >= EGG_MAIN_G) || d.main!.dish_type?.includes('omelet') ? 'egg is a main part' : null
    case 'cheese':
      if (main.cheese_g > 0) return 'cheese in the main'
      return dishes.some((x) => x.fish_g > 0) ? 'cheese beside fish' : null
    case 'pork':
      if (pork || dishes.some((x) => x.pork_g > 0)) return 'pork already in the dinner'
      return dishes.some((x) => x.fish_g > 0) ? 'pork beside fish' : null
    case 'legume':
    case 'soy':
      return dishes.some((x) => x.plant_g >= PLANT_MAIN_G) ? 'pulses carry the dish' : null
    default:
      return null
  }
}

/** The main's ranked picks that fit this dinner, for a dinner at or under `TIP_MAX`; empty otherwise. */
export function addonTips(d: AddonDinner, facts: ReadonlyMap<string, AddonFacts>, kit: AddonKit, diet: Diet | undefined): AddonTip[] {
  const total = dinnerProtein(d, facts, kit)
  if (total == null || total > TIP_MAX) return []
  const byId = new Map(kit.addons.map((a) => [a.id, a]))
  return facts.get(d.main!.id)!.picks.flatMap((p) => {
    const addon = byId.get(p.addon_id)
    return addon && !whyNot(addon, d, facts, diet) ? [{ addon, tip: p.tip, gain: addon.protein }] : []
  })
}

/** The tip the family rotated to, else the first. */
export const shownTip = (tips: AddonTip[], chosen: string | null | undefined) => tips.find((t) => t.addon.id === chosen) ?? tips[0] ?? null

/** The pick after the shown one, round to the first. */
export function nextTip(tips: AddonTip[], chosen: string | null | undefined): AddonTip | null {
  if (tips.length < 2) return null
  const at = tips.findIndex((t) => t.addon.id === shownTip(tips, chosen)!.addon.id)
  return tips[(at + 1) % tips.length]
}

type Slot = { date: string; main?: { id: string } | null; addonId?: string | null; addonAdded?: boolean; sauceId?: string | null; sauceAdded?: boolean; sauceBought?: boolean }

/** A new main on a date takes no tip or sauce with it unless it moved with it, as `plan_slots_addon_follows_main` does in the database. */
export function addonFollowsMain<T extends Slot>(before: Slot[], after: T[]): T[] {
  const old = new Map(before.map((s) => [s.date, s]))
  return after.map((s) => {
    const o = old.get(s.date)
    if (!o || (o.main?.id ?? null) === (s.main?.id ?? null)) return s
    const sameAddon = (o.addonId ?? null) === (s.addonId ?? null) && Boolean(o.addonAdded) === Boolean(s.addonAdded)
    const sameSauce = (o.sauceId ?? null) === (s.sauceId ?? null) && Boolean(o.sauceAdded) === Boolean(s.sauceAdded)
    let next = s
    if (sameAddon && (s.addonId || s.addonAdded)) next = { ...next, addonId: null, addonAdded: false }
    if (sameSauce && (s.sauceId || s.sauceAdded)) next = { ...next, sauceId: null, sauceAdded: false, sauceBought: false, sauce: null }
    return next
  })
}
