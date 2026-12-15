import { describe, expect, it, vi } from 'vitest'
vi.mock('./api', () => ({}))
import { buildShelves, seasonNote } from './shelfPicks'
import type { Recipe } from './types'

const recipe = (id: string, patch: Partial<Recipe> = {}): Recipe => ({
  id, name: id, source_url: null, active_minutes: 45, passive_minutes: null, tags: null, dish_type: null, needs_side: false,
  is_vegetarian: false, is_vegan: false, proteins: [], heroes: [], season_hits: [], rating: null, ...patch,
})

describe('buildShelves', () => {
  const quick = (id: string, min = 20) => recipe(id, { active_minutes: min })
  const seasonal = (id: string, hits: string[]) => recipe(id, { season_hits: hits, heroes: hits })

  it('takes quick dinners with a known time of at most 30 minutes', () => {
    const shelves = buildShelves([], [], [quick('a'), quick('b', 0), quick('c', 31), quick('d', 30)])
    expect(shelves.map((s) => s.key)).toEqual(['quick'])
    expect(shelves[0].recipes.map((r) => r.id)).toEqual(['a', 'd'])
  })

  it('leaves out quick dinners that need preparing ahead', () => {
    const shelves = buildShelves([], [], [quick('a'), recipe('soak', { active_minutes: 20, pre_prep_minutes: 720 })])
    expect(shelves[0].recipes.map((r) => r.id)).toEqual(['a'])
  })

  it('counts oven and simmer time towards the 30 minutes', () => {
    const shelves = buildShelves([], [], [quick('a'), recipe('oven', { active_minutes: 15, passive_minutes: 40 })])
    expect(shelves[0].recipes.map((r) => r.id)).toEqual(['a'])
  })

  it('fills the quick shelf from its own candidates, quick ones before season', () => {
    const both = recipe('x', { active_minutes: 20, season_hits: ['torsk'], heroes: ['torsk'] })
    const shelves = buildShelves([quick('season-pool'), both, seasonal('s', ['torsk'])], [], [both, quick('q')])
    expect(Object.fromEntries(shelves.map((s) => [s.key, s.recipes.map((r) => r.id)]))).toEqual({ quick: ['x', 'q'], season: ['s'] })
  })

  it('counts season produce only when it carries the dish, most first', () => {
    const garnish = recipe('g', { season_hits: ['peberrod'], heroes: ['laks'] })
    const shelves = buildShelves([garnish, seasonal('one', ['torsk']), seasonal('two', ['grønkål', 'pastinak'])], [], [])
    expect(shelves[0].key).toBe('season')
    expect(shelves[0].recipes.map((r) => r.id)).toEqual(['two', 'one'])
  })

  it('leaves dishes built on produce that cannot be bought now off the season shelf only', () => {
    const asparagus = recipe('asp', { active_minutes: 20, season_hits: ['torsk'], heroes: ['torsk', 'asparges'], off_season: 4 })
    const celery = { ...seasonal('celery', ['torsk']), heroes: ['torsk', 'bladselleri'], off_season: null }
    const shelves = buildShelves([asparagus, celery, seasonal('may', ['asparges']), { ...seasonal('zero', ['grønkål']), off_season: 0 }], [], [asparagus])
    expect(Object.fromEntries(shelves.map((s) => [s.key, s.recipes.map((r) => r.id)]))).toEqual({ quick: ['asp'], season: ['celery', 'may', 'zero'] })
  })

  it('shows a recipe on one shelf only, favourites first', () => {
    const both = recipe('x', { active_minutes: 20, season_hits: ['torsk'], heroes: ['torsk'] })
    const favs = [both, recipe('f2'), recipe('f3')]
    const shelves = buildShelves([both, seasonal('s', ['torsk'])], favs, [both, quick('q')])
    expect(Object.fromEntries(shelves.map((s) => [s.key, s.recipes.map((r) => r.id)]))).toEqual({ quick: ['q'], season: ['s'], favourites: ['x', 'f2', 'f3'] })
  })

  it('shows a single favourite and hides empty shelves', () => {
    expect(buildShelves([], [recipe('a')], []).map((s) => [s.key, s.recipes.map((r) => r.id)])).toEqual([['favourites', ['a']]])
    expect(buildShelves([], [], [])).toEqual([])
  })
})

describe('seasonNote', () => {
  it('names the most common season produce', () => {
    const rs = [recipe('a', { season_hits: ['torsk', 'grønkål'], heroes: ['torsk', 'grønkål'] }), recipe('b', { season_hits: ['torsk'], heroes: ['torsk'] })]
    expect(seasonNote(rs)).toBe('Torsk, grønkål')
    expect(seasonNote([])).toBeUndefined()
  })

  it('names varieties by their produce, once per dish, and leaves out umbrella names', () => {
    const parent: Record<string, string> = { rødbede: 'beder', bolsjebede: 'beder', 'grønt æble': 'æble', grønkål: 'grønkål', torsk: 'torsk' }
    const under = (n: string) => parent[n] ?? null
    const rs = [
      recipe('a', { season_hits: ['rødbede', 'bolsjebede', 'rodfrugt'], heroes: ['rødbede', 'bolsjebede', 'rodfrugt'] }),
      recipe('b', { season_hits: ['rødbede', 'grønt æble'], heroes: ['rødbede', 'grønt æble'] }),
      recipe('c', { season_hits: ['grønkål', 'torsk'], heroes: ['grønkål', 'torsk'] }),
    ]
    expect(seasonNote(rs, under)).toBe('Beder, grønkål, torsk')
    expect(buildShelves(rs, [], [], under).find((s) => s.key === 'season')?.note).toBe('Beder, grønkål, torsk')
  })
})
