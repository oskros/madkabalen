import { describe, expect, it } from 'vitest'
import {
  budgetLeftPct, changesBetween, cleanHost, cleanWords, costMicroUsd, historyDishes, historyText, offSources, ratingsText, replaceDish, toolStatus, weekSummary, withoutOffSources,
  type Day, type Dish, type Found, type RatingLine,
} from '../supabase/functions/chat/logic'

describe('costMicroUsd', () => {
  it('prices Haiku 5.5 tokens in micro-USD', () => {
    expect(costMicroUsd({ input: 10_000, output: 1_000, cacheRead: 0, cacheWrite: 0 })).toBe(1_500)
    expect(costMicroUsd({ input: 0, output: 0, cacheRead: 10_000, cacheWrite: 0 })).toBe(100)
    expect(costMicroUsd({ input: 0, output: 0, cacheRead: 0, cacheWrite: 10_000 })).toBe(1_250)
  })
  it('uses the long-prompt price above 100K prompt tokens', () => {
    expect(costMicroUsd({ input: 200_000, output: 1_000, cacheRead: 0, cacheWrite: 0 })).toBe(102_500)
  })
})

const dish = (id: string, host: string, veg = false): Dish => ({ id, name: `Ret ${id}`, host, minutes: 30, proteins: [], vegetarian: veg, vegan: false })
const plan = (): Day[] => [
  { day: 1, locked: true, main: dish('a', 'skagenfood.dk'), side: null },
  { day: 2, locked: false, main: dish('b', 'skagenfood.dk'), side: dish('s1', 'nemlig.com') },
  { day: 3, locked: false, main: dish('c', 'valdemarsro.dk'), side: null },
]
const found = new Map<string, Found>([
  ['v', { dish: dish('v', 'nemlig.com', true), part: 'main' }],
  ['s2', { dish: dish('s2', 'nemlig.com'), part: 'side' }],
])

describe('replaceDish', () => {
  it('replaces an open main and clears its side', () => {
    const week = plan()
    expect(replaceDish(week, { day: 2, part: 'main', recipe_id: 'v' }, found)).toBeNull()
    expect(week[1].main?.id).toBe('v')
    expect(week[1].side).toBeNull()
  })
  it('replaces a side only', () => {
    const week = plan()
    expect(replaceDish(week, { day: 2, part: 'side', recipe_id: 's2' }, found)).toBeNull()
    expect(week[1].main?.id).toBe('b')
    expect(week[1].side?.id).toBe('s2')
  })
  it('replaces a kept day when asked and drops its Behold', () => {
    const week = plan()
    expect(replaceDish(week, { day: 1, part: 'main', recipe_id: 'v' }, found)).toBeNull()
    expect(week[0]).toMatchObject({ locked: false, main: { id: 'v' } })
    expect(weekSummary(week, plan())).toContain('Dag 1 (kan ændres, Behold fjernet)')
    expect(changesBetween(plan(), week)).toEqual([{ day: 1, part: 'main', recipe_id: 'v', from: 'Ret a', from_id: 'a', to: 'Ret v' }])
  })
  it('refuses unknown days, unsearched recipes, wrong part and duplicates', () => {
    const week = plan()
    expect(replaceDish(week, { day: 9, part: 'main', recipe_id: 'v' }, found)).toMatch(/findes ikke/)
    expect(replaceDish(week, { day: 2, part: 'main', recipe_id: 'zzz' }, found)).toMatch(/Ukendt/)
    expect(replaceDish(week, { day: 2, part: 'main', recipe_id: 's2' }, found)).toMatch(/tilbehør/)
    expect(replaceDish(week, { day: 2, part: 'main', recipe_id: 'v' }, found)).toBeNull()
    expect(replaceDish(week, { day: 3, part: 'main', recipe_id: 'v' }, found)).toMatch(/allerede/)
    expect(week[0].main?.id).toBe('a')
  })
})

