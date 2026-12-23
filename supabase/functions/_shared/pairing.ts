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

const GAP_DIMS: PairingDim[] = ['stivelse', 'groent', 'protein']
const DIMS: PairingDim[] = [...GAP_DIMS, 'friskhed']
/** A soup is eaten as it is: it never lacks protein or something fresh. */
const SOUP_GAPS: PairingDim[] = ['stivelse', 'groent']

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
