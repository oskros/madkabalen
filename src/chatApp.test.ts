import { describe, expect, it } from 'vitest'
import {
  contextLabel, fitChanges, listText, matchItems, parseAmount, parseContext, pickList, recipeText, settingsPatch, settingsText, storedContext,
  type HouseholdSettings, type ItemRow, type ListRef,
} from '../supabase/functions/chat/context'
import { dateLabel, historyDishes, historyText, toolStatus } from '../supabase/functions/chat/logic'

const uuid = '0f8b2c3e-1d4a-4b5c-9e6f-7a8b9c0d1e2f'

describe('parseContext', () => {
  it('reads tab and ids and drops anything malformed', () => {
    expect(parseContext({ context: { tab: 'lister', listId: uuid, recipeId: 'dhal-med-raita', planId: 'nope' } }))
      .toEqual({ tab: 'lister', listId: uuid, recipeId: 'dhal-med-raita', planId: null })
    expect(parseContext({ context: { tab: 'hacker', recipeId: 'DROP TABLE' } })).toEqual({ tab: 'madplan', listId: null, recipeId: null, planId: null })
  })
  it('labels stored context for history', () => {
    const ctx = parseContext({ context: { tab: 'opskrifter', recipeId: 'lasagne' } })
    expect(storedContext(ctx, 'Lasagne')).toEqual({ tab: 'opskrifter', label: 'Lasagne', recipe_id: 'lasagne' })
    expect(contextLabel({ tab: 'opskrifter', label: 'Lasagne' })).toBe('Opskrifter: Lasagne')
    expect(contextLabel({ tab: 'indstillinger' })).toBe('Indstillinger')
  })
})

const home = (): HouseholdSettings => ({ dinner_time: '18:00', adults: 2, child_ages: [4], frozen_fish: false, avoid_groups: [], avoid: ['svampe'], allergies: [] })
const known = (w: string) => ['koriander', 'oliven'].includes(w)

