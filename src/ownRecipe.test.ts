import { describe, expect, it } from 'vitest'
import { DbError, FAILED_MESSAGE } from './errors'
import { MEAL_TYPES as CHAT_MEAL_TYPES } from '../supabase/functions/chat/apptools'
import { blankLine, emptyForm, isCommonMealType, isComplete, MEAL_TYPES, formKey, newStep, readLocalForm, isJunkStep, lineState, ownMessage, parseAmount, problems, sameForm, statusChip, toForm, toPayload, TO_TASTE, type OwnRecipe, type RecipeForm } from './ownRecipe'

const line = (over: Partial<ReturnType<typeof blankLine>>) => ({ ...blankLine(), ...over })
const st = (...xs: string[]) => xs.map((t) => newStep(t))
const STEP = 'Rist løget i olien, og kog det hele i tyve minutter.'

const complete = (): RecipeForm => ({
  ...emptyForm(),
  name: 'Dal',
  lines: [line({ amount: '2', unit: 'spsk', ingredient: 'tahin' }), line({ unit: TO_TASTE, ingredient: 'salt' }), blankLine()],
  steps: st(STEP, ''),
})

const own = (over: Partial<OwnRecipe> = {}): OwnRecipe => ({
  id: 'u-1', name: 'Dal', own_status: 'ready', meal_type: 'main', servings: '4', active_minutes: 30, passive_minutes: 0, pre_prep_minutes: null,
  pre_prep_note: null, ingredients: [], instructions: [STEP], updated_at: '2026-12-15T10:00:00Z', change_request: null, main_protein: null, replaces_id: null, declined_reason: null, chips: null, ...over,
})

describe('parseAmount', () => {
  it('reads commas, fractions and plain numbers, and refuses nothing or zero', () => {
    expect(parseAmount('1,5')).toBe(1.5)
    expect(parseAmount('½')).toBe(0.5)
    expect(parseAmount(' 2 ')).toBe(2)
    expect(parseAmount('')).toBeNull()
    expect(parseAmount('0')).toBeNull()
    expect(parseAmount('lidt')).toBeNull()
  })
})

describe('lineState', () => {
  it('asks for an amount unless the line is to taste', () => {
    expect(lineState(line({ ingredient: 'salt' }))).toBe('missing')
    expect(lineState(line({ ingredient: 'salt', unit: TO_TASTE }))).toBe('ok')
  })

  it('waits on an open request and flags a declined one', () => {
    expect(lineState(line({ amount: '1', request: { id: 'q', name: 'tahin', status: 'open' } }))).toBe('pending')
    expect(lineState(line({ amount: '1', request: { id: 'q', name: 'tahin', status: 'declined' } }))).toBe('declined')
  })
})

describe('problems', () => {
  it('is complete with a name, type, finished lines and one real step, ignoring the blank trailing rows', () => {
    expect(isComplete(problems(complete()))).toBe(true)
  })

  it('names each gap', () => {
    const f = { ...complete(), name: ' ', mealType: null, steps: st('Tip: brug friske.', ' '), lines: [line({ amount: '1', ingredient: null, note: 'hakket' })] }
    const p = problems(f)
    expect([p.name, p.type, p.steps, p.noLines, p.lines.size]).toEqual([true, true, true, false, 1])
    expect(isComplete(p)).toBe(false)
  })
})

describe('steps', () => {
  it('takes one short step', () => {
    expect(problems({ ...complete(), steps: st('Rør.') }).steps).toBe(false)
  })

  it('skips tips, times, sign-offs and links, as the server does', () => {
    for (const s of ['Tip: brug friske', 'NB husk salt', 'Tid: 20 min', 'Tilberedning: 45 minutter.', 'Velbekomme!', 'Anret som vist', 'Mandag, tirsdag', 'Klik her for mere', 'Ingredienser:', 'TIP: STOR'])
      expect(isJunkStep(s), s).toBe(true)
    for (const s of ['Tipsy kage bages', 'Tidlig morgen: rør dejen', 'Velbekommen', 'Mandagsret laves sådan', 'Ingrediensen hakkes', 'Bemærkning tilføjes', 'Nyd dejen frisk', 'Steg løget\nTip: salt', 'Rør.'])
      expect(isJunkStep(s), s).toBe(false)
  })

  it('keeps a long line that starts like a tip', () => {
    expect(isJunkStep(`Tip: ${'rør godt '.repeat(15)}`)).toBe(false)
  })
})

