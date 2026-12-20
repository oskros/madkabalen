export type PairingLevel = 'none' | 'some' | 'full'
export type PairingDim = 'stivelse' | 'groent' | 'protein' | 'friskhed'
export type StarchKind = 'potato' | 'rice' | 'bread' | 'pasta' | 'grain' | 'other' | 'none'

/** What a condiment is served with. */
export type GoesWith = 'fish' | 'meat' | 'poultry' | 'veg' | 'any'

/** What a dish has on the plate, from recipe_pairing. */
export type Pairing = Record<PairingDim, PairingLevel> & {
  role: 'main' | 'side' | 'condiment' | 'other'
  role_confidence: 'sure' | 'unsure'
  tyngde: 'heavy' | 'light'
  cuisine: string
  needs_condiment: boolean
  /** What the starch is, from the ingredients. */
  starch_kind?: StarchKind
  /** The cuisines that serve this starch kind. */
  starch_cuisines?: string[]
  soup?: boolean
  /** The ingredient families of the main ingredients (kål, bønner, svampe, ost, selleri). */
  families?: string[]
  /** On a condiment: what it is served with. */
  goes_with?: GoesWith[] | null
  /** What the source serves the dish with, in its order. */
  served_with?: ServedTip[]
  /** Sides the recipe makes itself ("Med agurkesalat"); its pairing tags already count them. */
  included_sides?: string[]
  /** On a main: the kind of dish a sauce is paired with (stegt fisk, frikadeller, oksesteak). */
  dish_family?: string | null
  /** On a side: the kind of side a sauce is paired with (pommes frites, brød). */
  side_family?: string | null
  /** Only a sure family lets a sauce be suggested. */
  family_sure?: boolean
  /** A complete burger, hotdog or sandwich still gets a side, from the families its dish type takes. */
  wants_side?: boolean
}

/** A source's tip: `staple` is the plain staple that covers it; `sides` are side recipes that match a salad or prepared side. */
export type ServedTip = { name: string; kind: string; staple: string | null; sides?: string[] }

type Paired = { pairing?: Pairing | null; meal_type?: string | null }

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

export const sharesFamily = (main: Pairing, side: Pairing) => (side.families ?? []).some((f) => (main.families ?? []).includes(f))

/**
 * Only cuisines that share a table, and a starch the main's cuisine serves. A soup takes bread or nothing; bread goes
 * with any soup that is not itself a full starch. Otherwise never starch on a main that has any starch, never a second
 * salad on a main with a full one, and never the main's own ingredient family again.
 */
export function goesWith(main: Pairing, side: Pairing): boolean {
  if (!compatible(main.cuisine, side.cuisine) || !starchFits(main, side)) return false
  if (main.soup) {
    if (side.starch_kind !== 'bread' || main.stivelse === 'full' || !servesStarch(main, side)) return false
  } else if (side.stivelse === 'full' && main.stivelse !== 'none') return false
  if (main.friskhed === 'full' && side.friskhed === 'full') return false
  return !sharesFamily(main, side)
}

export function covered(main: Pairing, side: Pairing): PairingDim[] {
  const has = covers(side)
  return gaps(main).filter((d) => has.includes(d))
}

/** Stivelse, groent and protein are what a dinner must have; friskhed is only nice to have. */
export const musts = (got: PairingDim[]) => got.filter((d) => GAP_DIMS.includes(d))

const LEVEL: Record<PairingLevel, number> = { none: 0, some: 1, full: 2 }

/** A main with only some protein, as a tart with a few eggs in the dough; a soup is eaten as it is. */
export const thinProtein = (main: Pairing) => main.protein === 'some' && !main.soup

/**
 * Beside a main thin on protein, how much a side adds: its protein first (full 4, some 2), then 1 more for full
 * vegetables beside a main with only some, and 1 less for a side of only vegetables beside a main full of them.
 * 0 beside any other main.
 */
export function proteinLift(main: Pairing, side: Pairing): number {
  if (!thinProtein(main)) return 0
  const greens = side.groent === 'full' ? (main.groent === 'some' ? 1 : main.groent === 'full' && side.protein === 'none' && side.stivelse === 'none' ? -1 : 0) : 0
  return 2 * LEVEL[side.protein] + greens
}

/** How well a side fills the main's must-haves: 2 when it brings the missing starch, 1 when it brings another missing must-have, else 0. */
export const mustTier = (got: PairingDim[]) => (got.includes('stivelse') ? 2 : musts(got).length ? 1 : 0)

/** A bread typed Bagværk is a side only when its pairing says it is a side and its starch is bread; cakes and sweet buns are not. */
export const breadSide = (r: Paired) => r.pairing?.role === 'side' && r.pairing.starch_kind === 'bread'

/** Dishes tagged as something other than a side (a condiment, a main, a cake) stay out of the side pool, and so does baking that is no bread side. */
export const inSidePool = (r: Paired) => (r.meal_type === 'baking' ? breadSide(r) : !r.pairing || r.pairing.role === 'side')

/** An untagged main or side pairs with anything. */
export const pairs = (main: Paired, side: Paired) => !main.pairing || !side.pairing || goesWith(main.pairing, side.pairing)

export const sideSuits = (main: Paired, side: Paired) => inSidePool(side) && pairs(main, side)

export const needsSide = (main: Paired & { needs_side: boolean }) => (main.pairing ? gaps(main.pairing).length > 0 || Boolean(main.pairing.wants_side) : main.needs_side)
