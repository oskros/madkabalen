import { describe, expect, it } from 'vitest'
import {
  budgetLeftPct, CHAT_IDLE_MS, cleanMaxMinutes, currentConversation, turnOrder, dayRefs, unclearTarget, changesBetween, cleanHost, cleanWords, costMicroUsd, dateLabel, historyDishes, historyText, isIsoDate, offSources, planSummary, ratingsText, replaceDish, toolStatus,
  withoutOffSources, byVariety, toDish,
  type Dinner, type Dish, type Found, type RatingLine,
} from '../supabase/functions/chat/logic'
import { addDays, today } from './dates'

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
const plan = (): Dinner[] => [
  { date: '2026-12-08', main: dish('a', 'skagenfood.dk'), side: null },
  { date: '2026-12-09', main: dish('b', 'skagenfood.dk'), side: dish('s1', 'nemlig.com') },
  { date: '2026-12-11', main: dish('c', 'valdemarsro.dk'), side: null },
]
const found = new Map<string, Found>([
  ['v', { dish: dish('v', 'nemlig.com', true), part: 'main' }],
  ['s2', { dish: dish('s2', 'nemlig.com'), part: 'side' }],
])

describe('dates', () => {
  it('labels dates in Danish', () => {
    expect(dateLabel('2026-12-09')).toBe('ons 9. dec')
    expect(dateLabel('2026-12-13')).toBe('søn 13. dec')
    expect(dateLabel('2027-05-01')).toBe('lør 1. maj')
    expect(dateLabel('2026-10-05')).toBe('man 5. okt')
  })
  it('validates ISO dates and adds days across months', () => {
    expect(isIsoDate('2026-12-09')).toBe(true)
    expect(isIsoDate('2026-02-30')).toBe(false)
    expect(isIsoDate('9. dec')).toBe(false)
    expect(isIsoDate(3)).toBe(false)
    expect(addDays('2026-12-28', 7)).toBe('2027-01-04')
    expect(addDays('2026-03-01', -7)).toBe('2026-02-22')
  })
  it('takes today from Copenhagen, not UTC', () => {
    expect(today(new Date('2026-12-07T23:30:00Z'))).toBe('2026-12-08')
    expect(today(new Date('2026-07-07T21:59:00Z'))).toBe('2026-07-07')
    expect(today(new Date('2026-07-07T22:01:00Z'))).toBe('2026-07-08')
  })
})

describe('cleanMaxMinutes', () => {
  it('caps a time limit at 600 and drops nonsense', () => {
    expect(cleanMaxMinutes(45)).toBe(45)
    expect(cleanMaxMinutes(900)).toBe(600)
    expect(cleanMaxMinutes(3)).toBeNull()
    expect(cleanMaxMinutes('30')).toBeNull()
  })
})

