import { describe, expect, it } from 'vitest'
import { dropsFavouriteDay, favouriteCount, favouriteIds, favouritesShort, type FavouriteHeart } from '../supabase/functions/_shared/favourites'
import { emptyDinners, fillPlan, reshufflePart, settingsRepairs } from './planner'
import type { Dinner, PlanSettings, Pools, Recipe } from './types'
import { composedPools } from './testFixtures'

const heart = (recipe_id: string, created_at = '2026-12-01', meal_type: string | null = 'main'): FavouriteHeart => ({ recipe_id, created_at, meal_type })

describe('favouriteIds', () => {
  it('lists the hearted dishes, newest first', () => {
    expect(favouriteIds([heart('old', '2026-11-01'), heart('new', '2026-12-05'), heart('mid', '2026-11-20')])).toEqual(['new', 'mid', 'old'])
  })

  it('keeps to dinners unless asked for every meal type', () => {
    const hearts = [heart('salad', '2026-12-02', 'side'), heart('stew')]
    expect(favouriteIds(hearts)).toEqual(['stew'])
    expect(favouriteIds(hearts, null)).toEqual(['salad', 'stew'])
  })

  it('counts the dinners whose main is a favourite and how many Favoritdage are missing', () => {
    const fav = new Set(['a'])
    const dinners = [{ main: { id: 'a' } }, { main: { id: 'b' } }, { main: null }]
    expect(favouriteCount(dinners, fav)).toBe(1)
    expect(favouritesShort(dinners, fav, 3)).toBe(2)
    expect(favouritesShort(dinners, fav, 0)).toBe(0)
  })

  it('says when a swap leaves the plan short of its Favoritdage', () => {
    const fav = new Set(['a', 'c'])
    const dinners = [{ main: { id: 'a' } }, { main: { id: 'b' } }]
    expect(dropsFavouriteDay(dinners, { id: 'a' }, { id: 'x' }, fav, 1)).toBe(true)
    expect(dropsFavouriteDay(dinners, { id: 'a' }, { id: 'c' }, fav, 1)).toBe(false)
    expect(dropsFavouriteDay(dinners, { id: 'b' }, { id: 'x' }, fav, 1)).toBe(false)
    expect(dropsFavouriteDay(dinners, { id: 'a' }, { id: 'x' }, fav, 0)).toBe(false)
  })
})

let n = 0
function r(p: Partial<Recipe>): Recipe {
  n++
  return {
    id: p.id ?? `r${n}`, name: p.name ?? `Ret ${n}`, source_url: null, active_minutes: 30, passive_minutes: null,
    tags: [], dish_type: [], needs_side: false, is_vegetarian: false, is_vegan: false, proteins: [], heroes: [`hero${n}`],
    season_hits: [], rating: null, ...p,
  }
}

const settings = (over: Partial<PlanSettings> = {}): PlanSettings =>
  ({ days: 5, limits: {}, vegDays: 0, veganDays: 0, pescDays: 0, favDays: 0, avoid: [], include: [], ...over })

const pools = (mains: Recipe[], favourites: Recipe[], ids = favourites.map((f) => f.id)): Pools =>
  (composedPools({ mains, veg: [], sides: [], favourites, favouriteIds: ids }))

const mainIds = (dinners: Dinner[]) => dinners.map((d) => d.main?.id)
const favs = (dinners: Dinner[], p: Pools) => favouriteCount(dinners, new Set(p.favouriteIds))

