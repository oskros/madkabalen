import { describe, expect, it } from 'vitest'
import { activeFilters, allergyNotice, hasDiet, initialFilters, keepByDiet, MEAL_LABEL, pinFirst, PROTEIN_LABEL, readByDiet, resetFilters, retryPrefixes, retryWords, setMealType, shelfFilter, shelfFilters, toQuery, toggleIngredient, toggleKid, toggleKidMaybe, withoutFilter, type Filters } from './exploreFilters'
import { MEAL_TYPES } from '../supabase/functions/chat/apptools'
import { CATEGORY_LABEL, categoryOf } from './category'
import { dish } from './testFixtures'

const full: Filters = { mealType: 'main', ingredients: ['løg', 'ris'], diet: 'vegetar', dish: 'risotto', source: 'valdemarsro.dk', maxMinutes: 30, sort: 'time' }

describe('activeFilters', () => {
  it('counts nothing for the defaults', () => {
    expect(activeFilters(initialFilters(''), '')).toEqual([])
    expect(activeFilters(initialFilters('main'), 'main')).toEqual([])
  })

  it('counts a category other than the default, and every other filter', () => {
    expect(activeFilters(full, '').map((a) => a.label)).toEqual(['Aftensmad', 'Løg', 'Ris', 'Vegetar', 'Risotto', 'valdemarsro.dk', 'Højst 30 min'])
  })

  it('labels a cleared category in a picker that defaults to dinner', () => {
    expect(activeFilters({ ...initialFilters('main'), mealType: '' }, 'main')).toEqual([{ key: 'type', label: 'Alle' }])
  })

  it('ignores sort', () => {
    expect(activeFilters({ ...initialFilters(''), sort: 'name' }, '')).toEqual([])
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

  it('asks for the household filter only when told to', () => {
    expect(toQuery(full, '').household).toBe(false)
    expect(toQuery(full, '', true).household).toBe(true)
  })
})

describe('MEAL_LABEL', () => {
  it('offers the same meal types as the chat and browse_recipes accept', () => {
    expect(Object.keys(MEAL_LABEL).sort()).toEqual([...MEAL_TYPES].sort())
  })
})

describe('pescetarian and protein filters', () => {
  const fishy: Filters = { ...initialFilters(''), diet: 'pescetar', protein: 'fish' }

  it('show as chips that remove them', () => {
    expect(activeFilters(fishy, '')).toEqual([{ key: 'diet', label: 'Pescetar' }, { key: 'protein', label: 'Fisk' }])
    expect(withoutFilter(fishy, 'protein', '').protein).toBeUndefined()
    expect(withoutFilter(fishy, 'diet', '').diet).toBe('')
  })

  it('are sent only when set', () => {
    expect(toQuery(fishy, '')).toMatchObject({ pescetarian: true, protein: 'fish', vegetarian: false, vegan: false })
    expect(toQuery(initialFilters(''), '')).not.toHaveProperty('pescetarian')
    expect(toQuery(initialFilters(''), '')).not.toHaveProperty('protein')
  })

  it('are cleared by a reset', () => {
    expect(resetFilters(fishy, '')).toEqual(initialFilters(''))
  })
})

describe('kid filter', () => {
  const none = initialFilters('')

  it('turns on as Børnevenlig, widens to maybe, and turns off from either level', () => {
    const yes = toggleKid(none)
    expect(yes.kid).toBe('yes')
    expect(toggleKidMaybe(yes).kid).toBe('maybe')
    expect(toggleKidMaybe(toggleKidMaybe(yes)).kid).toBe('yes')
    expect(toggleKid(yes).kid).toBeUndefined()
    expect(toggleKid(toggleKidMaybe(yes)).kid).toBeUndefined()
  })

  it('leaves maybe alone while the filter is off', () => {
    expect(toggleKidMaybe(none)).toBe(none)
  })

  it('shows one chip naming the level, which removes the filter', () => {
    expect(activeFilters(toggleKid(none), '')).toEqual([{ key: 'kid', label: 'Børnevenlig' }])
    expect(activeFilters({ ...none, kid: 'maybe' }, '')).toEqual([{ key: 'kid', label: 'Børnevenlig + måske' }])
    expect(withoutFilter({ ...none, kid: 'maybe' }, 'kid', '').kid).toBeUndefined()
  })

  it('is sent only when set and kept across a category change', () => {
    expect(toQuery(none, '')).not.toHaveProperty('kid')
    expect(toQuery({ ...none, kid: 'maybe' }, '')).toMatchObject({ kid: 'maybe' })
    expect(setMealType({ ...none, kid: 'yes' }, 'dessert').kid).toBe('yes')
  })

  it('is cleared by a reset and by a shelf\'s Se alle', () => {
    expect(resetFilters({ ...none, kid: 'maybe' }, '')).toEqual(none)
    expect(shelfFilters({ ...none, kid: 'yes' }, 'quick', '').kid).toBeUndefined()
  })
})

describe('PROTEIN_LABEL', () => {
  it('offers exactly the main proteins browse_recipes accepts', () => {
    expect(Object.keys(PROTEIN_LABEL).sort()).toEqual(['fish', 'plant', 'pork', 'poultry', 'red_meat'])
    expect(PROTEIN_LABEL.plant).toBe('Bælgfrugter og tofu')
  })

  it('uses the label the recipe card shows for a meat or fish main protein', () => {
    for (const [protein, label] of Object.entries(PROTEIN_LABEL)) {
      if (protein === 'plant') continue
      expect(CATEGORY_LABEL[categoryOf(dish(protein, { main_protein: protein as keyof typeof PROTEIN_LABEL }))]).toBe(label)
    }
  })

  it('leaves the card label of a plant dish as it was under none', () => {
    for (const over of [{ is_vegetarian: true }, { is_vegetarian: true, is_vegan: true }, {}]) {
      expect(categoryOf(dish('dahl', { ...over, main_protein: 'plant' }))).toBe(categoryOf(dish('dahl', { ...over, main_protein: 'none' })))
    }
  })
})

describe('season filter', () => {
  const season = { ...initialFilters(''), season: true }

  it('shows as a chip that removes it', () => {
    expect(activeFilters(season, '')).toEqual([{ key: 'season', label: 'I sæson' }])
    expect(withoutFilter(season, 'season', '').season).toBeUndefined()
  })

  it('asks the database for in-season dinners only when on', () => {
    expect(toQuery(season, '').season).toBe(true)
    expect(toQuery(initialFilters(''), '')).not.toHaveProperty('season')
  })

  it('is cleared by a reset', () => {
    expect(resetFilters(season, '').season).toBeUndefined()
  })
})

describe('shelfFilters', () => {
  it('opens each shelf as dinners narrowed the same way, dropping other filters', () => {
    expect(shelfFilters(full, 'quick', '')).toEqual({ ...initialFilters(''), mealType: 'main', maxMinutes: 30, sort: 'time' })
    expect(shelfFilters(full, 'season', '')).toEqual({ ...initialFilters(''), mealType: 'main', season: true, sort: 'suggested' })
    expect(shelfFilters(full, 'favourites', '')).toEqual({ ...initialFilters(''), mealType: 'main', favourites: true, sort: 'suggested' })
  })
})

describe('favourites filter', () => {
  it('shows as a chip that removes it, and asks browse for the hearted dishes only', () => {
    const f = { ...initialFilters(''), mealType: 'main', favourites: true }
    expect(activeFilters(f, '')).toContainEqual({ key: 'favourites', label: 'Favoritter' })
    expect(toQuery(f, '').favourites).toBe(true)
    expect(withoutFilter(f, 'favourites', '').favourites).toBeUndefined()
    expect(toQuery(initialFilters(''), '').favourites).toBeUndefined()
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

describe('retryWords', () => {
  it('tries each word of a longer search on its own', () => {
    expect(retryWords('kyling laks', [])).toEqual(['kyling', 'laks'])
  })

  it('adds ingredients that start like the search, without repeating it', () => {
    expect(retryWords('kyling', [['Kylling', 'kyllingebryst']])).toEqual(['kylling', 'kyllingebryst'])
    expect(retryWords('laks', [['laks', 'laksefilet']])).toEqual(['laksefilet'])
  })

  it('offers the ingredient spelled like a mistyped word first, not the word itself', () => {
    expect(retryWords('kyling qxzqxzqx', [['kylling', 'kyllingebryst'], []])).toEqual(['kylling', 'kyllingebryst', 'kyling', 'qxzqxzqx'])
  })

  it('takes the words in turn, ingredients before the bare words', () => {
    expect(retryWords('kyling laks', [['kylling', 'kyllingebryst'], ['laks', 'laksefilet']])).toEqual(['kylling', 'laks', 'kyllingebryst', 'laksefilet'])
  })

  it('skips short words and keeps at most four', () => {
    expect(retryWords('ål i ovn', [])).toEqual([])
    expect(retryWords('kyling med laks', [['abc'], ['bcd']])).toEqual(['abc', 'bcd', 'kyling', 'med'])
  })
})

describe('retryPrefixes', () => {
  it('takes the start of every word, so a nonsense word does not hide the others', () => {
    expect(retryPrefixes(' kyling qxzqxzqx ')).toEqual(['kyl', 'qxz'])
    expect(retryPrefixes('ål i ovn')).toEqual(['ovn'])
  })
})

describe('pinFirst', () => {
  const kinds = ['', 'main', 'side', 'dessert', 'breakfast']

  it('keeps the order when nothing is pinned', () => {
    expect(pinFirst(kinds, undefined)).toEqual(kinds)
  })

  it('moves a pinned choice to the front and keeps the rest in order', () => {
    expect(pinFirst(kinds, 'breakfast')).toEqual(['breakfast', '', 'main', 'side', 'dessert'])
  })

  it('ignores a pinned value that is not among the chips', () => {
    expect(pinFirst(kinds, 'pasta')).toEqual(kinds)
  })
})

describe('shelfFilter', () => {
  const base = initialFilters('')
  const quickFish = dish('fish', { active_minutes: 20, is_pescetarian: true })
  const slowVeg = dish('veg', { active_minutes: 50, is_vegetarian: true })
  const unknownTime = dish('unknown', { active_minutes: 0, is_vegetarian: true })

  it('shows every shelf dish in Opskrifter until a filter is chosen', () => {
    expect(shelfFilter(base, '', false)?.(slowVeg)).toBe(true)
    expect(shelfFilter({ ...base, diet: 'vegetar' }, '', false)).toBeNull()
  })

  it('keeps the shelves in Vælg selv for a dinner, narrowed by the evening diet and time', () => {
    const fits = shelfFilter({ ...base, mealType: 'main', diet: 'pescetar', maxMinutes: 30 }, '', true)!
    expect(fits(quickFish)).toBe(true)
    expect(fits(slowVeg)).toBe(false)
    expect(fits(unknownTime)).toBe(false)
    expect(shelfFilter({ ...base, mealType: 'main' }, '', true)?.(slowVeg)).toBe(true)
  })

  it('hides the shelves in Vælg selv for a side or once other filters are chosen', () => {
    expect(shelfFilter({ ...base, mealType: 'side' }, '', true)).toBeNull()
    expect(shelfFilter({ ...base, mealType: 'main', source: 'arla.dk' }, '', true)).toBeNull()
  })
})
