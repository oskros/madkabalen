/** Dinners this many days around a plan count for variety. */
export const NEIGHBOUR_DAYS = 7
/** A dish cooked this many days back is held back from new suggestions until nothing else fits. */
export const CONTEXT_DAYS = 28
/** A side dish cooks while the main does, so it may take as long as a quick main. */
export const SIDE_MAX_MINUTES = 45

/** What plan_candidates refuses or clamps; the database holds the same numbers. */
export const CANDIDATE_LIMITS = { exclude: 200, rows: 300, avoid: 20, include: 20, keywords: 15 } as const
export const EXCLUDE_MAX = CANDIDATE_LIMITS.exclude
/** The recipe and ingredient RPCs accept words of this length. */
export const WORD_MIN = 2
export const WORD_MAX = 40

/** How many dishes each pool draws: the planner's pools by evening diet, and Sous's search. */
export const POOL_LIMITS = { mains: 150, veg: 80, vegan: 60, pesc: 60, sides: 100, includeMains: 40, includeSides: 20, search: 80 } as const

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
  }
}
