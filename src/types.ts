import type { Composed } from '../supabase/functions/_shared/composer'
import type { Pairing } from '../supabase/functions/_shared/pairing'
import type { Staple, StapleKit } from '../supabase/functions/_shared/staples'
export type { Pairing, PairingDim, PairingLevel, StarchKind } from '../supabase/functions/_shared/pairing'

export type Protein = 'pork' | 'red_meat' | 'poultry' | 'fish' | 'plant'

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
  main_protein?: Protein | 'none' | null
  proteins: string[]
  /** The meat and fish groups the badge shows, main protein first. */
  protein_groups?: Protein[]
  heroes: string[]
  season_hits: string[]
  rating: number | null
  /** This person reviewed the dish and later deleted the review, so `rating` is null but they are not asked again. */
  review_deleted?: boolean
  ingredient_names?: string[]
  meal_type?: string
  pre_prep_minutes?: number | null
  post_prep_minutes?: number | null
  hidden?: boolean
  /** `draft`, `deleted` and `replaced` are a household's own recipe being written, soft-deleted or rewritten as a copy: it stays on plans and lists as it is. */
  hidden_reason?: 'source_gone' | 'meal_kit' | 'incomplete' | 'no_steps' | 'duplicate' | 'not_a_recipe' | 'draft' | 'deleted' | 'replaced' | null
  pairing?: Pairing | null
  /** Months until the season of a hero that does not keep and cannot be bought now; null or 0 when none. */
  off_season?: number | null
  /** Most of the recipe's main ingredients have no amount, so it is shown but never suggested. */
  amounts_missing?: boolean
  /** Written by Madkabalen: a staple's recipe. */
  house?: boolean
}

/** One dinner. `day` is `date` as a day number, for date arithmetic and as the dinner's key, since a household has one dinner per date. */
export type Dinner = {
  day: number
  date: string
  main: Recipe | null
  side: Recipe | null
  /** A plain staple served with the dinner ("+ ris"). Stored as `plan_slots.staple_id`. */
  staple?: Staple | null
  /** A soup's topping ("+ sprøde baconterninger"), a staple of kind topping, or a plain salad or vegetable sticks, a staple of kind grønt. Stored as `plan_slots.topping_id`. */
  topping?: Staple | null
  /** The protein tip the family rotated to (null: the first that fits). Stored as `plan_slots.addon_id`. */
  addonId?: string | null
  /** The tip is on the shopping list, bought per person as a line of the main. Stored as `plan_slots.addon_added`. */
  addonAdded?: boolean
  /** The Passer med sauce the family rotated to (null: the first that fits). Stored as `plan_slots.sauce_id`. */
  sauceId?: string | null
  /** The sauce is added: on the shopping list as its recipe, and in the dinner's kcal. Stored as `plan_slots.sauce_added`. */
  sauceAdded?: boolean
  /** The added sauce's recipe. */
  sauce?: Recipe | null
  /** The added sauce is bought as its family's product, not made. Stored as `plan_slots.sauce_bought`. */
  sauceBought?: boolean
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
  /** Favoritdage: at least this many evenings get one of the household's favourites. */
  favDays?: number
  avoid: string[]
  include: string[]
}

export type Pools = {
  mains: Recipe[]
  veg: Recipe[]
  vegan?: Recipe[]
  pesc?: Recipe[]
  /** Every staple with the household's rules applied, and the cuisines' rankings. */
  staples?: StapleKit
  include?: Record<string, { mains: Recipe[] }>
  /** The composer's ranking per main and evening diet (`composeKey`), filled as mains are picked, and the ranked sides' cards. */
  composed?: Map<string, Composed>
  sideCards?: Map<string, Recipe>
  /** Ranked sides whose cards are fetched only for the ones a new plan picks. */
  uncarded?: Set<string>
  /** The draw's seed: the same pools rank the same sides. */
  seed?: string
  month?: number
  /** The favourites that pass the household's filters, and every favourite's id. */
  favourites?: Recipe[]
  favouriteIds?: string[]
  /** Dish types two mains on evenings running never share (`spaced_dish_types`). */
  spaced?: ReadonlySet<string>
}

export const DEFAULT_PLAN_SETTINGS: PlanSettings = { days: 5, limits: {}, vegDays: 0, veganDays: 0, pescDays: 0, favDays: 0, avoid: [], include: [] }

/** A recipe's waits in minutes: before its cooking, and after it for a dish made ahead. */
export type Waits = { pre: number; post: number }