describe('settingsPatch', () => {
  it('validates and records each change with its old value', () => {
    const r = settingsPatch(home(), { dinner_time: '18.30', avoid_add: ['Koriander', 'oliven'], avoid_remove: ['svampe'] }, known)
    expect(r.problems).toEqual([])
    expect(r.patch).toEqual({ dinner_time: '18:30', avoid: ['koriander', 'oliven'] })
    expect(r.changes).toEqual([
      { kind: 'setting', field: 'dinner_time', label: 'Vi spiser kl.', from: '18:00', to: '18:30' },
      { kind: 'setting', field: 'avoid', label: 'Spiser ikke (ingredienser)', from: ['svampe'], to: ['koriander', 'oliven'] },
    ])
  })
  it('refuses odd times, bad counts and unknown ingredients', () => {
    expect(settingsPatch(home(), { dinner_time: '18:15' }, known).problems).toHaveLength(1)
    expect(settingsPatch(home(), { dinner_time: '03:00' }, known).problems).toHaveLength(1)
    expect(settingsPatch(home(), { dinner_time: '15:30' }, known).problems[0]).toMatch(/16:00 og 22:00/)
    expect(settingsPatch(home(), { dinner_time: '22:00' }, known).patch).toEqual({ dinner_time: '22:00' })
    expect(settingsPatch(home(), { adults: 0 }, known).problems).toHaveLength(1)
    expect(settingsPatch(home(), { child_ages: [4, 30] }, known).problems).toHaveLength(1)
    expect(settingsPatch(home(), { avoid_add: ['dinosaur'] }, known).problems[0]).toMatch(/dinosaur/)
  })
  it('sets food groups from a diet preset, then adds and removes single groups in on-screen order', () => {
    const r = settingsPatch({ ...home(), avoid_groups: ['dairy'] }, { diet: 'pescetarian', groups_add: ['shellfish'], groups_remove: ['pork'] }, known)
    expect(r.problems).toEqual([])
    expect(r.patch).toEqual({ avoid_groups: ['shellfish', 'red_meat', 'poultry'] })
    expect(r.changes.map((c) => c.label)).toEqual(['Spiser ikke'])
    expect(settingsPatch(home(), { diet: 'vegan', groups_remove: ['honey'] }, known).patch.avoid_groups)
      .toEqual(['fish', 'shellfish', 'red_meat', 'poultry', 'pork', 'dairy', 'egg'])
    expect(settingsPatch({ ...home(), avoid_groups: ['pork'] }, { groups_add: ['egg', 'fish'] }, known).patch.avoid_groups).toEqual(['fish', 'pork', 'egg'])
    expect(settingsPatch(home(), { diet: 'keto' }, known).problems).toHaveLength(1)
    expect(settingsPatch(home(), { diet: 'toString' }, known).problems).toHaveLength(1)
    expect(settingsPatch(home(), { groups_add: ['beef'] }, known).problems).toHaveLength(1)
  })
  it('describes the diet as the preset it matches and the groups it skips', () => {
    expect(settingsText({ ...home(), avoid_groups: ['pork', 'poultry', 'red_meat'] })).toContain('kost: pescetar; spiser ikke: rødt kød, fjerkræ, svinekød;')
    expect(settingsText({ ...home(), avoid_groups: ['honey'] })).toContain('kost: ingen af knapperne; spiser ikke: honning;')
    expect(settingsText(home())).toContain('kost: alt; spiser ikke: intet;')
  })
  it('adds and removes allergies in on-screen order and names them for the model', () => {
    const r = settingsPatch({ ...home(), allergies: ['sesame'] }, { allergies_add: ['nuts', 'gluten'], allergies_remove: ['sesame'] }, known)
    expect(r.problems).toEqual([])
    expect(r.patch).toEqual({ allergies: ['gluten', 'nuts'] })
    expect(r.changes.map((c) => c.label)).toEqual(['Allergier'])
    expect(settingsPatch(home(), { allergies_add: ['sulphites'] }, known).problems).toHaveLength(1)
    expect(settingsText({ ...home(), allergies: ['molluscs', 'peanuts'] })).toContain('allergier: jordnødder, bløddyr')
    expect(settingsText(home())).toContain('allergier: ingen')
  })
  it('skips values that are already set', () => {
    expect(settingsPatch(home(), { dinner_time: '18:00', frozen_fish: false }, known).changes).toEqual([])
  })
})

const lists: ListRef[] = [
  { id: 'l1', name: 'Indkøb', kind: 'dagligvarer', is_default: true, private: false },
  { id: 'l2', name: 'Byggemarked', kind: 'byggemarked', is_default: false, private: true },
]

