import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { dueReminders, prepAt, type Dinner, type Input, type Person, type ThawLine } from '../supabase/functions/send-reminders/reminders'
import { addDays, dayNo, MINUTES_PER_DAY } from './dates'
import { PrepChips } from './PrepChip'
import { momentLabel, prepChips, prepRows, thawAt } from './prepTime'

// December is UTC+1 in Copenhagen.
const cph = (local: string) => new Date(`${local}+01:00`)
const NOW = cph('2026-12-09T12:00')
const TODAY = '2026-12-09'
const pad = (n: number) => String(n).padStart(2, '0')
const asDate = (m: number) => {
  const day = Math.floor(m / MINUTES_PER_DAY)
  const t = m - day * MINUTES_PER_DAY
  return cph(`${addDays('1970-01-01', day)}T${pad(Math.floor(t / 60))}:${pad(t % 60)}`)
}

type Case = { what: 'thaw' | number; days: number; label: string; late: boolean }
const CASES: Case[] = [
  { what: 'thaw', days: 0, label: 'I går kl. 20', late: true },
  { what: 60, days: 0, label: 'Kl. 17', late: false },
  { what: 240, days: 0, label: 'Kl. 14', late: false },
  { what: 479, days: 0, label: 'Kl. 10', late: true },
  { what: 480, days: 0, label: 'I går kl. 20', late: true },
  { what: 600, days: 0, label: 'I går kl. 20', late: true },
  { what: 1200, days: 0, label: 'I går kl. 20', late: true },
  { what: 1800, days: 0, label: 'Man 7. kl. 20', late: true },
  { what: 'thaw', days: 1, label: 'I aften kl. 20', late: false },
  { what: 60, days: 1, label: 'Kl. 17', late: false },
  { what: 240, days: 1, label: 'Kl. 14', late: false },
  { what: 479, days: 1, label: 'Kl. 10', late: false },
  { what: 480, days: 1, label: 'I aften kl. 20', late: false },
  { what: 600, days: 1, label: 'I aften kl. 20', late: false },
  { what: 1200, days: 1, label: 'I aften kl. 20', late: false },
  { what: 1800, days: 1, label: 'I går kl. 20', late: true },
  { what: 'thaw', days: 3, label: 'Fre 11. kl. 20', late: false },
  { what: 60, days: 3, label: 'Kl. 17', late: false },
  { what: 240, days: 3, label: 'Kl. 14', late: false },
  { what: 479, days: 3, label: 'Kl. 10', late: false },
  { what: 480, days: 3, label: 'Fre 11. kl. 20', late: false },
  { what: 600, days: 3, label: 'Fre 11. kl. 20', late: false },
  { what: 1200, days: 3, label: 'Fre 11. kl. 20', late: false },
  { what: 1800, days: 3, label: 'I morgen kl. 20', late: false },
]

const person: Person = { user_id: 'u1', household_id: 'h1', name: 'Signe', off: [], dinner_time: '18:00', frozen_fish: true }
const lines: ThawLine[] = [{ plan_id: 'p1', recipe_id: 'r1', dish: 'Bagt laks', raw: '4 laksefileter', name: 'laks', label: 'laks', sold_frozen: true }]

function reminderInput(c: Case, date: string): Input {
  const pre = c.what === 'thaw' ? null : c.what
  const dinner: Dinner = { household_id: 'h1', plan_id: 'p1', status: 'locked', date, done: ['u1'], dishes: [{ id: 'r1', name: 'Bagt laks', side: false, pre_prep_minutes: pre, pre_prep_note: null }] }
  return { people: [person], subscriptions: [], dinners: [dinner], plans: [], plan_changes: [], list_changes: [], lines: c.what === 'thaw' ? lines : [] }
}

describe('prep and thaw chips follow the reminders', () => {
  for (const c of CASES) {
    const date = addDays(TODAY, c.days)
    it(`${c.what === 'thaw' ? 'thaw' : `prep ${c.what} min`}, dinner ${date} 18:00: ${c.label}`, () => {
      const [chip] = prepChips({ date, dinnerTime: '18:00', now: NOW, cook: 0, prePrep: c.what === 'thaw' ? null : c.what, thaw: c.what === 'thaw' ? ['laks'] : null })
      expect(chip.label).toBe(c.label)
      expect(chip.late).toBe(c.late)
      const moment = c.what === 'thaw' ? thawAt(date) : prepAt(date, c.what, '18:00', 0)
      const kind = c.what === 'thaw' ? 'thaw' : 'prep'
      const fired = (at: Date) => dueReminders(reminderInput(c, date), at).some((r) => r.kind === kind)
      expect(fired(asDate(moment - 1))).toBe(false)
      expect(fired(asDate(moment))).toBe(true)
    })
  }

  it('counts the cooking time back from dinner, like the reminder', () => {
    const [chip] = prepChips({ date: TODAY, dinnerTime: '18:00', now: NOW, cook: 40, prePrep: 60 })
    expect(chip.label).toBe('Kl. 16')
  })

  it('starts a 10-hour soak the evening before', () => {
    const [chip] = prepChips({ date: '2026-12-10', dinnerTime: '18:00', now: NOW, cook: 30, prePrep: 600 })
    expect(chip.text).toBe('Forbered fra i aften kl. 20')
  })

  it('starts a wait just under 8 hours the same day, cooking counted', () => {
    const [chip] = prepChips({ date: '2026-12-10', dinnerTime: '18:00', now: NOW, cook: 30, prePrep: 479 })
    expect(chip.text).toBe('Forbered fra kl. 9.30')
  })

  it('says the full sentence the reminder says', () => {
    const [thaw, prep] = prepChips({ date: TODAY, dinnerTime: '18:00', now: NOW, cook: 0, prePrep: 60, thaw: ['laks'] })
    expect(thaw.text).toBe('Tø laks op fra i går kl. 20')
    expect(prep.text).toBe('Forbered fra kl. 17')
  })

  it('names days further off by weekday', () => {
    expect(momentLabel(dayNo('2026-12-07') * MINUTES_PER_DAY + 20 * 60, '2026-12-09', NOW)).toBe('Man 7. kl. 20')
    expect(momentLabel(dayNo('2026-12-09') * MINUTES_PER_DAY + 16 * 60 + 30, '2026-12-09', NOW)).toBe('Kl. 16.30')
  })

  it('is not late once dinner is over', () => {
    const [chip] = prepChips({ date: TODAY, dinnerTime: '18:00', now: cph('2026-12-09T19:00'), cook: 0, prePrep: 60 })
    expect(chip.late).toBe(false)
  })
})

