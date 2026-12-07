import { describe, expect, it } from 'vitest'
import { activeFilters, allergyNotice, hasDiet, initialFilters, keepByDiet, readByDiet, resetFilters, sameResults, setMealType, toQuery, toggleIngredient, withoutFilter, type Filters } from './exploreFilters'

const name = (v: string) => v.toUpperCase()
const full: Filters = { mealType: 'main', ingredients: ['løg', 'ris'], diet: 'vegetar', dish: 'risotto', source: 'valdemarsro.dk', maxMinutes: 30, sort: 'time' }

describe('activeFilters', () => {
  it('counts nothing for the defaults', () => {
    expect(activeFilters(initialFilters(''), '', name)).toEqual([])
    expect(activeFilters(initialFilters('main'), 'main', name)).toEqual([])
  })

  it('counts a category other than the default, and every other filter', () => {
    expect(activeFilters(full, '', name).map((a) => a.label)).toEqual(['Aftensmad', 'LØG', 'RIS', 'Vegetar', 'Risotto', 'valdemarsro.dk', 'Højst 30 min'])
  })

  it('labels a cleared category in a picker that defaults to dinner', () => {
    expect(activeFilters({ ...initialFilters('main'), mealType: '' }, 'main', name)).toEqual([{ key: 'type', label: 'Alle' }])
  })

  it('ignores sort', () => {
    expect(activeFilters({ ...initialFilters(''), sort: 'name' }, '', name)).toEqual([])
  })
})

describe('withoutFilter', () => {
  it('removes exactly one filter', () => {
    expect(withoutFilter(full, 'i-løg', '').ingredients).toEqual(['ris'])
    expect(withoutFilter(full, 'type', 'main').mealType).toBe('main')
    expect(withoutFilter(full, 'type', '').mealType).toBe('')
    expect(withoutFilter(full, 'dish', '').dish).toBeUndefined()
    expect(withoutFilter(full, 'time', '').maxMinutes).toBeNull()
    expect(withoutFilter(full, 'source', '').source).toBe('')
    expect(withoutFilter(full, 'diet', '').diet).toBe('')
  })
})

describe('resetFilters', () => {
  it('clears filters but keeps the sort', () => {
    expect(resetFilters(full, '')).toEqual({ ...initialFilters(''), sort: 'time' })
  })
})

describe('setMealType', () => {
  it('drops the dish outside dinner', () => {
    expect(setMealType(full, 'dessert').dish).toBeUndefined()
    expect(setMealType(full, '').dish).toBe('risotto')
  })
})

describe('toggleIngredient', () => {
  it('adds, removes and respects the max', () => {
    expect(toggleIngredient(full, 'ost', 6).ingredients).toEqual(['løg', 'ris', 'ost'])
    expect(toggleIngredient(full, 'løg', 6).ingredients).toEqual(['ris'])
    expect(toggleIngredient(full, 'ost', 2)).toBe(full)
  })
})

describe('toQuery', () => {
  it('maps diet and ignores one-letter search', () => {
    const q = toQuery(full, 'k')
    expect(q.query).toBe('')
    expect(q.vegetarian).toBe(true)
    expect(q.vegan).toBe(false)
    expect(toQuery(full, 'karry').query).toBe('karry')
  })

  it('treats equal filters as the same results', () => {
    expect(sameResults(full, { ...full, ingredients: [...full.ingredients] })).toBe(true)
    expect(sameResults(full, { ...full, ingredients: ['løg'] })).toBe(false)
  })

  it('asks for the household filter only when told to', () => {
    expect(toQuery(full, '').household).toBe(false)
    expect(toQuery(full, '', true).household).toBe(true)
  })
})

describe('household diet', () => {
  const none = { avoid_groups: [], avoid: [], allergies: [] }

  it('has a diet when any group, exclusion or allergy is set', () => {
    expect(hasDiet(none)).toBe(false)
    expect(hasDiet({ ...none, avoid_groups: ['pork'] })).toBe(true)
    expect(hasDiet({ ...none, avoid: ['koriander'] })).toBe(true)
    expect(hasDiet({ ...none, allergies: ['nuts'] })).toBe(true)
  })

  it('warns about allergies only when the filter is off', () => {
    const allergic = { ...none, allergies: ['nuts' as const] }
    expect(allergyNotice(allergic, true)).toBeNull()
    expect(allergyNotice(allergic, false)).toBe('Viser alle opskrifter, også med jeres allergier.')
    expect(allergyNotice({ ...none, avoid: ['koriander'] }, false)).toBeNull()
  })

  it('starts on and remembers being switched off until switched on again', () => {
    const map = new Map<string, string>()
    const storage = { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k) }
    expect(readByDiet(storage)).toBe(true)
    keepByDiet(storage, false)
    expect(readByDiet(storage)).toBe(false)
    keepByDiet(storage, true)
    expect(readByDiet(storage)).toBe(true)
    expect(map.size).toBe(0)
  })
})
