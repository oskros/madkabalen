import type { Pairing, PairingDim, Recipe } from './types'

const GAP_DIMS: PairingDim[] = ['stivelse', 'groent', 'protein']
const DIMS: PairingDim[] = [...GAP_DIMS, 'friskhed']

/** Cuisine families that share a table. The same family or a neutral dish always pairs. */
const NEIGHBOURS = new Set([
  ['nordisk', 'fransk'], ['middelhav', 'fransk'], ['middelhav', 'mellemoestlig'], ['latin', 'amerikansk'], ['mellemoestlig', 'indisk'],
].map((p) => p.sort().join('|')))

export function compatible(a: string, b: string): boolean {
  return a === b || a === 'neutral' || b === 'neutral' || NEIGHBOURS.has([a, b].sort().join('|'))
}

/** What the main lacks: stivelse, groent or protein at none, and something fresh when it is heavy without full friskhed. */
export function gaps(main: Pairing): PairingDim[] {
  const out = GAP_DIMS.filter((d) => main[d] === 'none')
  if (main.tyngde === 'heavy' && main.friskhed !== 'full') out.push('friskhed')
  return out
}

/** A side covers a dimension only when it has it in full. */
export function covers(side: Pairing): PairingDim[] {
  return DIMS.filter((d) => side[d] === 'full')
}

/** Never starch on a main that has any starch, never heavy on heavy, and only cuisines that share a table. */
export function goesWith(main: Pairing, side: Pairing): boolean {
  if (!compatible(main.cuisine, side.cuisine)) return false
  if (side.stivelse === 'full' && main.stivelse !== 'none') return false
  return !(main.tyngde === 'heavy' && side.tyngde === 'heavy')
}

export function covered(main: Pairing, side: Pairing): PairingDim[] {
  const has = covers(side)
  return gaps(main).filter((d) => has.includes(d))
}

/** Dishes tagged as something other than a side (a condiment, a main, a cake) stay out of the side pool. */
export const inSidePool = (r: Recipe) => !r.pairing || r.pairing.role === 'side'

export const needsSide = (main: Recipe) => (main.pairing ? gaps(main.pairing).length > 0 : main.needs_side)

export type Condiment = { id: string; name: string; cuisine: string; is_vegetarian: boolean; is_vegan: boolean; is_pescetarian: boolean }

function hash(s: string): number {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0
  return Math.abs(h)
}

/** A sure condiment of the main's own cuisine when there is one, else of a neighbouring or neutral one; the same main always gets the same. */
export function pickCondiment(main: Recipe, condiments: Condiment[], fits: (c: Condiment) => boolean = () => true): Condiment | null {
  const p = main.pairing
  if (!p?.needs_condiment) return null
  const ok = condiments.filter((c) => compatible(p.cuisine, c.cuisine) && fits(c))
  const same = ok.filter((c) => c.cuisine === p.cuisine)
  const tier = same.length ? same : ok
  return tier.length ? tier[hash(main.id) % tier.length] : null
}