describe('toPayload', () => {
  it('sends used lines with the ingredient key or the request, and no amount for to taste', () => {
    const f = { ...complete(), lines: [...complete().lines, line({ amount: '200', unit: 'g', request: { id: 'q1', name: 'tempeh', status: 'open' } })] }
    expect(toPayload(f, false)).toMatchObject({
      name: 'Dal', meal_type: 'main', servings: 4, ready: false, steps: [STEP],
      lines: [
        { quantity: 2, unit: 'spsk', ingredient: 'tahin' },
        { quantity: null, unit: TO_TASTE, ingredient: 'salt' },
        { quantity: 200, unit: 'g', request: 'q1' },
      ],
    })
  })

  it('drops the pre-prep note when there is no pre-prep', () => {
    expect(toPayload({ ...complete(), prep: 0, prepNote: 'Udblød' }, true).pre_prep_note).toBe('')
  })
})

describe('toForm', () => {
  it('round-trips a saved recipe, waiting rows included', () => {
    const r = own({ ingredients: [
      { item: '2 spsk tahin', ingredient: 'tahin', quantity: 2, unit: 'spsk' },
      { item: '200 g tempeh', quantity: 200, unit: 'g', request: 'q1', request_status: 'open', request_name: 'tempeh' },
    ] })
    const f = toForm(r)
    expect(f.lines[1].request).toEqual({ id: 'q1', name: 'tempeh', status: 'open' })
    expect(toPayload(f, true).lines).toEqual([{ quantity: 2, unit: 'spsk', ingredient: 'tahin' }, { quantity: 200, unit: 'g', request: 'q1' }])
  })

  it('sees a form unchanged once it has been given its new id', () => {
    const f = complete()
    expect(sameForm(f, { ...f, id: 'u-1' })).toBe(true)
    expect(sameForm(f, { ...f, name: 'Dal makhani' })).toBe(false)
  })

  it('keeps every meal type the library has, and drops one it does not know', () => {
    expect(toForm(own({ meal_type: 'baking' })).mealType).toBe('baking')
    expect(toForm(own({ meal_type: 'brunch' })).mealType).toBeNull()
  })
})

describe('meal types', () => {
  it('offers the same types as Explore and the chat', () => {
    expect(MEAL_TYPES.map((m) => m.value).sort()).toEqual([...CHAT_MEAL_TYPES].sort())
  })

  it('shows the five common types and folds the rest', () => {
    expect(MEAL_TYPES.filter((m) => isCommonMealType(m.value)).map((m) => m.label)).toEqual(['Hovedret', 'Tilbehør', 'Dip og sauce', 'Dessert', 'Andet'])
    expect(isCommonMealType(null)).toBe(true)
  })
})

describe('statusChip', () => {
  it('names where a recipe stands, and says nothing for a ready or tagged one', () => {
    expect(statusChip(own({ own_status: 'draft' }))?.label).toBe('Kladde')
    expect(statusChip(own({ own_status: 'draft', replaces_id: 'u-0' }))?.label).toBe('Ny udgave')
    expect(statusChip(own({ own_status: 'draft', ingredients: [{ item: 'tempeh', request: 'q', request_status: 'open' }] }))?.label).toBe('Afventer ingrediens')
    expect(statusChip(own({ own_status: 'in_review' }))?.label).toBe('Til gennemgang')
    expect(statusChip(own({ own_status: 'tagged', change_request: 'delete' }))?.label).toBe('Sletning ønsket')
    expect(statusChip(own())).toBeNull()
    expect(statusChip(own({ own_status: 'tagged' }))).toBeNull()
    expect(statusChip(own({ declined_reason: 'Mangler mængder' }))).toEqual({ label: 'Ikke godkendt', tone: 'declined' })
    expect(statusChip(own({ own_status: 'in_review', declined_reason: 'Mangler mængder' }))?.label).toBe('Til gennemgang')
  })
})