describe('replaceDish', () => {
  it('replaces an open main and clears its side', () => {
    const week = plan()
    expect(replaceDish(week, { date: '2026-12-09', part: 'main', recipe_id: 'v' }, found)).toBeNull()
    expect(week[1].main?.id).toBe('v')
    expect(week[1].side).toBeNull()
  })
  it('refuses a meat side for a vegetarian main', () => {
    const week = plan()
    week[1].main = dish('b', 'skagenfood.dk', true)
    expect(replaceDish(week, { date: '2026-12-09', part: 'side', recipe_id: 's2' }, found)).toContain('vegetarisk')
    expect(week[1].side?.id).toBe('s1')
  })
  it('asks for a vegan side only when the plan needs vegan days', () => {
    const week = plan()
    week[1].main = { ...dish('b', 'skagenfood.dk', true), vegan: true }
    const vegSide = new Map<string, Found>([['s3', { dish: dish('s3', 'nemlig.com', true), part: 'side' }]])
    expect(replaceDish(week, { date: '2026-12-09', part: 'side', recipe_id: 's3' }, vegSide, { vegDays: 0, veganDays: 1, pescDays: 0 })).toContain('vegansk')
    expect(replaceDish(week, { date: '2026-12-09', part: 'side', recipe_id: 's3' }, vegSide, { vegDays: 0, veganDays: 0, pescDays: 0 })).toBeNull()
  })
  it('takes the side rule from the day the plan gives each diet', () => {
    const week = plan()
    week[1].main = { ...dish('b', 'skagenfood.dk'), pescetarian: true }
    const meatSide = new Map<string, Found>([['s3', { dish: dish('s3', 'nemlig.com'), part: 'side' }]])
    expect(replaceDish(week, { date: '2026-12-09', part: 'side', recipe_id: 's3' }, meatSide, { vegDays: 0, veganDays: 0, pescDays: 1 })).toContain('fiskemiddag')
    expect(replaceDish(week, { date: '2026-12-09', part: 'side', recipe_id: 's3' }, meatSide, { vegDays: 0, veganDays: 0, pescDays: 0 })).toBeNull()
  })
  it('replaces a side only', () => {
    const week = plan()
    expect(replaceDish(week, { date: '2026-12-09', part: 'side', recipe_id: 's2' }, found)).toBeNull()
    expect(week[1].main?.id).toBe('b')
    expect(week[1].side?.id).toBe('s2')
  })
  it('replaces any coming day', () => {
    const week = plan()
    expect(replaceDish(week, { date: '2026-12-08', part: 'main', recipe_id: 'v' }, found)).toBeNull()
    expect(week[0]).toMatchObject({ main: { id: 'v' } })
    expect(planSummary(week, plan())).toContain('tir 8. dec (2026-12-08, kan ændres)')
    expect(changesBetween(plan(), week)).toEqual([{ date: '2026-12-08', part: 'main', recipe_id: 'v', from: 'Ret a', from_id: 'a', to: 'Ret v' }])
  })
  it('refuses unknown dates, bad dates, unsearched recipes, wrong part and duplicates', () => {
    const week = plan()
    expect(replaceDish(week, { date: '2026-12-10', part: 'main', recipe_id: 'v' }, found)).toBe('Planen har ingen middag tor 10. dec.')
    expect(replaceDish(week, { day: 2, part: 'main', recipe_id: 'v' }, found)).toMatch(/ÅÅÅÅ-MM-DD/)
    expect(replaceDish(week, { date: '9. dec', part: 'main', recipe_id: 'v' }, found)).toMatch(/ÅÅÅÅ-MM-DD/)
    expect(replaceDish(week, { date: '2026-12-09', part: 'main', recipe_id: 'zzz' }, found)).toMatch(/Ukendt/)
    expect(replaceDish(week, { date: '2026-12-09', part: 'main', recipe_id: 's2' }, found)).toMatch(/tilbehør/)
    expect(replaceDish(week, { date: '2026-12-09', part: 'main', recipe_id: 'v' }, found)).toBeNull()
    expect(replaceDish(week, { date: '2026-12-11', part: 'main', recipe_id: 'v' }, found)).toMatch(/allerede/)
    expect(week[0].main?.id).toBe('a')
  })
  it('refuses a dinner that has been, even when asked for by date', () => {
    const week = plan()
    week[0] = { ...week[0], past: true }
    expect(replaceDish(week, { date: '2026-12-08', part: 'main', recipe_id: 'v' }, found)).toBe('Middagen tir 8. dec har været og kan ikke ændres.')
    expect(week[0]).toMatchObject({ main: { id: 'a' } })
    expect(planSummary(week, week)).toContain('tir 8. dec (2026-12-08, har været)')
  })
})

describe('planSummary', () => {
  it('counts sources and vegetarian mains across the whole plan', () => {
    const week = plan()
    replaceDish(week, { date: '2026-12-11', part: 'main', recipe_id: 'v' }, found)
    const text = planSummary(week, plan())
    expect(text).toContain('Middag 1: tir 8. dec (2026-12-08, kan ændres)')
    expect(text).not.toMatch(/behold/i)
    expect(text).toContain('Middag 3: fre 11. dec (2026-12-11, kan ændres)')
    expect(text).toContain('fre 11. dec (2026-12-11, kan ændres)')
    expect(text).toContain('vælges af appen')
    expect(text).toContain('Optælling af hovedretter i hele planen: kilder: skagenfood.dk 2, nemlig.com 1. Vegetar: 1.')
  })
  it('states diet needs as counts of dinners in the plan, not fixed dates', () => {
    const text = planSummary(plan(), plan(), { vegDays: 2, veganDays: 0, pescDays: 1 })
    expect(text).toContain('Kostkrav for planen (antal middage i planen, ikke bestemte datoer): vegetar (veganske tæller med) mindst 2, har 0; fisk mindst 1, har 0.')
    expect(text).not.toMatch(/skal være/)
  })
})

