import { describe, expect, it } from 'vitest'
import { bundle, cookAt, cookMinutes, dueReminders, localMinutes, prepAt, type Dinner, type Dish, type Input, type Person, type ThawLine } from '../supabase/functions/send-reminders/reminders'
import { dayNo } from './dates'

const signe: Person = { user_id: 'u1', household_id: 'h1', name: 'Signe', off: [], dinner_time: '18:00', frozen_fish: true }
const mette: Person = { ...signe, user_id: 'u2', name: 'Mette' }

const laks: Dinner = {
  household_id: 'h1',
  plan_id: 'p1',
  status: 'locked',
  date: '2026-12-09',
  dishes: [{ id: 'r1', name: 'Ovnbagt laks', side: false, pre_prep_minutes: null, pre_prep_note: null }],
  done: [],
}
const lines: ThawLine[] = [{ plan_id: 'p1', recipe_id: 'r1', raw: '4 laksefileter', name: 'laks', label: 'laks', sold_frozen: true }]

const input = (over: Partial<Input> = {}): Input => ({ people: [signe], subscriptions: [], dinners: [], plans: [], plan_changes: [], list_changes: [], lines: [], ...over })
// December is UTC+1 in Copenhagen.
const cph = (local: string) => new Date(`${local}+01:00`)
const kinds = (i: Input, at: string) => dueReminders(i, cph(at)).map((r) => `${r.kind}:${r.ref}`)

describe('thaw meat from the freezer', () => {
  const bolognese: Dinner = { ...laks, dishes: [{ id: 'r2', name: 'Bolognese', side: false, pre_prep_minutes: null, pre_prep_note: null }], freezer: ['hakket oksekød'] }
  const meat: ThawLine[] = [{ plan_id: 'p1', recipe_id: 'r2', raw: '500 g hakket oksekød', name: 'hakket oksekød', label: 'hakket oksekød' }]
  it('reminds at 20:00 the evening before, also without Fisk fra frost', () => {
    const i = input({ dinners: [bolognese], lines: meat, people: [{ ...signe, frozen_fish: false }] })
    expect(kinds(i, '2026-12-08T19:55')).toEqual([])
    expect(dueReminders(i, cph('2026-12-08T20:00'))[0]).toMatchObject({ kind: 'thaw', ref: '2026-12-09', title: 'I morgen: Bolognese', body: 'Tø hakket oksekød op.' })
  })
  it('stays quiet when the meat is bought', () => {
    expect(kinds(input({ dinners: [{ ...bolognese, freezer: [] }], lines: meat }), '2026-12-08T20:05')).toEqual([])
  })
  it('names fish and meat for the same dinner in one reminder', () => {
    const both: Dinner = { ...bolognese, dishes: [...laks.dishes, { ...bolognese.dishes[0], side: true }] }
    const i = input({ dinners: [both], lines: [...lines, ...meat] })
    expect(dueReminders(i, cph('2026-12-08T20:05')).map((r) => r.body)).toEqual(['Tø laks og hakket oksekød op.'])
  })
  it('arrives together with a pre-prep reminder for the same dinner, opening the dish', () => {
    const soak: Dinner = { ...bolognese, dishes: [{ ...bolognese.dishes[0], pre_prep_minutes: 720, pre_prep_note: 'Udblød bønnerne.' }] }
    const out = bundle(dueReminders(input({ dinners: [soak], lines: meat }), cph('2026-12-08T20:05')))
    expect(out.map((r) => [r.body, r.url])).toEqual([['Tø hakket oksekød op.\nUdblød bønnerne.', '#madplan/dag/2026-12-09/opskrift/r2']])
  })
})

describe('localMinutes', () => {
  it('follows Copenhagen summer and winter time', () => {
    expect(localMinutes(new Date('2026-12-08T19:00:00Z')) - dayNo('2026-12-08') * 1440).toBe(20 * 60)
    expect(localMinutes(new Date('2026-07-01T18:00:00Z')) - dayNo('2026-07-01') * 1440).toBe(20 * 60)
  })
})

