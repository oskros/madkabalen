/** Dinners this many days around a plan count for variety. */
export const NEIGHBOUR_DAYS = 7
/** A dish cooked this many days back is held back from new suggestions until nothing else fits. */
export const CONTEXT_DAYS = 28

/** What plan_candidates refuses or clamps; the database holds the same numbers. */
export const CANDIDATE_LIMITS = { exclude: 200, rows: 300, avoid: 20, include: 20, keywords: 15 } as const
export const EXCLUDE_MAX = CANDIDATE_LIMITS.exclude
/** The recipe and ingredient RPCs accept words of this length. */
export const WORD_MIN = 2
export const WORD_MAX = 40

/** How much more often plan_candidates draws a source the family set to each level; Aldrig leaves the source out. */
export const SOURCE_FACTORS = { aldrig: 0, mindre: 0.4, normal: 1, mere: 2 } as const
/** plan_candidates divides each recipe's weight by its source's recipe count to this power, so a big source does not drown the rest. */
export const SOURCE_COUNT_POWER = 0.5

/** The source key of a household's own recipes in recipe_sources and source_weights. */
export const OWN_SOURCE = 'egne'

/**
 * Each source's expected share of suggestions, 0 to 1: its factor times its recipe count to 1 - SOURCE_COUNT_POWER, out of all sources.
 * A household's own recipes each weigh like the average library recipe, scaled by their own factor.
 */
export function sourceShares(sources: readonly { host: string; recipes: number }[], level: (host: string) => keyof typeof SOURCE_FACTORS): Map<string, number> {
  const libraryPull = (x: { host: string; recipes: number }) => SOURCE_FACTORS[level(x.host)] * Math.max(0, x.recipes) ** (1 - SOURCE_COUNT_POWER)
  const library = sources.filter((x) => x.host !== OWN_SOURCE)
  const libraryRecipes = library.reduce((sum, x) => sum + Math.max(0, x.recipes), 0)
  const average = libraryRecipes > 0 ? library.reduce((sum, x) => sum + libraryPull(x), 0) / libraryRecipes : 1
  const pull = sources.map((x) => [x.host, x.host === OWN_SOURCE ? SOURCE_FACTORS[level(x.host)] * Math.max(0, x.recipes) * average : libraryPull(x)] as const)
  const total = pull.reduce((sum, [, p]) => sum + p, 0)
  return new Map(pull.map(([host, p]) => [host, total > 0 ? p / total : 0]))
}

/** How many dishes each pool draws: the planner's pools by evening diet, and Sous's search. */
export const POOL_LIMITS = { mains: 150, veg: 80, vegan: 60, pesc: 60, includeMains: 40, search: 80 } as const

/** Season follows the evenings being planned: the month most of them fall in, the earlier one on a tie. */
export function seasonMonth(dates: string[]): number {
  const n = new Map<string, number>()
  for (const d of [...dates].sort()) n.set(d.slice(0, 7), (n.get(d.slice(0, 7)) ?? 0) + 1)
  let best = ''
  for (const [month, k] of n) if (!best || k > n.get(best)!) best = month
  return Number(best.slice(5, 7))
}

/** A recipe that mostly lacks ingredient amounts is never suggested, only picked by hand, as in plan_candidates. */
export const suggestable = (r: { amounts_missing?: boolean | null }) => !r.amounts_missing

/** A dish with no known cooking time passes any limit, as in plan_candidates. */
export const fitsTime = (activeMinutes: number, passiveMinutes: number | null | undefined, limit: number | null) =>
  limit === null || activeMinutes === 0 || activeMinutes + (passiveMinutes ?? 0) <= limit

type HasDishes = { main?: { id: string } | null; side?: { id: string } | null }

export const dinnerRecipeIds = (dinners: readonly HasDishes[]): string[] =>
  dinners.flatMap((s) => [s.main?.id, s.side?.id]).filter((x): x is string => Boolean(x))

export type CandidateQuery = {
  month: number
  mealType?: 'main' | 'side'
  maxMinutes?: number | null
  vegetarian?: boolean
  vegan?: boolean
  pescetarian?: boolean
  avoid?: string[]
  dish?: string[]
  include?: string[]
  keywords?: string[]
  /** The newest ids are kept when there are too many. */
  exclude?: string[]
  require?: string
  limit?: number
  /** Only these recipes, still through every household filter. */
  ids?: string[]
  /** A festmenu's course pool: the menu's own diet, ranked by its focus and kitchen. */
  menu?: string
  course?: string
  /** The kitchen a menu without one of its own keeps to: its hovedret's. */
  cuisine?: string | null
  /** The plan's first and last date: a main made for an occasion is suggested only when they touch its window. */
  from?: string
  to?: string
}

/** The plan_candidates arguments for a pool, the same for the planner and for Sous. */
export function candidateArgs(q: CandidateQuery) {
  return {
    p_meal_type: q.mealType ?? 'main',
    p_max_minutes: q.maxMinutes ?? null,
    p_vegetarian: q.vegetarian ?? false,
    p_vegan: q.vegan ?? false,
    p_pescetarian: q.pescetarian ?? false,
    p_avoid: q.avoid?.length ? q.avoid : null,
    p_dish: q.dish?.length ? q.dish : null,
    p_include: q.include?.length ? q.include : null,
    p_keywords: q.keywords?.length ? q.keywords : null,
    p_exclude: (q.exclude ?? []).slice(-EXCLUDE_MAX),
    p_month: q.month,
    p_limit: q.limit ?? POOL_LIMITS.mains,
    p_require: q.require ?? null,
    ...(q.ids?.length ? { p_ids: q.ids.slice(0, CANDIDATE_LIMITS.rows) } : {}),
    ...(q.menu && q.course ? { p_menu: q.menu, p_course: q.course } : {}),
    ...(q.menu && q.course && q.cuisine ? { p_cuisine: q.cuisine } : {}),
    ...(q.from ? { p_from: q.from, p_to: q.to ?? q.from } : {}),
  }
}