describe('weekSummary', () => {
  it('counts sources and vegetarian mains across the whole week', () => {
    const week = plan()
    replaceDish(week, { day: 3, part: 'main', recipe_id: 'v' }, found)
    const text = weekSummary(week, plan())
    expect(text).toContain('Dag 1 (beholdt)')
    expect(text).toContain('Dag 3 (kan ændres)')
    expect(text).toContain('vælges af appen')
    expect(text).toContain('kilder: skagenfood.dk 2, nemlig.com 1. Vegetar: 1.')
  })
  it('states diet needs as week counts, not fixed days', () => {
    const text = weekSummary(plan(), plan(), { vegDays: 2, veganDays: 0, pescDays: 1 })
    expect(text).toContain('Kostkrav for ugen (antal dage, ikke bestemte dage): vegetar (veganske tæller med) mindst 2, har 0; pescetar mindst 1, har 0.')
    expect(text).not.toMatch(/skal være/)
  })
})

describe('changesBetween', () => {
  it('reports main changes before side changes and skips untouched days', () => {
    const week = plan()
    replaceDish(week, { day: 2, part: 'side', recipe_id: 's2' }, found)
    replaceDish(week, { day: 3, part: 'main', recipe_id: 'v' }, found)
    expect(changesBetween(plan(), week)).toEqual([
      { day: 2, part: 'side', recipe_id: 's2', from: 'Ret s1', from_id: 's1', to: 'Ret s2' },
      { day: 3, part: 'main', recipe_id: 'v', from: 'Ret c', from_id: 'c', to: 'Ret v' },
    ])
  })
})

describe('cleanHost and cleanWords', () => {
  it('normalises hosts', () => {
    expect(cleanHost('https://www.Skagenfood.dk/opskrift')).toBe('skagenfood.dk')
    expect(cleanHost('skagenfood')).toBeNull()
    expect(cleanHost(3)).toBeNull()
  })
  it('keeps short, unique, lower-case words', () => {
    expect(cleanWords([' Svampe ', 'svampe', 'x', 4, 'fisk'], 5)).toEqual(['svampe', 'fisk'])
    expect(cleanWords('nope', 5)).toEqual([])
  })
})

describe('historyText', () => {
  it('keeps the last messages, trimmed', () => {
    const lines = Array.from({ length: 12 }, (_, i) => ({ role: i % 2 ? ('assistant' as const) : ('user' as const), content: `besked ${i}` }))
    const text = historyText(lines, 10)
    expect(text.split('\n')).toHaveLength(10)
    expect(text.startsWith('Bruger: besked 2')).toBe(true)
  })
  it('names swapped dishes with ids so an earlier dish can be put back', () => {
    const changes = [{ day: 1, part: 'main' as const, recipe_id: 'b2', from: 'Wraps', from_id: 'w1', to: 'Burger' }]
    const lines = [{ role: 'user' as const, content: 'burger' }, { role: 'assistant' as const, content: 'Done', changes }]
    expect(historyText(lines)).toContain('Claude: Done [Byttet: dag 1 hovedret: Wraps (id w1) blev til Burger (id b2)]')
    expect(historyDishes(lines)).toEqual([{ id: 'b2', part: 'main' }, { id: 'w1', part: 'main' }])
  })
})

describe('budgetLeftPct', () => {
  it('clamps to 0-100', () => {
    expect(budgetLeftPct(0, 50_000)).toBe(100)
    expect(budgetLeftPct(19_000, 50_000)).toBe(62)
    expect(budgetLeftPct(60_000, 50_000)).toBe(0)
    expect(budgetLeftPct(10, 0)).toBe(0)
  })
})

describe('toolStatus', () => {
  it('names the first three search words', () => {
    expect(toolStatus('search_recipes', { part: 'main', words: ['laks', 'Torsk', 'rejer', 'sild'] })).toBe('Søger efter laks, torsk og rejer…')
    expect(toolStatus('search_recipes', { part: 'main', words: ['fisk'] })).toBe('Søger efter fisk…')
  })
  it('falls back to diet, part and a plain search', () => {
    expect(toolStatus('search_recipes', { part: 'main', vegetarian: true })).toBe('Søger vegetarretter…')
    expect(toolStatus('search_recipes', { part: 'main', vegan: true, vegetarian: true })).toBe('Søger veganske retter…')
    expect(toolStatus('search_recipes', { part: 'main', pescetarian: true, words: [] })).toBe('Søger fiskeretter…')
    expect(toolStatus('search_recipes', { part: 'side' })).toBe('Søger tilbehør…')
    expect(toolStatus('search_recipes', null)).toBe('Søger opskrifter…')
  })
  it('names the day being swapped', () => {
    expect(toolStatus('replace_dish', { day: 3, part: 'main', recipe_id: 'x' })).toBe('Bytter dag 3…')
    expect(toolStatus('replace_dish', { day: 2, part: 'side', recipe_id: 'x' })).toBe('Bytter tilbehør på dag 2…')
    expect(toolStatus('replace_dish', { day: 'tre' })).toBe('Bytter en ret…')
    expect(toolStatus('mystery', {})).toBe('Tænker…')
  })
})