describe('thaw', () => {
  const i = input({ dinners: [laks], lines })
  it('reminds at 20:00 the evening before', () => {
    expect(kinds(i, '2026-12-08T19:55')).toEqual([])
    const [r] = dueReminders(i, cph('2026-12-08T20:00'))
    expect(r).toMatchObject({ kind: 'thaw', ref: '2026-12-09', title: 'I morgen: Ovnbagt laks', body: 'Tø laks op.', url: '#madplan/dag/2026-12-09' })
    expect(kinds(i, '2026-12-08T22:55')).toEqual(['thaw:2026-12-09'])
    expect(kinds(i, '2026-12-08T23:00')).toEqual([])
  })
  it('follows the dinner when it moves', () => {
    const moved = input({ dinners: [{ ...laks, date: '2026-12-10' }], lines })
    expect(kinds(moved, '2026-12-08T20:05')).toEqual([])
    expect(kinds(moved, '2026-12-09T20:05')).toEqual(['thaw:2026-12-10'])
  })
  it('needs frozen fish, a ready plan and the kind switched on', () => {
    expect(kinds(input({ dinners: [laks], lines, people: [{ ...signe, frozen_fish: false }] }), '2026-12-08T20:05')).toEqual([])
    expect(kinds(input({ dinners: [laks], lines, people: [{ ...signe, off: ['thaw'] }] }), '2026-12-08T20:05')).toEqual([])
    expect(kinds(input({ dinners: [{ ...laks, status: 'draft' }], lines }), '2026-12-08T20:05')).toEqual([])
  })
  it('thaws what the recipe wants thawed for every household, once', () => {
    const rejer: ThawLine[] = [{ plan_id: 'p1', recipe_id: 'r1', raw: '400 g rejer fra frost, optøede', name: 'reje', label: 'rejer', sold_frozen: true, thaw: true }]
    const fresh = input({ dinners: [laks], lines: rejer, people: [{ ...signe, frozen_fish: false }] })
    expect(dueReminders(fresh, cph('2026-12-08T20:00')).map((r) => r.body)).toEqual(['Tø rejer op.'])
    expect(dueReminders(input({ dinners: [laks], lines: rejer }), cph('2026-12-08T20:00')).map((r) => r.body)).toEqual(['Tø rejer op.'])
  })
  it('skips fish the recipe wants fresh', () => {
    const smoked = [{ ...lines[0], raw: '200 g røget laks', chilled: true }]
    expect(kinds(input({ dinners: [laks], lines: smoked }), '2026-12-08T20:05')).toEqual([])
    const sushi = [{ ...lines[0], raw_dish: true }]
    expect(kinds(input({ dinners: [laks], lines: sushi }), '2026-12-08T20:05')).toEqual([])
  })
})

