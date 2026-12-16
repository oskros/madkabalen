import type { RecipeDetail, ReviewRecipe, TaggingRun, TagOutcome } from './api'
import type { Recipe } from './types'

/** Kroner per US dollar, approximate. */
export const DKK_PER_USD = 6.5
const KR_MIN = 0.01

const kr = (usd: number) => usd * DKK_PER_USD
const krText = (value: number) => value.toLocaleString('da-DK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export function priceText(usd: number): string {
  return kr(usd) < KR_MIN / 2 ? `under ${krText(KR_MIN)} kr` : `ca. ${krText(kr(usd))} kr`
}

export function tagPriceText(recipes: number, usd: number): string {
  return `${recipes} ${recipes === 1 ? 'opskrift' : 'opskrifter'}, ${priceText(usd)}`
}

export function outcomeText(outcomes: TagOutcome[]): string {
  const failed = outcomes.filter((o) => o.error)
  const tagged = outcomes.length - failed.length
  const head = `${tagged} af ${outcomes.length} tagget.`
  return failed.length ? `${head} ${failed.map((o) => `${o.name}: ${o.error}`).join(' ')}` : head
}

export function runText(run: TaggingRun): string {
  const day = new Date(run.run_at).toLocaleDateString('da-DK', { day: 'numeric', month: 'numeric' })
  return `Sidste kørsel ${day}: ${run.tagged} af ${run.recipes} tagget, ${priceText(Number(run.usd))}. I alt ${priceText(Number(run.total_usd))}.`
}

export function reviewAsRecipe(r: ReviewRecipe): Recipe {
  return {
    id: r.id, name: r.name, source_url: null, active_minutes: (r.prep_minutes ?? 0) + (r.cook_minutes ?? 0), passive_minutes: r.passive_minutes,
    tags: [], dish_type: [], needs_side: false, is_vegetarian: false, is_vegan: false, heroes: [], season_hits: [],
    rating: null, meal_type: r.meal_type ?? undefined, pre_prep_minutes: r.pre_prep_minutes,
    main_protein: r.main_protein as Recipe['main_protein'], proteins: (r.ingredients ?? []).flatMap((l) => ('ingredient' in l && typeof l.ingredient === 'string' ? [l.ingredient] : [])),
  }
}

export function reviewAsDetail(r: ReviewRecipe): RecipeDetail {
  return {
    id: r.id, name: r.name, servings: r.servings, prep_minutes: r.prep_minutes, cook_minutes: r.cook_minutes, passive_minutes: r.passive_minutes,
    ingredients: r.ingredients, instructions: r.instructions, step_groups: r.step_groups, source_url: null, image_url: null,
    pre_prep_minutes: r.pre_prep_minutes, pre_prep_note: r.pre_prep_note,
  }
}