describe('offSources', () => {
  it('lists only the sources the family turned off', () => {
    expect(offSources({ 'mummum.dk': 'aldrig', 'nemlig.com': 'mere', 'femina.dk': 'mindre' })).toEqual(['mummum.dk'])
    expect(offSources({ 'WWW.Mummum.dk': 'aldrig' })).toEqual(['mummum.dk'])
  })

  it('tolerates a missing or malformed setting', () => {
    expect(offSources(null)).toEqual([])
    expect(offSources(undefined)).toEqual([])
    expect(offSources(['mummum.dk'])).toEqual([])
    expect(offSources({ 'ikke en kilde': 'aldrig' })).toEqual([])
  })
})

describe('withoutOffSources', () => {
  it('drops dishes from sources the family turned off', () => {
    const dishes = [{ id: 'a', host: 'mummum.dk' }, { id: 'b', host: 'nemlig.com' }, { id: 'c', host: null }]
    expect(withoutOffSources(dishes, ['mummum.dk']).map((d) => d.id)).toEqual(['b', 'c'])
    expect(withoutOffSources(dishes, undefined)).toEqual(dishes)
  })
})

describe('ratingsText', () => {
  const line = (p: Partial<RatingLine>): RatingLine => ({
    recipe_id: 'r', recipe_name: 'Ret', meal_type: 'main', name: 'Anna', rating: 3, comment: null, avg_rating: '3.0', rating_count: 1, ...p,
  })
  const rows = [
    line({ recipe_id: 'lasagne', recipe_name: 'Lasagne', name: 'Anna', rating: 5, comment: 'Børnene   elskede den', avg_rating: '4.33', rating_count: 6 }),
    line({ recipe_id: 'lasagne', recipe_name: 'Lasagne', name: 'Bo', rating: 4, avg_rating: '4.33', rating_count: 6 }),
    line({ recipe_id: 'ris', recipe_name: 'Ris', meal_type: 'side', name: 'Bo', rating: 4 }),
    line({ recipe_id: 'kage', recipe_name: 'Kage', meal_type: 'dessert', name: 'Anna', rating: 4 }),
    line({ recipe_id: 'lever', recipe_name: 'Lever', name: 'Bo', rating: 1, comment: 'Aldrig igen' }),
  ]
  it('groups each dish with every member, the comment and the public average', () => {
    const { text } = ratingsText(rows, {})
    expect(text.split('\n')[0]).toBe('lasagne | Lasagne | hovedret | Anna 5★ "Børnene elskede den", Bo 4★ | alle: 4,3 (6)')
    expect(text.split('\n')).toHaveLength(4)
  })
  it('keeps only favourites or only dislikes when asked', () => {
    expect(ratingsText(rows, { min_stars: 4 }).picked.map((p) => p.id)).toEqual(['lasagne', 'ris'])
    expect(ratingsText(rows, { max_stars: 2 }).text).toBe('lever | Lever | hovedret | Bo 1★ "Aldrig igen" | alle: 3,0 (1)')
  })
  it('offers only mains and sides for replace_dish', () => {
    expect(ratingsText(rows, {}).picked).toEqual([{ id: 'lasagne', part: 'main' }, { id: 'ris', part: 'side' }, { id: 'lever', part: 'main' }])
  })
  it('ignores nonsense star limits and says when nothing matches', () => {
    expect(ratingsText(rows, { min_stars: 9 }).picked).toHaveLength(3)
    expect(ratingsText([], {}).text).toBe('Ingen i familien har bedømt retter, der passer.')
  })
  it('has its own status line', () => {
    expect(toolStatus('recipe_ratings', {})).toBe('Ser på jeres bedømmelser…')
  })
})
