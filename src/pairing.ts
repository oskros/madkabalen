import type { Pairing, PairingDim, Recipe } from './types'

const GAP_DIMS: PairingDim[] = ['stivelse', 'groent', 'protein']
const DIMS: PairingDim[] = [...GAP_DIMS, 'friskhed']
/** A soup is eaten as it is: it never lacks protein or something fresh. */
const SOUP_GAPS: PairingDim[] = ['stivelse', 'groent']

/** Cuisine families that share a table. The same family or a neutral dish always pairs. */
const NEIGHBOURS = new Set([
  ['nordisk', 'fransk'], ['middelhav', 'fransk'], ['middelhav', 'mellemoestlig'], ['latin', 'amerikansk'], ['mellemoestlig', 'indisk'],
].map((p) => p.sort().join('|')))

export function compatible(a: string, b: string): boolean {
  return a === b || a === 'neutral' || b === 'neutral' || NEIGHBOURS.has([a, b].sort().join('|'))
}

/** What the main lacks: stivelse, groent or protein at none, and something fresh when it is heavy without full friskhed. A soup lacks only stivelse or groent. */
export function gaps(main: Pairing): PairingDim[] {
  const out = GAP_DIMS.filter((d) => main[d] === 'none')
  if (main.tyngde === 'heavy' && main.friskhed !== 'full') out.push('friskhed')
  return main.soup ? out.filter((d) => SOUP_GAPS.includes(d)) : out
}

/** A side covers a dimension only when it has it in full. */
export function covers(side: Pairing): PairingDim[] {
  return DIMS.filter((d) => side[d] === 'full')
}

const servesStarch = (main: Pairing, side: Pairing) => !side.starch_cuisines || side.starch_cuisines.includes(main.cuisine)

/** A starch side only goes with a main whose cuisine serves that starch, whatever the side's own cuisine. */
const starchFits = (main: Pairing, side: Pairing) => side.stivelse !== 'full' || servesStarch(main, side)

const sharesFamily = (main: Pairing, side: Pairing) => (side.families ?? []).some((f) => (main.families ?? []).includes(f))

/**
 * Only cuisines that share a table, and a starch the main's cuisine serves. A soup takes bread or nothing; bread goes
 * with any soup that is not itself a full starch. Otherwise never starch on a main that has any starch, never heavy on
 * heavy, never a second salad on a main with a full one, and never the main's own ingredient family again.
 */
export function goesWith(main: Pairing, side: Pairing): boolean {
  if (!compatible(main.cuisine, side.cuisine) || !starchFits(main, side)) return false
  if (main.soup) {
    if (side.starch_kind !== 'bread' || main.stivelse === 'full' || !servesStarch(main, side)) return false
  } else if (side.stivelse === 'full' && main.stivelse !== 'none') return false
  if (main.tyngde === 'heavy' && side.tyngde === 'heavy') return false
  if (main.friskhed === 'full' && side.friskhed === 'full') return false
  return !sharesFamily(main, side)
}

export function covered(main: Pairing, side: Pairing): PairingDim[] {
  const has = covers(side)
  return gaps(main).filter((d) => has.includes(d))
}

/** Dishes tagged as something other than a side (a condiment, a main, a cake) stay out of the side pool. */
export const inSidePool = (r: Recipe) => !r.pairing || r.pairing.role === 'side'

export const needsSide = (main: Recipe) => (main.pairing ? gaps(main.pairing).length > 0 : main.needs_side)

/** What a condiment is served with. */
export type GoesWith = 'fish' | 'meat' | 'poultry' | 'veg' | 'any'

export type Condiment = { id: string; name: string; cuisine: string; is_vegetarian: boolean; is_vegan: boolean; is_pescetarian: boolean; goes_with?: GoesWith[] | null }

/** The food a main is built on, as a condiment's goes_with names it; null when it is none of them. */
export function mainFood(main: Pick<Recipe, 'main_protein' | 'is_vegetarian'>): Exclude<GoesWith, 'any'> | null {
  if (main.main_protein === 'fish') return 'fish'
  if (main.main_protein === 'red_meat' || main.main_protein === 'pork') return 'meat'
  if (main.main_protein === 'poultry') return 'poultry'
  return main.is_vegetarian ? 'veg' : null
}

/** A condiment not yet tagged with what it goes with is taken to go with anything. */
function servedWith(main: Recipe, c: Condiment): boolean {
  if (!c.goes_with?.length || c.goes_with.includes('any')) return true
  const food = mainFood(main)
  return food !== null && c.goes_with.includes(food)
}

function hash(s: string): number {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0
  return Math.abs(h)
}

/** A sure condiment served with the main's food, of the main's own cuisine when there is one, else of a neighbouring or neutral one; the same main always gets the same. */
export function pickCondiment(main: Recipe, condiments: Condiment[], fits: (c: Condiment) => boolean = () => true): Condiment | null {
  const p = main.pairing
  if (!p?.needs_condiment) return null
  const ok = condiments.filter((c) => compatible(p.cuisine, c.cuisine) && servedWith(main, c) && fits(c))
  const same = ok.filter((c) => c.cuisine === p.cuisine)
  const tier = same.length ? same : ok
  return tier.length ? tier[hash(main.id) % tier.length] : null
}