describe('Favoritdage', () => {
  const others = () => Array.from({ length: 10 }, () => r({}))

  it('picks as many favourites as asked and no more', () => {
    const p = pools(others(), [r({ id: 'f1' }), r({ id: 'f2' }), r({ id: 'f3' }), r({ id: 'f4' })])
    const out = fillPlan(emptyDinners(5), p, settings({ favDays: 2 }))
    expect(favs(out, p)).toBe(2)
    expect(out.every((d) => d.main)).toBe(true)
    expect(favs(fillPlan(emptyDinners(5), p, settings()), p)).toBe(0)
  })

  it('spreads the favourites through the week', () => {
    const p = pools(others(), [r({ id: 'f1' }), r({ id: 'f2' })])
    const out = fillPlan(emptyDinners(5), p, settings({ favDays: 2 }))
    expect(out.filter((d) => p.favouriteIds!.includes(d.main!.id)).map((d) => d.day)).toEqual([2, 4])
  })

  it('prefers favourites not eaten recently, and takes a recent one only when no other fits', () => {
    const p = pools(others(), [r({ id: 'recent' }), r({ id: 'fresh' })])
    const once = fillPlan(emptyDinners(5), p, settings({ favDays: 1 }), new Set(['recent']))
    expect(mainIds(once)).toContain('fresh')
    expect(mainIds(once)).not.toContain('recent')
    const twice = fillPlan(emptyDinners(5), p, settings({ favDays: 2 }), new Set(['recent']))
    expect(mainIds(twice)).toEqual(expect.arrayContaining(['fresh', 'recent']))
  })

  it('uses the favourites that fit and fills the rest normally', () => {
    const p = pools(others(), [r({ id: 'f1' })])
    const out = fillPlan(emptyDinners(5), p, settings({ favDays: 3 }))
    expect(favs(out, p)).toBe(1)
    expect(out.every((d) => d.main)).toBe(true)
  })

  it('keeps the week rules: diet days, time limits and no repeats', () => {
    const meatFav = r({ id: 'meat', active_minutes: 20 })
    const slowFav = r({ id: 'slow', active_minutes: 90, is_vegetarian: true })
    const vegFav = r({ id: 'veg', active_minutes: 20, is_vegetarian: true })
    const p = { ...pools(others(), [meatFav, slowFav, vegFav]), veg: Array.from({ length: 5 }, () => r({ is_vegetarian: true })) }
    const dinners = emptyDinners(3)
    const limits = Object.fromEntries(dinners.map((d) => [d.date, 30]))
    const out = fillPlan(dinners, p, settings({ days: 3, favDays: 3, vegDays: 3, limits }))
    expect(mainIds(out)).toContain('veg')
    expect(mainIds(out)).not.toContain('meat')
    expect(mainIds(out)).not.toContain('slow')
    expect(new Set(mainIds(out)).size).toBe(3)
  })

  it('counts a kept favourite toward the days', () => {
    const p = pools(others(), [r({ id: 'f1' }), r({ id: 'f2' })])
    const dinners = emptyDinners(5).map((d, i) => (i === 0 ? { ...d, main: p.favourites![0], kept: true } : d))
    expect(favs(fillPlan(dinners, p, settings({ favDays: 1 })), p)).toBe(1)
  })

  it('gives Byt on a favoritdag another favourite while one fits', () => {
    const p = pools(others(), [r({ id: 'f1' }), r({ id: 'f2' })])
    const plan = fillPlan(emptyDinners(5), p, settings({ favDays: 1 }))
    const day = plan.find((d) => p.favouriteIds!.includes(d.main!.id))!.day
    const swapped = reshufflePart(plan, day, 'main', p, settings({ favDays: 1 }), new Set())
    const now = swapped.find((d) => d.day === day)!.main!.id
    expect(p.favouriteIds).toContain(now)
    expect(now).not.toBe(plan.find((d) => d.day === day)!.main!.id)
  })

  it('opens evenings for favourites when Favoritdage goes up', () => {
    const p = pools(others(), [r({ id: 'f1' }), r({ id: 'f2' })])
    const plan = fillPlan(emptyDinners(5), p, settings())
    const repairs = settingsRepairs(plan, settings(), settings({ favDays: 2 }), new Set(), new Set(p.favouriteIds))
    expect(repairs.mains.size).toBe(2)
  })
})
