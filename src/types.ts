export type PairingLevel = 'none' | 'some' | 'full'
export type PairingDim = 'stivelse' | 'groent' | 'protein' | 'friskhed'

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
}

export type StarchKind = 'potato' | 'rice' | 'bread' | 'pasta' | 'grain' | 'other' | 'none'

export type Recipe = {
  id: string
  name: string
  source_url: string | null
  /** The source page no longer holds the recipe, so it is credited by name without a link. */
  source_dead?: boolean
  active_minutes: number
  passive_minutes: number | null
  tags: string[] | null
  dish_type: string[] | null
  needs_side: boolean
  is_vegetarian: boolean
  is_vegan: boolean
  is_pescetarian?: boolean
  main_protein?: 'pork' | 'red_meat' | 'poultry' | 'fish' | 'none' | null
  proteins: string[]
  heroes: string[]
  season_hits: string[]
  rating: number | null
  /** This person reviewed the dish and later deleted the review, so `rating` is null but they are not asked again. */
  review_deleted?: boolean
  ingredient_names?: string[]
  meal_type?: string
  pre_prep_minutes?: number | null
  hidden?: boolean
  hidden_reason?: 'source_gone' | 'meal_kit' | 'incomplete' | 'no_steps' | null
  pairing?: Pairing | null
}

/** One dinner. `day` is `date` as a day number, for date arithmetic and as the dinner's key, since a household has one dinner per date. */
export type Dinner = {
  day: number
  date: string
  main: Recipe | null
  side: Recipe | null
  /** Behold: new suggestions leave this dinner alone. Stored as `plan_slots.locked`. */
  kept: boolean
}

/** The most minutes an evening may take in total. `null` is no limit. */
export type DayLimit = 30 | 45 | 60 | null
export const DAY_LIMITS: DayLimit[] = [30, 45, 60, null]

export type PlanSettings = {
  days: number
  /** Each dinner date's limit; a date that is missing has none. */
  limits: Record<string, number>
  vegDays: number
  veganDays: number
  pescDays: number
  avoid: string[]
  include: string[]
  sides?: 'needed' | 'always'
}

export type Pools = {
  mains: Recipe[]
  veg: Recipe[]
  vegan?: Recipe[]
  pesc?: Recipe[]
  sides: Recipe[]
  include?: Record<string, { mains: Recipe[]; sides: Recipe[] }>
}

export const DEFAULT_PLAN_SETTINGS: PlanSettings = { days: 5, limits: {}, vegDays: 0, veganDays: 0, pescDays: 0, avoid: [], include: [] }