describe('a new recipe', () => {
  it('is for 4 whatever the household size', () => {
    expect(emptyForm().servings).toBe(4)
  })
})

describe('ownMessage', () => {
  it('says what the database refused, by message first and then by code', () => {
    expect(ownMessage(new DbError('too many own recipes', 'MP413'))).toBe('Højst 300 opskrifter.')
    expect(ownMessage(new DbError('too many step', 'MP413'))).toBe('Et trin er for langt.')
    expect(ownMessage(new DbError('unknown ingredient', 'MP422'))).toBe('En ingrediens findes ikke længere. Vælg en anden.')
    expect(ownMessage(new DbError('recipe incomplete', 'MP422'))).toBe('Opskriften mangler noget.')
    expect(ownMessage(new DbError('invalid unit', 'MP422'))).toBe('Noget i opskriften er ugyldigt.')
    expect(ownMessage(new DbError('no recipe', 'MP404'))).toBe('Opskriften findes ikke længere.')
    expect(ownMessage(new DbError('recipe locked', 'MP423'))).toBe('Opskriften er låst. Bed om ændring.')
  })

  it('keeps the generic message for errors it does not know', () => {
    expect(ownMessage(new DbError('UPDATE requires a WHERE clause', '21000'), true)).toBe(FAILED_MESSAGE)
    expect(ownMessage(new DbError('something new', 'MP499'), true)).toBe(FAILED_MESSAGE)
  })
})

describe('sections', () => {
  it('sends the section of each line, and of the steps beside them only when there are any', () => {
    const f: RecipeForm = {
      ...complete(),
      lines: [line({ amount: '500', unit: 'g', ingredient: 'hvedemel', group: ' DEJ ' }), line({ amount: '2', ingredient: 'æg', group: 'FYLD' }), blankLine('FYLD')],
      steps: [newStep('Ælt dejen.', 'DEJ'), newStep('Rør fyldet.', 'FYLD'), newStep('', 'FYLD')],
    }
    const out = toPayload(f, false)
    expect(out.lines).toEqual([{ quantity: 500, unit: 'g', ingredient: 'hvedemel', group: 'DEJ' }, { quantity: 2, unit: null, ingredient: 'æg', group: 'FYLD' }])
    expect(out.step_groups).toEqual(['DEJ', 'FYLD'])
    expect(toPayload(complete(), false)).not.toHaveProperty('step_groups')
  })

  it('reads sections back from a saved recipe, and ignores step groups that do not line up', () => {
    const f = toForm(own({ ingredients: [{ item: 'mel', ingredient: 'hvedemel', quantity: 1, unit: 'kg', group: 'DEJ' }], instructions: ['a', 'b'], step_groups: ['DEJ', null] }))
    expect(f.lines[0].group).toBe('DEJ')
    expect(f.steps.map((x) => x.group)).toEqual(['DEJ', null])
    expect(toForm(own({ instructions: ['a'], step_groups: ['x', 'y'] })).steps[0].group).toBeNull()
  })
})

describe('lines read from a page', () => {
  it('keeps a line with no ingredient as written, and it blocks Gem until one is picked', () => {
    const f = { ...complete(), lines: [line({ amount: '1', written: 'pizzakrydderi' })] }
    expect(toPayload(f, false).lines).toEqual([{ quantity: 1, unit: null, written: 'pizzakrydderi' }])
    expect(problems(f).lines.size).toBe(1)
  })

  it('asks for servings when the page does not say', () => {
    const f = { ...complete(), servings: null }
    expect(problems(f).servings).toBe(true)
    expect(isComplete(problems(f))).toBe(false)
    expect(toForm(own({ servings: null })).servings).toBeNull()
  })
})

describe('readLocalForm', () => {
  it('reads a form kept before steps had sections', () => {
    const old = { ...complete(), steps: [STEP], lines: [{ key: 'l1', amount: '1', unit: '', ingredient: 'salt', note: '', request: null }] }
    const storage = { getItem: (k: string) => (k === formKey('h') ? JSON.stringify(old) : null) }
    const f = readLocalForm(storage, 'h')!
    expect(f.steps[0]).toMatchObject({ text: STEP, group: null })
    expect(f.lines[0]).toMatchObject({ group: null, written: null })
  })
})
