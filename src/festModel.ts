import type { FoodGroup } from './diet'
import type { Recipe } from './types'

export type CourseKey = 'snacks' | 'forret' | 'mellemret' | 'hovedret' | 'ost' | 'dessert' | 'petit_four'

/** A row of menu_course_types: the course's place in the meal and the flow rules it keeps. */
export type CourseType = {
  course: CourseKey
  position: number
  label: string
  focus_applies: boolean
  kitchen_applies: boolean
  heavy: 'never' | 'always' | 'light_main'
  max_count: number
  /** The ingredient category every dish of the course holds: an ost course is cheese. */
  needs_category?: string | null
  /** At most one starch-heavy dish among these courses. */
  starch_once?: boolean
}

/** A row of menu_focuses. */
export type Focus = { focus: string; position: number; label: string; main_proteins: string[] | null; vegetarian: boolean }

/** A row of course_portion_rules. */
export type PortionRule = { course: CourseKey; kind: 'soup' | 'pasta' | 'shellfish' | 'fish' | 'split' | 'pieces' | 'share' | 'batch'; factor: number | null; per_guest: number | null }

export type CourseCounts = Partial<Record<CourseKey, number>>

export type Menu = {
  id: string
  name: string
  date: string
  serve_at: string
  people: number
  focus: string
  cuisine: string | null
  courses: CourseCounts
  avoid_groups: string[]
  allergies: string[]
  avoid: string[]
  list_id: string | null
}

export type MenuCourse = { menu_id: string; course: CourseKey; slot: number; recipe_id: string | null }

/** What plan_candidates adds to a dish's pairing when it is drawn for a course. */
export type CourseTags = {
  course_fit: 'classic' | 'possible'
  menu_match: boolean
  tyngde?: 'heavy' | 'light' | null
  friskhed?: string | null
  cuisine?: string | null
  meal_type?: string | null
  yield_unit?: string | null
  portion_kind?: 'soup' | 'pasta' | 'shellfish' | 'fish' | null
  /** Made once for the whole menu: a yield of one, a whole cake or jars. */
  batch?: boolean
  /** The people a one-batch recipe serves, when the recipe or a checked portion states it. */
  batch_servings?: number | null
  pre_prep_minutes?: number | null
  post_prep_minutes?: number | null
  /** A hovedret only: false for an everyday dish family or dish type, which a festmenu does not celebrate with. */
  festive?: boolean | null
  /** The vegetables and fruit each guest gets a real amount of, by ingredient family where there is one. */
  veg_keys?: string[] | null
  /** Every weighed vegetable and fruit of the dish; those not in `veg_keys` are garnish. */
  veg_seen?: string[] | null
  /** The key vegetables that are neither fresh nor stored in the menu's month. */
  veg_off?: string[] | null
  /** A course that needs an ingredient: whether the dish holds it. */
  needs_met?: boolean | null
  /** Not the hovedret: the dish brings the starch, as the composer counts it for a side. */
  starchy?: boolean | null
  /** Not the hovedret: cold, warm or either, where the label is sure. */
  served?: 'cold' | 'warm' | 'either' | null
  /** A cold dish of a course that wants warm food in the menu's month. */
  cold_off?: boolean | null
}

export type Candidate = Omit<Recipe, 'pairing'> & { pairing: CourseTags }

/** The cuisine families of recipe_pairing.cuisine a menu can keep to; Middelhav covers Italian. */
export const KITCHENS: { value: string; label: string }[] = [
  { value: 'nordisk', label: 'Nordisk' },
  { value: 'middelhav', label: 'Middelhav' },
  { value: 'fransk', label: 'Fransk' },
  { value: 'asiatisk', label: 'Asiatisk' },
  { value: 'indisk', label: 'Indisk' },
  { value: 'mellemoestlig', label: 'Mellemøstlig' },
  { value: 'latin', label: 'Latinamerikansk' },
  { value: 'amerikansk', label: 'Amerikansk' },
]

export const MENU_PEOPLE_MAX = 40
export const MENU_NAME_MAX = 60
/** cap_menus takes a new date up to this many days ahead. */
export const MENU_DAYS_AHEAD = 366
/** How many dishes of a course the picker draws from. */
export const COURSE_POOL = 60

export const DEFAULT_COURSES: CourseCounts = { forret: 1, hovedret: 1, dessert: 1 }

/** The courses of a menu in serving order, with their counts. */
export const menuCourses = (types: CourseType[], counts: CourseCounts) =>
  [...types].sort((a, b) => a.position - b.position).filter((t) => (counts[t.course] ?? 0) > 0)

export const dishCount = (counts: CourseCounts) => Object.values(counts).reduce((n, c) => n + (c ?? 0), 0)

/** The focus choices a diet leaves: a vegetarian menu has no fish or meat focus, a pescetarian one no meat. The diet, not the focus, makes a menu vegetarian. */
export function focusAllowed(focus: Focus, groups: readonly FoodGroup[]): boolean {
  if (focus.vegetarian) return false
  if (!focus.main_proteins) return true
  const need: Record<string, FoodGroup[]> = { fish: ['fish', 'shellfish'], red_meat: ['red_meat'], poultry: ['poultry'], pork: ['pork'] }
  return focus.main_proteins.some((p) => (need[p] ?? []).some((g) => !groups.includes(g)))
}

/** A focus the diet no longer allows falls back to Blandet. */
export const focusFor = (focuses: Focus[], focus: string, groups: readonly FoodGroup[]): string =>
  focuses.some((f) => f.focus === focus && focusAllowed(f, groups)) ? focus : 'blandet'
