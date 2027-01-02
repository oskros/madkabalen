import { describe, expect, it } from 'vitest'
import { AVOID_MAX } from '../supabase/functions/chat/context'
import { DIET_DAY_WORDS } from '../supabase/functions/_shared/diet'
import { CANDIDATE_LIMITS, candidateArgs, EXCLUDE_MAX, fitsTime, OWN_SOURCE, POOL_LIMITS, sourceShares } from '../supabase/functions/_shared/planning'

const SHARED = '../supabase/functions/_shared/'

const RAW = {
  ...import.meta.glob<string>(['./**/*.{ts,tsx}', '!./**/*.test.{ts,tsx}'], { query: '?raw', import: 'default', eager: true }),
  ...import.meta.glob<string>('../supabase/functions/**/*.ts', { query: '?raw', import: 'default', eager: true }),
}
const FILES = Object.entries(RAW).map(([path, text]) => ({ path, text }))

/** Rules the planner and Sous must apply the same way; each is defined once, in _shared, and imported by both. */
const SHARED_RULES = [
  'seasonMonth', 'fitsTime', 'suggestable', 'dinnerRecipeIds', 'candidateArgs', 'NEIGHBOUR_DAYS', 'CONTEXT_DAYS', 'EXCLUDE_MAX', 'SIDE_MAX_MINUTES',
  'POOL_LIMITS', 'CANDIDATE_LIMITS', 'SOURCE_FACTORS', 'SOURCE_COUNT_POWER', 'sourceShares', 'WORD_MIN', 'WORD_MAX', 'fitsDiet', 'sideFits', 'dinnerDiet', 'dietDays', 'DIET_DAY_WORDS', 'spreadDays', 'clampDiet',
  'composeArgs', 'composeKey', 'composePlate', 'pickComposedSide', 'COMPOSE_LIMITS', 'COMPOSE_SIDES',
  'canServe', 'servable', 'sourceStaple', 'cuisineStaples', 'fallbackStaple', 'stapleCycle', 'nextStaple', 'withStaple', 'stapleLabel', 'fromSource', 'isFresh', 'pickGreen', 'nextGreen', 'GREEN_PER_PLAN',
  'sauceKit', 'sauceFamilies', 'pickSauce', 'favouriteIds', 'favouriteCount', 'favouritesShort', 'dropsFavouriteDay',
  'dinnerKcal', 'withoutSide', 'roundKcal', 'kcalText', 'kcalParts', 'kcalPer', 'KCAL_PER_PERSON', 'KCAL_PER_PIECE', 'KCAL_PER_100G', 'KCAL_STEP', 'KCAL_PIECE_STEP',
  'TIP_MAX', 'MIN_GAIN', 'EGG_MAIN_G', 'PLANT_MAIN_G', 'dinnerProtein', 'whyNot', 'addonTips', 'shownTip', 'nextTip', 'addonFollowsMain',
  'keyIngredients', 'dinnerKeys', 'keyOverlap', 'SHARED_PROTEIN_WEIGHT', 'PROTEIN_PER_WEEK', 'WEEK_DAYS', 'TIERS', 'proteinFits', 'formFits', 'firstByTier', 'tierOf',
]

describe('shared planning logic', () => {
  it.each(SHARED_RULES)('defines %s once, in _shared', (name) => {
    const declares = new RegExp(`^(?:export\\s+)?(?:const|let|function)\\s+${name}\\b`, 'm')
    const where = FILES.filter((f) => declares.test(f.text)).map((f) => f.path)
    expect(where).toHaveLength(1)
    expect(where[0].startsWith(SHARED)).toBe(true)
  })

  it.each(Object.values(DIET_DAY_WORDS).flatMap((w) => [w.day, w.days]))('spells the diet day label %s only in _shared/diet', (word) => {
    const where = FILES.filter((f) => f.text.includes(`'${word}'`)).map((f) => f.path)
    expect(where).toEqual([`${SHARED}diet.ts`])
  })

  it('ranks every side through composeArgs, so the app and Sous send the same limits', () => {
    const calls = FILES.flatMap((f) => [...f.text.matchAll(/rpc\(\s*'compose_plates'\s*,\s*([A-Za-z]+)/g)].map((m) => `${f.path}: ${m[1]}`))
    expect(calls.length).toBeGreaterThan(1)
    for (const call of calls) expect(call).toMatch(/: composeArgs$/)
  })

  it('loads every plan_candidates pool through candidateArgs, so the app and Sous send the same month and limits', () => {
    const calls = FILES.flatMap((f) => [...f.text.matchAll(/rpc\(\s*'plan_candidates'\s*,\s*([A-Za-z]+)/g)].map((m) => `${f.path}: ${m[1]}`))
    expect(calls.length).toBeGreaterThanOrEqual(2)
    for (const call of calls) expect(call).toMatch(/: candidateArgs$/)
  })

  it('stays within what the database accepts', () => {
    expect(EXCLUDE_MAX).toBeLessThanOrEqual(CANDIDATE_LIMITS.exclude)
    expect(AVOID_MAX).toBeLessThanOrEqual(CANDIDATE_LIMITS.avoid)
    for (const n of Object.values(POOL_LIMITS)) expect(n).toBeLessThanOrEqual(CANDIDATE_LIMITS.rows)
  })

  it('keeps the newest excluded dishes and always names the month', () => {
    const ids = Array.from({ length: EXCLUDE_MAX + 5 }, (_, i) => `r${i}`)
    const args = candidateArgs({ month: 3, exclude: ids })
    expect(args.p_exclude).toEqual(ids.slice(5))
    expect(args.p_month).toBe(3)
  })

  it('shares suggestions between sources as plan_candidates weighs them', () => {
    const sources = [{ host: 'a', recipes: 900 }, { host: 'b', recipes: 100 }]
    const normal = sourceShares(sources, () => 'normal')
    expect(normal.get('a')).toBeCloseTo(0.75)
    expect(normal.get('b')).toBeCloseTo(0.25)
    const more = sourceShares(sources, (h) => (h === 'b' ? 'mere' : 'mindre'))
    expect(more.get('b')! / more.get('a')!).toBeCloseTo((2 * 10) / (0.4 * 30))
    const never = sourceShares(sources, (h) => (h === 'a' ? 'aldrig' : 'normal'))
    expect([never.get('a'), never.get('b')]).toEqual([0, 1])
    expect(sourceShares(sources, () => 'aldrig').get('b')).toBe(0)
  })

  it('weighs each own recipe like the average library recipe, scaled by the Egne opskrifter level', () => {
    const sources = [{ host: 'a', recipes: 900 }, { host: 'b', recipes: 100 }, { host: OWN_SOURCE, recipes: 10 }]
    const normal = sourceShares(sources, () => 'normal')
    const average = (30 + 10) / 1000
    expect(normal.get(OWN_SOURCE)! / normal.get('b')!).toBeCloseTo((10 * average) / 10)
    const more = sourceShares(sources, (h) => (h === OWN_SOURCE ? 'mere' : 'normal'))
    expect(more.get(OWN_SOURCE)! / more.get('a')!).toBeCloseTo((2 * 10 * average) / 30)
    expect(sourceShares(sources, (h) => (h === OWN_SOURCE ? 'aldrig' : 'normal')).get(OWN_SOURCE)).toBe(0)
  })

  it('lets a dish with unknown time pass any limit, as plan_candidates does', () => {
    expect(fitsTime(0, 90, 30)).toBe(true)
    expect(fitsTime(20, 15, 30)).toBe(false)
    expect(fitsTime(20, null, 30)).toBe(true)
    expect(fitsTime(200, null, null)).toBe(true)
  })
})