describe('lists', () => {
  it('picks a named list, else the open one, else Indkøb', () => {
    expect(pickList(lists, 'bygge', null)?.id).toBe('l2')
    expect(pickList(lists, undefined, 'l2')?.id).toBe('l2')
    expect(pickList(lists, undefined, null)?.id).toBe('l1')
    expect(pickList(lists, 'Apotek', null)).toBeNull()
  })
  it('splits amounts into quantity and unit when it can', () => {
    expect(parseAmount('500 g')).toEqual({ qty: 500, unit: 'g', amount_text: null })
    expect(parseAmount('2')).toEqual({ qty: 2, unit: null, amount_text: null })
    expect(parseAmount('1,5 l')).toEqual({ qty: 1.5, unit: 'l', amount_text: null })
    expect(parseAmount('en håndfuld')).toEqual({ qty: null, unit: null, amount_text: 'en håndfuld' })
    expect(parseAmount(undefined)).toEqual({ qty: null, unit: null, amount_text: null })
  })
  it('matches items by name or ingredient key, ignoring case', () => {
    const items = [{ name: 'Hakket oksekød', key: 'oksekød' }, { name: 'Mælk', key: 'mælk' }]
    expect(matchItems(items, 'oksekød')).toHaveLength(1)
    expect(matchItems(items, 'MÆLK')).toHaveLength(1)
    expect(matchItems(items, 'mæl')).toHaveLength(0)
  })
  it('writes a list with status and the dinner each item is for', () => {
    const row = (p: Partial<ItemRow>): ItemRow => ({ id: 'i', name: 'X', qty: null, unit: null, amount_text: null, checked_at: null, have_at: null, pending: false, plan_date: null, recipe_id: null, ...p })
    const text = listText(lists[0], [
      row({ name: 'Tortillas', qty: 8, unit: 'stk', recipe_id: 'tacos', plan_date: '2026-12-12' }),
      row({ name: 'Mælk', checked_at: 't' }),
      row({ name: 'Salt', have_at: 't' }),
      row({ name: 'Ris', pending: true }),
    ], (id) => (id === 'tacos' ? 'Tacos' : undefined), dateLabel)
    expect(text).toContain('Liste "Indkøb" (familiens indkøbsliste), 4 varer:')
    expect(text).toContain('Tortillas | 8 stk | mangler | Tacos lør 12. dec')
    expect(text).toContain('Mælk | - | købt | -')
    expect(text).toContain('Salt | - | har i forvejen | -')
    expect(text).toContain('Ris | - | afventer "Hvad har I?" | -')
  })
})

describe('recipeText', () => {
  it('gives servings, grouped ingredients and numbered steps', () => {
    const text = recipeText({
      id: 'r', name: 'Lasagne', servings: '4', prep_minutes: 20, cook_minutes: 40, passive_minutes: null,
      ingredients: [{ item: '500 g oksekød', group: 'Kødsovs' }, { item: '1 dåse tomater', group: 'Kødsovs' }, { item: '5 dl mælk', group: 'Bechamel' }],
      instructions: ['Brun kødet.', 'Bag.'],
    })
    expect(text).toBe('Lasagne (id r), 4 personer, 60 min arbejde\nIngredienser:\nKødsovs:\n- 500 g oksekød\n- 1 dåse tomater\nBechamel:\n- 5 dl mælk\nFremgangsmåde:\n1. Brun kødet.\n2. Bag.')
  })

  it('puts the source\'s step sections above their steps and keeps counting', () => {
    const base = { id: 'b', name: 'Burger', servings: null, prep_minutes: null, cook_minutes: null, passive_minutes: null, ingredients: [] }
    const text = recipeText({ ...base, instructions: ['Skyl agurken.', 'Blend ærter.', 'Form kødet.'], step_groups: ['Råsyltet agurk', 'Ærtepesto', 'Ærtepesto'] })
    expect(text.split('Fremgangsmåde:\n')[1]).toBe('Råsyltet agurk:\n1. Skyl agurken.\nÆrtepesto:\n2. Blend ærter.\n3. Form kødet.')
    const single = recipeText({ ...base, instructions: ['A.', 'B.'], step_groups: ['Burger', 'Burger'] })
    expect(single.split('Fremgangsmåde:\n')[1]).toBe('1. A.\n2. B.')
  })

  it('names a product by its known name first, as the recipe sheet does', () => {
    const text = recipeText({
      id: 'p', name: 'Pariserbøf', servings: '4', prep_minutes: null, cook_minutes: null, passive_minutes: null,
      ingredients: [{ item: '1 spsk engelsk sauce', name_note: { at: 7, len: 13, shown: 'Worcestershiresauce' } }, { item: '400 g hakket oksekød', name_note: null }],
      instructions: [],
    })
    expect(text).toContain('- 1 spsk worcestershiresauce (engelsk sauce)\n- 400 g hakket oksekød')
  })

  it('marks tips as tips and numbers only the steps', () => {
    const base = { id: 'k', name: 'Kylling på spyd', servings: null, prep_minutes: null, cook_minutes: null, passive_minutes: null, ingredients: [] }
    const text = recipeText({ ...base, instructions: ['Tip: Læg få spyd i ad gangen.', 'Skær kyllingen.', 'TIP:', 'Brug bacon.', 'Steg.'], step_kinds: ['tip', null, 'tip_label', 'tip', null] })
    expect(text.split('Fremgangsmåde:\n')[1]).toBe('Tip, ikke et trin: Tip: Læg få spyd i ad gangen.\n1. Skær kyllingen.\nTip, ikke et trin: TIP: Brug bacon.\n2. Steg.')
  })

  it("lists the source's tips after the method", () => {
    const base = { id: 'p', name: 'Poke bowl med rå laks', servings: '4', prep_minutes: null, cook_minutes: null, passive_minutes: null, ingredients: [] }
    const text = recipeText({ ...base, instructions: ['Fordel risene.'], tips: ['Vælg altid helt frisk fisk til rå serveringer og frys det gerne ned i 48 timer inden servering.'] })
    expect(text.split('Fremgangsmåde:\n')[1]).toBe('1. Fordel risene.\nTips fra kilden:\n- Vælg altid helt frisk fisk til rå serveringer og frys det gerne ned i 48 timer inden servering.')
    expect(recipeText({ ...base, instructions: ['Fordel risene.'], tips: null })).not.toContain('Tips fra kilden')
  })
})