describe('a dish that needs thawing and pre-prep', () => {
  const both = prepChips({ date: addDays(TODAY, 1), dinnerTime: '18:00', now: NOW, cook: 0, prePrep: 240, thaw: ['laks'] })

  it('shows two chips, the earliest first, each with its own icon and sentence', () => {
    const html = renderToStaticMarkup(<PrepChips preps={both} />)
    const chips = [...html.matchAll(/<span class="prep-chip ([a-z ]+)" role="img" title="([^"]+)" aria-label="([^"]+)"><svg[^>]*>(.*?)<\/svg>([^<]+)<\/span>/g)]
    expect(chips.map((m) => [m[1], m[2], m[5]])).toEqual([
      ['thaw', 'Tø laks op fra i aften kl. 20', 'Tø op i aften kl. 20'],
      ['prep', 'Forbered fra kl. 14', 'Forbered kl. 14'],
    ])
    expect(chips[0][4]).not.toBe(chips[1][4])
    expect(html.startsWith('<span class="prep-chips">')).toBe(true)
  })

  it('lists both in the recipe banner, in the same order and timing', () => {
    expect(prepRows({ pre_prep_minutes: 240, pre_prep_note: 'Mariner laksen.' }, ['laks'], both)).toEqual([
      { kind: 'thaw', heading: 'I aften kl. 20', note: 'Tø laks op i køleskabet.', late: false },
      { kind: 'prep', heading: 'Kl. 14', note: 'Mariner laksen.', late: false },
    ])
  })

  it('puts the earlier start first in the banner', () => {
    const overnight = prepChips({ date: addDays(TODAY, 3), dinnerTime: '18:00', now: NOW, cook: 0, prePrep: 2880, thaw: ['laks'] })
    expect(prepRows({ pre_prep_minutes: 2880, pre_prep_note: null }, ['laks'], overnight).map((r) => [r.kind, r.heading, r.note])).toEqual([
      ['prep', 'I morgen kl. 20', 'Kræver forberedelse.'],
      ['thaw', 'Fre 11. kl. 20', 'Tø laks op i køleskabet.'],
    ])
  })

  it('shows one chip on its own when only one applies', () => {
    expect(prepChips({ date: TODAY, dinnerTime: '18:00', now: NOW, cook: 0, thaw: ['laks'] }).map((p) => p.kind)).toEqual(['thaw'])
    expect(prepChips({ date: TODAY, dinnerTime: '18:00', now: NOW, cook: 0 })).toEqual([])
  })
})

describe('a dish made ahead', () => {
  it('says when to make it, its cooking ending as its wait begins', () => {
    const [chip] = prepChips({ date: TODAY, dinnerTime: '18:00', now: cph('2026-12-09T09:00'), cook: 0, own: 75, postPrep: 180 })
    expect(chip).toMatchObject({ kind: 'made', label: 'Kl. 13.30', text: 'Lav retten fra kl. 13.30' })
    expect(renderToStaticMarkup(<PrepChips preps={[chip]} />)).toContain('Lav kl. 13.30')
  })

  it('puts a wait before the cooking ahead of the cooking', () => {
    const chips = prepChips({ date: TODAY, dinnerTime: '18:00', now: cph('2026-12-09T09:00'), cook: 0, own: 75, prePrep: 60, postPrep: 180 })
    expect(chips.map((c) => [c.kind, c.label])).toEqual([['prep', 'Kl. 12.30'], ['made', 'Kl. 13.30']])
  })

  it('heads the recipe with how far ahead of dinner to start, cooking included', () => {
    const detail = { pre_prep_minutes: null, pre_prep_note: null, post_prep_minutes: 180, post_prep_note: 'Steg kødet, og stil det tildækket på køl.', prep_minutes: 55, passive_minutes: 20 }
    expect(prepRows(detail)).toEqual([{ kind: 'made', heading: '4,5 timer før', note: 'Steg kødet, og stil det tildækket på køl.' }])
    expect(prepRows({ ...detail, post_prep_minutes: 720, post_prep_note: null })).toEqual([{ kind: 'made', heading: 'Dagen før', note: 'Laves i forvejen.' }])
    expect(prepRows({ pre_prep_minutes: 60, pre_prep_note: 'Mariner kyllingen.', prep_minutes: 40 })[0].heading).toBe('2 timer før')
  })
})