describe('prepAt', () => {
  const local = (m: number) => {
    const d = Math.floor(m / 1440)
    return `${new Date(d * 864e5).toISOString().slice(0, 10)} ${String(Math.floor((m % 1440) / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
  }
  it('uses 20:00 the evening before from 12 hours', () => {
    expect(local(prepAt('2026-12-09', 720, '18:00'))).toBe('2026-12-08 20:00')
    expect(local(prepAt('2026-12-09', 1200, '18:00'))).toBe('2026-12-08 20:00')
    expect(local(prepAt('2026-12-09', 1440, '18:00'))).toBe('2026-12-08 20:00')
  })
  it('uses 20:00 n days before for whole days', () => {
    expect(local(prepAt('2026-12-09', 2880, '18:00'))).toBe('2026-12-07 20:00')
    expect(local(prepAt('2026-12-09', 3 * 1440, '18:00'))).toBe('2026-12-06 20:00')
  })
  it('gives a wait of a day and some hours the whole next day', () => {
    expect(local(prepAt('2026-12-09', 1620, '18:00'))).toBe('2026-12-07 20:00')
    expect(local(prepAt('2026-12-09', 2160, '18:00'))).toBe('2026-12-07 20:00')
  })
  it('counts back from dinner time and rounds down to the half hour', () => {
    expect(local(prepAt('2026-12-09', 60, '18:00'))).toBe('2026-12-09 17:00')
    expect(local(prepAt('2026-12-09', 45, '18:00'))).toBe('2026-12-09 17:00')
    expect(local(prepAt('2026-12-09', 100, '18:30'))).toBe('2026-12-09 16:30')
  })
  it('ends same-day pre-prep before cooking starts', () => {
    expect(local(prepAt('2026-12-09', 60, '18:00', 40))).toBe('2026-12-09 16:00')
    expect(local(prepAt('2026-12-09', 1200, '18:00', 40))).toBe('2026-12-08 20:00')
  })
  it('rounds the cooking start down to five minutes', () => {
    expect(local(cookAt('2026-12-09', 60, '18:00'))).toBe('2026-12-09 17:00')
    expect(local(cookAt('2026-12-09', 45, '18:00'))).toBe('2026-12-09 17:15')
    expect(local(cookAt('2026-12-09', 52, '18:00'))).toBe('2026-12-09 17:05')
    expect(local(cookAt('2026-12-09', 100, '18:30'))).toBe('2026-12-09 16:50')
    expect(local(cookAt('2026-12-09', 20 * 60, '18:00'))).toBe('2026-12-08 22:00')
  })
})

describe('cookMinutes', () => {
  const dish = (over: Partial<Dish>): Dish => ({ id: 'x', name: 'x', side: false, pre_prep_minutes: null, pre_prep_note: null, ...over })
  it('adds prep, cook and passive minutes, leaving out pre-prep', () => {
    expect(cookMinutes([dish({ prep_minutes: 35, passive_minutes: 30, pre_prep_minutes: 720 })])).toBe(65)
    expect(cookMinutes([dish({ prep_minutes: 20, cook_minutes: 90 })])).toBe(110)
  })
  it('lets the side cook alongside the main', () => {
    const main = dish({ prep_minutes: 25, passive_minutes: 35 })
    expect(cookMinutes([main, dish({ side: true, prep_minutes: 10, passive_minutes: 20 })])).toBe(60)
    expect(cookMinutes([main, dish({ side: true, prep_minutes: 20, passive_minutes: 60 })])).toBe(80)
    expect(cookMinutes([main, dish({ side: true })])).toBe(60)
  })
  it('needs a time for the main', () => {
    expect(cookMinutes([dish({})])).toBeNull()
    expect(cookMinutes([dish({ prep_minutes: 0, cook_minutes: null })])).toBeNull()
    expect(cookMinutes([dish({}), dish({ side: true, prep_minutes: 30 })])).toBeNull()
    expect(cookMinutes([])).toBeNull()
  })
})

describe('cook', () => {
  const timed: Dinner = { ...laks, dishes: [{ ...laks.dishes[0], prep_minutes: 25, passive_minutes: 35 }, { id: 's1', name: 'Kartofler', side: true, pre_prep_minutes: null, pre_prep_note: null, prep_minutes: 5, passive_minutes: 20 }] }
  it('reminds when to start, counted back from dinner time', () => {
    const i = input({ people: [signe, mette], dinners: [timed] })
    expect(kinds(i, '2026-12-09T16:55')).toEqual([])
    const due = dueReminders(i, cph('2026-12-09T17:00'))
    expect(due.map((r) => r.user_id)).toEqual(['u1', 'u2'])
    expect(due[0]).toMatchObject({ kind: 'cook', ref: '2026-12-09', title: 'Start madlavningen', body: 'Ovnbagt laks og Kartofler, klar kl. 18.00', url: '#madplan/dag/2026-12-09/opskrift/r1', tag: 'cook-2026-12-09' })
    expect(kinds(i, '2026-12-09T17:55')).toEqual(['cook:2026-12-09', 'cook:2026-12-09'])
    expect(kinds(i, '2026-12-09T18:00')).toEqual([])
  })
  it('follows the household dinner time', () => {
    expect(kinds(input({ people: [{ ...signe, dinner_time: '18:30' }], dinners: [timed] }), '2026-12-09T17:30')).toEqual(['cook:2026-12-09'])
  })
  it('needs a ready plan, a time for the main and the kind switched on', () => {
    expect(kinds(input({ dinners: [{ ...timed, status: 'draft' }] }), '2026-12-09T17:05')).toEqual([])
    expect(kinds(input({ dinners: [laks] }), '2026-12-09T17:05')).toEqual([])
    expect(kinds(input({ dinners: [timed], people: [{ ...signe, off: ['cook'] }] }), '2026-12-09T17:05')).toEqual([])
  })
  it('uses Copenhagen summer time', () => {
    const summer = { ...timed, date: '2027-07-01' }
    expect(dueReminders(input({ dinners: [summer] }), new Date('2027-07-01T14:55:00Z'))).toEqual([])
    expect(dueReminders(input({ dinners: [summer] }), new Date('2027-07-01T15:00:00Z')).map((r) => r.kind)).toEqual(['cook'])
  })
})

describe('prep', () => {
  const dough: Dinner = { ...laks, dishes: [{ id: 'r2', name: 'Pizza', side: false, pre_prep_minutes: 60, pre_prep_note: 'Lad dejen hæve i ca. 1 time' }] }
  const beans: Dinner = { ...laks, dishes: [{ id: 'r3', name: 'Chana masala', side: false, pre_prep_minutes: 1200, pre_prep_note: 'Udblød kikærterne.' }] }
  it('reminds the same day before dinner, never after dinner time', () => {
    const [r] = dueReminders(input({ dinners: [dough] }), cph('2026-12-09T17:00'))
    expect(r).toMatchObject({ kind: 'prep', ref: '2026-12-09/r2', title: 'I aften: Pizza', body: 'Lad dejen hæve i ca. 1 time', url: '#madplan/dag/2026-12-09/opskrift/r2' })
    expect(kinds(input({ dinners: [dough] }), '2026-12-09T18:00')).toEqual([])
  })
  it('says I morgen the evening before', () => {
    const [r] = dueReminders(input({ dinners: [beans] }), cph('2026-12-08T20:10'))
    expect(r).toMatchObject({ title: 'I morgen: Chana masala', body: 'Udblød kikærterne.' })
  })
  it('opens the dish that needs it, also a side', () => {
    const side: Dinner = { ...laks, dishes: [...laks.dishes, { ...beans.dishes[0], side: true }] }
    expect(dueReminders(input({ dinners: [side] }), cph('2026-12-08T20:10'))[0].url).toBe('#madplan/dag/2026-12-09/opskrift/r3')
  })
  it('names the weekday further ahead', () => {
    const two: Dinner = { ...beans, dishes: [{ ...beans.dishes[0], pre_prep_minutes: 2880 }] }
    expect(dueReminders(input({ dinners: [two] }), cph('2026-12-07T20:10'))[0].title).toBe('Ons 9.: Chana masala')
  })
  it('names the dried weight to soak for the household', () => {
    const note = 'Udblød ca. {g} tørrede kikærter i køleskabet i 10-12 timer.'
    const soak = [{ line_index: 1, soaked: true, dried_grams: 100, note }]
    const burger: Dinner = { ...beans, servings: 3, dishes: [{ ...beans.dishes[0], servings: '2', soak }] }
    expect(dueReminders(input({ dinners: [burger] }), cph('2026-12-08T20:10'))[0].body).toBe('Udblød ca. 150 g tørrede kikærter i køleskabet i 10-12 timer.')
    const unweighed: Dinner = { ...burger, dishes: [{ ...burger.dishes[0], soak: [{ ...soak[0], dried_grams: null }] }] }
    expect(dueReminders(input({ dinners: [unweighed] }), cph('2026-12-08T20:10'))[0].body).toBe('Udblød kikærterne.')
  })
})

describe('made ahead', () => {
  const vitello: Dish = { id: 'r4', name: 'Vitello tonnato', side: false, pre_prep_minutes: null, pre_prep_note: null, post_prep_minutes: 180, post_prep_note: 'Steg kødet, og stil det tildækket på køl.', prep_minutes: 55, passive_minutes: 20 }
  const pozole: Dish = { id: 'r5', name: 'Pozole', side: false, pre_prep_minutes: null, pre_prep_note: null, post_prep_minutes: 720, post_prep_note: 'Lav gryderetten, og stil den på køl.', prep_minutes: 60, passive_minutes: 100 }
  const kartofler: Dish = { id: 's1', name: 'Kartofler', side: true, pre_prep_minutes: null, pre_prep_note: null, prep_minutes: 5, passive_minutes: 20 }
  const cooks = { ...signe, off: [] }
  it('reminds when to cook it: its cooking ends as its wait begins', () => {
    const i = input({ people: [cooks], dinners: [{ ...laks, dishes: [vitello] }] })
    expect(kinds(i, '2026-12-09T13:25')).toEqual([])
    const [r] = dueReminders(i, cph('2026-12-09T13:30'))
    expect(r).toMatchObject({ kind: 'prep', ref: '2026-12-09/r4/made', title: 'I aften: Vitello tonnato', body: 'Steg kødet, og stil det tildækket på køl.', tag: 'made-2026-12-09-r4' })
  })
  it('never says to start cooking a dish that is already made', () => {
    const i = input({ people: [cooks], dinners: [{ ...laks, dishes: [vitello] }] })
    for (const at of ['16:40', '16:45', '17:00', '17:55']) expect(kinds(i, `2026-12-09T${at}`)).toEqual([])
  })
  it('makes an overnight dish the evening before, and leaves dinner day quiet', () => {
    const i = input({ people: [cooks], dinners: [{ ...laks, dishes: [pozole] }] })
    expect(dueReminders(i, cph('2026-12-08T20:00'))[0]).toMatchObject({ title: 'I morgen: Pozole', body: 'Lav gryderetten, og stil den på køl.' })
    expect(kinds(i, '2026-12-09T15:20')).toEqual([])
  })
  it('lets a side cooked at dinner set the cooking start', () => {
    const i = input({ people: [cooks], dinners: [{ ...laks, dishes: [vitello, kartofler] }] })
    expect(dueReminders(i, cph('2026-12-09T17:35')).find((r) => r.kind === 'cook')).toMatchObject({ body: 'Vitello tonnato og Kartofler, klar kl. 18.00' })
  })
  it('falls back to a plain body without a note', () => {
    const [r] = dueReminders(input({ dinners: [{ ...laks, dishes: [{ ...vitello, post_prep_note: null }] }] }), cph('2026-12-09T13:30'))
    expect(r.body).toBe('Laves i forvejen.')
  })
  it('reminds of a wait before the cooking ahead of the cooking itself', () => {
    const both: Dish = { ...vitello, pre_prep_minutes: 60, pre_prep_note: 'Mariner kødet.' }
    const i = input({ dinners: [{ ...laks, dishes: [both] }] })
    expect(dueReminders(i, cph('2026-12-09T12:30')).map((r) => [r.ref, r.body])).toEqual([['2026-12-09/r4', 'Mariner kødet.']])
    expect(kinds(i, '2026-12-09T13:30')).toEqual(['prep:2026-12-09/r4', 'prep:2026-12-09/r4/made'])
  })
  it('counts no cooking at dinner time for it', () => {
    expect(cookMinutes([vitello])).toBeNull()
    expect(cookMinutes([vitello, kartofler])).toBe(25)
    expect(cookMinutes([{ ...kartofler, side: false, prep_minutes: 30, passive_minutes: 0 }, { ...vitello, side: true }])).toBe(30)
  })
})

describe('rating', () => {
  const dinner = { ...laks, dishes: [...laks.dishes, { id: 's1', name: 'Kartofler', side: true, pre_prep_minutes: null, pre_prep_note: null }] }
  it('asks each person two hours after dinner time', () => {
    const i = input({ people: [signe, mette], dinners: [dinner] })
    expect(kinds(i, '2026-12-09T19:55')).toEqual([])
    const due = dueReminders(i, cph('2026-12-09T20:00'))
    expect(due.map((r) => r.user_id)).toEqual(['u1', 'u2'])
    expect(due[0]).toMatchObject({ kind: 'rating', title: 'Bedøm aftensmaden', body: 'Ovnbagt laks og Kartofler', url: '#madplan/dag/2026-12-09/bedoem' })
  })
  it('skips people who rated or skipped', () => {
    const i = input({ people: [signe, mette], dinners: [{ ...dinner, done: ['u2'] }] })
    expect(dueReminders(i, cph('2026-12-09T20:00')).map((r) => r.user_id)).toEqual(['u1'])
  })
  it('follows the household dinner time', () => {
    expect(kinds(input({ people: [{ ...signe, dinner_time: '17:30' }], dinners: [dinner] }), '2026-12-09T19:30')).toEqual(['rating:2026-12-09'])
  })
})

describe('plan start', () => {
  const plan = { plan_id: 'p1', household_id: 'h1', first: '2026-12-09', last: '2026-12-15', dinners: 7, rows: 18, checked: false }
  it('reminds at 18:00 the day before the first dinner', () => {
    expect(kinds(input({ plans: [plan] }), '2026-12-08T17:55')).toEqual([])
    expect(dueReminders(input({ plans: [plan] }), cph('2026-12-08T18:00'))[0]).toMatchObject({ kind: 'start', title: 'I morgen starter madplanen', body: '18 varer på listen.', url: '#madplan/dag/2026-12-09' })
  })
  it('stays quiet once something is bought', () => {
    expect(kinds(input({ plans: [{ ...plan, checked: true }] }), '2026-12-08T18:00')).toEqual([])
  })
})

describe('plan changes', () => {
  const change = { user_id: 'u1', plan_id: 'p1', first: '2026-12-09', last: '2026-12-15', dinners: 7, updated_at: '2026-12-08T10:00:00.000Z', by: 'Mette', told: false }
  it('waits for ten quiet minutes', () => {
    expect(dueReminders(input({ plan_changes: [change] }), new Date('2026-12-08T10:09:00Z'))).toEqual([])
    expect(dueReminders(input({ plan_changes: [change] }), new Date('2026-12-08T10:10:00Z'))[0]).toMatchObject({
      kind: 'plan',
      title: 'Mette lavede en madplan',
      body: '9.-15. dec., 7 middage',
      upto: change.updated_at,
      url: '#madplan/dag/2026-12-09',
    })
  })
  it('says ændrede after the first push about the plan', () => {
    expect(dueReminders(input({ plan_changes: [{ ...change, told: true }] }), new Date('2026-12-08T11:00:00Z'))[0].title).toBe('Mette ændrede madplanen')
  })
  it('can be switched off', () => {
    expect(dueReminders(input({ people: [{ ...signe, off: ['plan'] }], plan_changes: [change] }), new Date('2026-12-08T11:00:00Z'))).toEqual([])
  })
})

describe('list changes', () => {
  const change = { user_id: 'u1', list_id: 'l1', list_name: 'Indkøb', n: 3, last_at: '2026-12-08T10:00:00.000Z', adders: ['Mette'], items: ['Mælk', 'Brød', 'Æg'] }
  const at = new Date('2026-12-08T10:10:00Z')
  it('bundles additions after ten quiet minutes', () => {
    expect(dueReminders(input({ list_changes: [change] }), new Date('2026-12-08T10:05:00Z'))).toEqual([])
    expect(dueReminders(input({ list_changes: [change] }), at)[0]).toMatchObject({
      kind: 'list',
      ref: 'l1/2026-12-08T10:00:00.000Z',
      title: 'Mette tilføjede 3 varer til Indkøb',
      body: 'Mælk, Brød, Æg',
      url: '#lister/l1',
    })
  })
  it('names a single item', () => {
    expect(dueReminders(input({ list_changes: [{ ...change, n: 1, items: ['Mælk'] }] }), at)[0]).toMatchObject({ title: 'Mette tilføjede mælk til Indkøb', body: undefined })
  })
  it('names everyone who added', () => {
    expect(dueReminders(input({ list_changes: [{ ...change, n: 5, adders: ['Mette', 'Jens'] }] }), at)[0]).toMatchObject({ title: 'Mette og Jens tilføjede 5 varer til Indkøb', body: 'Mælk, Brød, Æg …' })
  })
})

describe('bundle', () => {
  it('merges reminders for the same dinner into one notification', () => {
    const url = '#madplan/2026-12-08'
    const out = bundle([
      { user_id: 'u1', kind: 'thaw', ref: '2026-12-08', title: 'I morgen: Laks', body: 'Tø laks op.', url, tag: 'thaw-2026-12-08' },
      { user_id: 'u1', kind: 'prep', ref: '2026-12-08/r2', title: 'I morgen: Spinat', body: 'Udblød kikærterne i vand.', url, tag: 'prep-2026-12-08-r2' },
      { user_id: 'u2', kind: 'thaw', ref: '2026-12-08', title: 'I morgen: Laks', body: 'Tø laks op.', url, tag: 'thaw-2026-12-08' },
    ])
    expect(out.map((x) => [x.user_id, x.title, x.body])).toEqual([
      ['u1', 'I morgen: Laks', 'Tø laks op.\nUdblød kikærterne i vand.'],
      ['u2', 'I morgen: Laks', 'Tø laks op.'],
    ])
  })
})

describe('dueReminders on many lines', () => {
  it('groups ingredient lines by plan in linear time', () => {
    const lines = Array.from({ length: 60_000 }, (_, i) => ({ plan_id: 'p', recipe_id: 'r', raw: `ing${i % 15}`, name: `ing${i % 15}`, label: null })) as unknown as ThawLine[]
    const input = { people: [], subscriptions: [], dinners: [], plans: [], plan_changes: [], list_changes: [], lines } as unknown as Input
    const t = performance.now()
    dueReminders(input, new Date())
    expect(performance.now() - t).toBeLessThan(1000)
  })
})