describe('changesBetween', () => {
  it('reports main changes before side changes and skips untouched days, by date', () => {
    const week = plan()
    replaceDish(week, { date: '2026-12-09', part: 'side', recipe_id: 's2' }, found)
    replaceDish(week, { date: '2026-12-11', part: 'main', recipe_id: 'v' }, found)
    expect(changesBetween(plan(), week)).toEqual([
      { date: '2026-12-09', part: 'side', recipe_id: 's2', from: 'Ret s1', from_id: 's1', to: 'Ret s2' },
      { date: '2026-12-11', part: 'main', recipe_id: 'v', from: 'Ret c', from_id: 'c', to: 'Ret v' },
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
    const changes = [{ date: '2026-12-09', part: 'main' as const, recipe_id: 'b2', from: 'Wraps', from_id: 'w1', to: 'Burger' }]
    const lines = [{ role: 'user' as const, content: 'burger' }, { role: 'assistant' as const, content: 'Done', changes }]
    expect(historyText(lines)).toContain('Claude: Done [Byttet: ons 9. dec hovedret: Wraps (id w1) blev til Burger (id b2)]')
    expect(historyDishes(lines)).toEqual([{ id: 'b2', part: 'main' }, { id: 'w1', part: 'main' }])
  })
  it('tells proposals for a saved plan apart from swaps', () => {
    const changes = [{ date: '2026-12-11', part: 'main' as const, recipe_id: 'k1', from: 'Lasagne', from_id: 'l1', to: 'Kylling', proposed: true }]
    expect(historyText([{ role: 'assistant' as const, content: 'Forslag', changes }]))
      .toBe('Claude: Forslag [Foreslået i den gemte madplan, byttes først når familien trykker Byt: fre 11. dec hovedret: Lasagne (id l1) blev til Kylling (id k1)]')
  })
  it('leaves out the day for changes saved before plans had dates', () => {
    const changes = [{ day: 1, part: 'side' as const, recipe_id: 'r2', from: null, from_id: null, to: 'Ris' }]
    expect(historyText([{ role: 'assistant' as const, content: 'Done', changes }])).toBe('Claude: Done [Byttet: tilbehør: ingen blev til Ris (id r2)]')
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
  it('names the date being swapped', () => {
    expect(toolStatus('replace_dish', { date: '2026-12-08', part: 'main', recipe_id: 'x' })).toBe('Bytter tir 8. dec…')
    expect(toolStatus('replace_dish', { date: '2026-12-08', part: 'side', recipe_id: 'x' })).toBe('Bytter tilbehør tir 8. dec…')
    expect(toolStatus('replace_dish', { day: 3 })).toBe('Bytter en ret…')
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
  it('names the type of a dish that is no main or side and never offers it for the plan', () => {
    const sild = [line({ recipe_id: 'karrysild', recipe_name: 'Karrysild', meal_type: 'smorrebrod', rating: 5 })]
    expect(ratingsText(sild, {}).text).toBe('karrysild | Karrysild | smørrebrød og pålæg | Anna 5★ | alle: 3,0 (1)')
    expect(ratingsText(sild, {}).picked).toEqual([])
  })
  it('ignores nonsense star limits and says when nothing matches', () => {
    expect(ratingsText(rows, { min_stars: 9 }).picked).toHaveLength(3)
    expect(ratingsText([], {}).text).toBe('Ingen i familien har bedømt retter, der passer.')
  })
  it('has its own status line', () => {
    expect(toolStatus('recipe_ratings', {})).toBe('Ser på jeres bedømmelser…')
  })
})

describe('dinner references', () => {
  const day = (date: string): Dinner => ({ date, main: null, side: null })
  const week = [day('2026-12-08'), day('2026-12-09'), day('2026-12-15')]
  const refs = (m: string) => dayRefs(m, week, '2026-12-08').map((r) => [r.text, r.dates])
  it('resolves weekdays, dates and relative days to the plan dates they can mean', () => {
    expect(refs('Byt onsdagens ret')).toEqual([['onsdagens', ['2026-12-09']]])
    expect(refs('tirsdag')).toEqual([['tirsdag', ['2026-12-08', '2026-12-15']]])
    expect(refs('den 15. dec')).toEqual([['15. dec', ['2026-12-15']]])
    expect(refs('15/12 og 2026-12-09')).toEqual([['2026-12-09', ['2026-12-09']], ['15/12', ['2026-12-15']]])
    expect(refs('i morgen')).toEqual([['i morgen', ['2026-12-09']]])
    expect(refs('dag 2')).toEqual([['dag 2', ['2026-12-09']]])
    expect(refs('3. middag og dag 4')).toEqual([['3. middag', ['2026-12-15']], ['dag 4', []]])
    expect(refs('mere fisk kl. 18.30 i dagligdagen')).toEqual([])
  })
  it('only lets a change through when every reference is one dinner and the target is among them', () => {
    expect(unclearTarget(dayRefs('Byt onsdag', week, '2026-12-08'), '2026-12-09')).toBeNull()
    expect(unclearTarget([], '2026-12-15')).toBeNull()
    expect(unclearTarget(dayRefs('dag 2', week, '2026-12-08'), '2026-12-09')).toBeNull()
    expect(unclearTarget(dayRefs('dag 2', week, '2026-12-08'), '2026-12-08')).toMatch(/peger på ons 9. dec/)
    expect(unclearTarget(dayRefs('dag 4', week, '2026-12-08'), '2026-12-09')).toMatch(/^Ikke byttet/)
    expect(unclearTarget(dayRefs('tirsdag', week, '2026-12-08'), '2026-12-08')).toMatch(/flere middage/)
    expect(unclearTarget(dayRefs('fredag', week, '2026-12-08'), '2026-12-09')).toMatch(/passer ikke/)
  })
})

describe('turnOrder', () => {
  const m = (id: string, role: 'user' | 'assistant', created_at: string) => ({ id, role, created_at })

  it('puts a question before the answer stored with it, whatever order the rows came in', () => {
    const at = '2026-12-09T14:50:00.123456+00:00'
    const ids = (rows: ReturnType<typeof m>[]) => turnOrder(rows).map((r) => r.id)
    expect(ids([m('svar', 'assistant', at), m('spørgsmål', 'user', at)])).toEqual(['spørgsmål', 'svar'])
    expect(ids([m('spørgsmål', 'user', at), m('svar', 'assistant', at)])).toEqual(['spørgsmål', 'svar'])
  })
  it('sorts oldest first across offsets and precisions', () => {
    const rows = [m('c', 'user', '2026-12-09T15:00:00+00:00'), m('a', 'assistant', '2026-12-09T14:00:00.5Z'), m('b', 'user', '2026-12-09T16:30:00+01:00')]
    expect(turnOrder(rows).map((r) => r.id)).toEqual(['a', 'c', 'b'])
  })
})

describe('currentConversation', () => {
  const NOW = Date.parse('2026-12-08T20:00:00Z')
  const at = (ms: number) => ({ created_at: new Date(NOW - ms).toISOString() })
  const MIN = 60_000

  it('keeps the run of messages back to the first gap over three hours', () => {
    const msgs = [at(CHAT_IDLE_MS * 3), at(CHAT_IDLE_MS + 30 * MIN), at(20 * MIN), at(10 * MIN)]
    expect(currentConversation(msgs, null, NOW)).toEqual(msgs.slice(2))
  })
  it('keeps a gap of exactly three hours and breaks on one just over', () => {
    const exact = [at(CHAT_IDLE_MS + MIN), at(MIN)]
    expect(currentConversation(exact, null, NOW)).toEqual(exact)
    const over = [at(CHAT_IDLE_MS + MIN + 1), at(MIN)]
    expect(currentConversation(over, null, NOW)).toEqual(over.slice(1))
  })
  it('starts fresh when the newest message is over three hours old', () => {
    expect(currentConversation([at(CHAT_IDLE_MS + 1)], null, NOW)).toEqual([])
    expect(currentConversation([at(CHAT_IDLE_MS)], null, NOW)).toHaveLength(1)
  })
  it('drops everything up to Ny samtale', () => {
    const msgs = [at(30 * MIN), at(20 * MIN), at(5 * MIN)]
    expect(currentConversation(msgs, new Date(NOW - 20 * MIN).toISOString(), NOW)).toEqual(msgs.slice(2))
    expect(currentConversation(msgs, new Date(NOW).toISOString(), NOW)).toEqual([])
  })
  it('has nothing for no messages', () => {
    expect(currentConversation([], null, NOW)).toEqual([])
    expect(currentConversation([], new Date(NOW).toISOString(), NOW)).toEqual([])
  })
})

describe('Sous ranks a soup beside a soup last', () => {
  const dish = (id: string, dishType: string[], heroes: string[] = []): Dish => ({ id, name: id, host: null, minutes: 30, proteins: [], heroes, vegetarian: true, vegan: false, dishType })
  const porre = dish('nem-kartoffel-porre-suppe', ['suppe'])
  const appelsin = dish('kartoffelsuppe-med-appelsin', ['suppe'], ['appelsin'])
  const other = dish('pasta', ['pasta'], ['basilikum'])
  const dinners: Dinner[] = [{ date: '2027-01-03', main: porre, side: null }, { date: '2027-01-04', main: null, side: null }]

  it('puts another dish first on the evening after a soup', () => {
    expect(byVariety([appelsin, other], dinners, [], ['2027-01-04'], undefined, new Set(['suppe'])).map((d) => d.id)).toEqual(['pasta', 'kartoffelsuppe-med-appelsin'])
    expect(byVariety([appelsin, other], dinners, [], ['2027-01-04']).map((d) => d.id)).toEqual(['kartoffelsuppe-med-appelsin', 'pasta'])
  })

  it('reads the dish type from the recipe row', () => {
    expect(toDish({ id: 'x', name: 'x', source_url: null, active_minutes: 10, proteins: [], is_vegetarian: true, is_vegan: false, dish_type: ['suppe'] }).dishType).toEqual(['suppe'])
  })
})