describe('history across tabs', () => {
  it('notes where each message was asked and what Claude changed', () => {
    const text = historyText([
      { role: 'user', content: 'Sæt ting til tacos på', context: { tab: 'lister', label: 'Indkøb' } },
      { role: 'assistant', content: 'Gjort.', changes: [{ kind: 'list', op: 'add', list_id: 'l1', list: 'Indkøb', ids: ['a'], names: ['Tortillas'] }] },
      { role: 'user', content: 'Kl 18.30', context: { tab: 'indstillinger' } },
      { role: 'assistant', content: 'Ok.', changes: [{ kind: 'setting', field: 'dinner_time', label: 'Vi spiser kl.', from: '18:00', to: '18:30' }] },
      { role: 'assistant', content: 'Her.', changes: [{ kind: 'recipe', id: 'laks', name: 'Laks', minutes: 20, host: null, part: 'main' }] },
    ])
    expect(text).toBe([
      'Bruger (fra Lister: Indkøb): Sæt ting til tacos på',
      'Claude: Gjort. [Indkøb tilføjet: Tortillas]',
      'Bruger (fra Indstillinger): Kl 18.30',
      'Claude: Ok. [Indstilling Vi spiser kl.: 18:00 blev til 18:30]',
      'Claude: Her. [Viste opskrifter: Laks (id laks)]',
    ].join('\n'))
  })
  it('lets shown recipes be put on the plan later', () => {
    expect(historyDishes([{ role: 'assistant', content: '', changes: [{ kind: 'recipe', id: 'laks', name: 'Laks', minutes: 20, host: null, part: 'main' }] }]))
      .toEqual([{ id: 'laks', part: 'main' }])
  })
  it('has a status line for every new tool', () => {
    expect(toolStatus('find_recipes', { query: 'laks', ingredients: ['citron'] })).toBe('Søger efter laks og citron…')
    expect(toolStatus('add_list_items', {})).toBe('Tilføjer til listen…')
    expect(toolStatus('check_list_items', { checked: false })).toBe('Fjerner kryds…')
  })
})

describe('fitChanges', () => {
  it('drops the last changes until the stored size fits', () => {
    const big = Array.from({ length: 50 }, (_, i) => ({ kind: 'recipe', id: `r${i}`, name: 'x'.repeat(400) }))
    const kept = fitChanges(big)
    expect(kept.length).toBeLessThan(50)
    expect(JSON.stringify(kept).length).toBeLessThanOrEqual(15000)
    expect(kept[0]).toBe(big[0])
  })
})
