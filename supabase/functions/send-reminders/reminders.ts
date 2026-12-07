import { frozenKeys, thawRecipes, type FishLine } from '../_shared/frozen.ts'

export const kinds = ['thaw', 'prep', 'cook', 'start', 'plan', 'rating', 'list'] as const
export type Kind = (typeof kinds)[number]
/** Kinds people opt into; everyone starts with these switched off. */
export const defaultOff: Kind[] = ['cook']

export type Person = { user_id: string; household_id: string; name: string; off: string[]; dinner_time: string; frozen_fish: boolean }
export type Subscription = { user_id: string; endpoint: string; p256dh: string; auth: string }
export type Dish = {
  id: string
  name: string
  side: boolean
  pre_prep_minutes: number | null
  pre_prep_note: string | null
  prep_minutes?: number | null
  cook_minutes?: number | null
  passive_minutes?: number | null
}
/** `done` holds the people who rated every dish of the dinner or skipped rating it. */
export type Dinner = { household_id: string; plan_id: string; status: 'draft' | 'locked'; date: string; dishes: Dish[]; done: string[] }
/** `rows` counts the plan's list rows still to buy; `checked` is true once any of them is bought. */
export type PlanInfo = { plan_id: string; household_id: string; first: string; last: string; dinners: number; rows: number; checked: boolean }
/** A ready plan someone else changed after the person last heard about it; `told` is true when the person already got a push about this plan. */
export type PlanChange = { user_id: string; plan_id: string; first: string; last: string; dinners: number; updated_at: string; by: string; told: boolean }
/** Items others added to a shared list after the person last heard about that list. */
export type ListChange = { user_id: string; list_id: string; list_name: string; n: number; last_at: string; adders: string[]; items: string[] }
export type ThawLine = FishLine & { plan_id: string; dish: string; label: string | null }

export type Input = {
  people: Person[]
  subscriptions: Subscription[]
  dinners: Dinner[]
  plans: PlanInfo[]
  plan_changes: PlanChange[]
  list_changes: ListChange[]
  lines: ThawLine[]
}

export type Reminder = { user_id: string; kind: Kind; ref: string; upto?: string; title: string; body?: string; url: string; tag: string }

const day = 1440
export const grace = 180
export const quiet = 10
const thawAt = 20 * 60
const startAt = 18 * 60
export const ratingDelay = 120
export const cookStep = 5

const toDate = (date: string) => new Date(`${date}T00:00:00Z`)
export const dayNo = (date: string) => Math.round(toDate(date).getTime() / 864e5)
export const addDays = (date: string, n: number) => new Date(toDate(date).getTime() + n * 864e5).toISOString().slice(0, 10)
export const minutesOf = (time: string) => {
  const [h, m] = time.split(':').map(Number)
  return h * 60 + (m || 0)
}

const copenhagen = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

/** Minutes since 1970-01-01 00:00 on Copenhagen wall clocks, where every household lives. */
export function localMinutes(now: Date): number {
  const p = Object.fromEntries(copenhagen.formatToParts(now).map((x) => [x.type, x.value]))
  return dayNo(`${p.year}-${p.month}-${p.day}`) * day + Number(p.hour) * 60 + Number(p.minute)
}

const at = (date: string, minute: number) => dayNo(date) * day + minute

const weekdays = ['søn', 'man', 'tir', 'ons', 'tor', 'fre', 'lør']
const months = ['jan.', 'feb.', 'mar.', 'apr.', 'maj', 'jun.', 'jul.', 'aug.', 'sep.', 'okt.', 'nov.', 'dec.']
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1)
const dom = (date: string) => toDate(date).getUTCDate()

export function rangeLabel(first: string, last: string): string {
  const m = (d: string) => toDate(d).getUTCMonth()
  if (first === last) return `${dom(first)}. ${months[m(first)]}`
  const same = m(first) === m(last) && first.slice(0, 4) === last.slice(0, 4)
  return `${dom(first)}.${same ? '' : ` ${months[m(first)]}`}-${dom(last)}. ${months[m(last)]}`
}

/** "I aften", "I morgen", or "Fre 11." for a dinner on `date`, said on `said`. */
export function whenLabel(date: string, said: string): string {
  const d = dayNo(date) - dayNo(said)
  if (d <= 0) return 'I aften'
  if (d === 1) return 'I morgen'
  return `${cap(weekdays[toDate(date).getUTCDay()])} ${dom(date)}.`
}

const listText = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} og ${xs[xs.length - 1]}`)
const dayOf = (minute: number) => new Date(Math.floor(minute / day) * 864e5).toISOString().slice(0, 10)

/** Minutes from starting to cook until the dish is on the table, pre-prep not included. */
export const totalMinutes = (x: Dish) => (x.prep_minutes ?? 0) + (x.cook_minutes ?? 0) + (x.passive_minutes ?? 0)

/** The side is cooked alongside the main, so the longer of the two sets the time. Null when the main has no time. */
export function cookMinutes(dishes: Dish[]): number | null {
  const main = dishes.find((x) => !x.side)
  const total = main ? totalMinutes(main) : 0
  if (total <= 0) return null
  return Math.max(total, ...dishes.filter((x) => x.side).map(totalMinutes))
}

/** When to start cooking: counted back from dinner time and rounded down to `cookStep` minutes. */
export const cookAt = (date: string, minutes: number, dinnerTime: string) => at(date, Math.floor((minutesOf(dinnerTime) - minutes) / cookStep) * cookStep)

/**
 * When to remind about a recipe's pre-prep: 12 hours or more ahead means the evening before at 20:00,
 * whole days ahead mean 20:00 that many days before, and anything shorter is the same day, counted back
 * from when cooking starts and rounded down to the half hour.
 */
export function prepAt(date: string, minutes: number, dinnerTime: string, cook = 0): number {
  if (minutes >= day) return at(addDays(date, -Math.max(1, Math.round(minutes / day))), thawAt)
  if (minutes >= 720) return at(addDays(date, -1), thawAt)
  return at(date, Math.floor((minutesOf(dinnerTime) - cook - minutes) / 30) * 30)
}

const due = (when: number, now: number, until = Infinity) => when <= now && now < when + grace && now < until
const settled = (iso: string, now: Date) => Date.parse(iso) <= now.getTime() - quiet * 60_000

function thawFish(lines: ThawLine[]): Map<string, Map<string, string[]>> {
  const byPlan = new Map<string, ThawLine[]>()
  for (const l of lines) byPlan.set(l.plan_id, [...(byPlan.get(l.plan_id) ?? []), l])
  const out = new Map<string, Map<string, string[]>>()
  for (const [plan, ls] of byPlan) {
    const dish = new Map(ls.map((l) => [l.recipe_id, l.dish]))
    const keys = frozenKeys(ls, (id) => dish.get(id) ?? '')
    const recipes = thawRecipes(ls, keys)
    const fish = new Map<string, string[]>()
    for (const l of ls) {
      if (!recipes.has(l.recipe_id) || !l.name || !keys.has(l.name)) continue
      const label = (l.label ?? l.name).toLowerCase()
      const seen = fish.get(l.recipe_id) ?? []
      if (!seen.includes(label)) fish.set(l.recipe_id, [...seen, label])
    }
    out.set(plan, fish)
  }
  return out
}

const dishNames = (d: Dinner) => listText(d.dishes.map((x) => x.name))
const mainName = (d: Dinner) => (d.dishes.find((x) => !x.side) ?? d.dishes[0])?.name ?? 'Aftensmad'

export function dueReminders(input: Input, now: Date): Reminder[] {
  const t = localMinutes(now)
  const out: Reminder[] = []
  const fishByPlan = thawFish(input.lines)

  for (const p of input.people) {
    const on = (k: Kind) => !p.off.includes(k)
    const home = input.dinners.filter((d) => d.household_id === p.household_id)

    for (const d of home) {
      const url = `#madplan/${d.date}`
      if (d.status === 'locked' && on('thaw') && p.frozen_fish && due(at(addDays(d.date, -1), thawAt), t)) {
        const fish = fishByPlan.get(d.plan_id)
        const names = [...new Set(d.dishes.flatMap((x) => fish?.get(x.id) ?? []))]
        if (names.length) out.push({ user_id: p.user_id, kind: 'thaw', ref: d.date, title: `I morgen: ${mainName(d)}`, body: `Tø ${listText(names)} op.`, url, tag: `thaw-${d.date}` })
      }
      const cook = cookMinutes(d.dishes)
      const dinnerAt = at(d.date, minutesOf(p.dinner_time))
      if (d.status === 'locked' && on('prep')) {
        for (const x of d.dishes) {
          if (!x.pre_prep_minutes || x.pre_prep_minutes <= 0) continue
          const when = prepAt(d.date, x.pre_prep_minutes, p.dinner_time, cook ?? 0)
          if (!due(when, t, dinnerAt)) continue
          out.push({
            user_id: p.user_id,
            kind: 'prep',
            ref: `${d.date}/${x.id}`,
            title: `${whenLabel(d.date, dayOf(when))}: ${x.name}`,
            body: x.pre_prep_note?.trim() || 'Kræver forberedelse.',
            url,
            tag: `prep-${d.date}-${x.id}`,
          })
        }
      }
      if (d.status === 'locked' && on('cook') && cook && due(cookAt(d.date, cook, p.dinner_time), t, dinnerAt)) {
        out.push({
          user_id: p.user_id,
          kind: 'cook',
          ref: d.date,
          title: 'Start madlavningen',
          body: `${dishNames(d)}, klar kl. ${p.dinner_time.replace(':', '.')}`,
          url,
          tag: `cook-${d.date}`,
        })
      }
      if (on('rating') && !d.done.includes(p.user_id) && due(at(d.date, minutesOf(p.dinner_time) + ratingDelay), t)) {
        out.push({ user_id: p.user_id, kind: 'rating', ref: d.date, title: 'Bedøm aftensmaden', body: dishNames(d), url, tag: `rating-${d.date}` })
      }
    }

    if (on('start')) {
      for (const plan of input.plans) {
        if (plan.household_id !== p.household_id || plan.checked || !due(at(addDays(plan.first, -1), startAt), t)) continue
        out.push({
          user_id: p.user_id,
          kind: 'start',
          ref: `${plan.plan_id}/${plan.first}`,
          title: 'I morgen starter madplanen',
          body: plan.rows ? `${plan.rows} ${plan.rows === 1 ? 'vare' : 'varer'} på listen.` : undefined,
          url: `#madplan/${plan.first}`,
          tag: `start-${plan.plan_id}`,
        })
      }
    }

    if (on('plan')) {
      for (const c of input.plan_changes) {
        if (c.user_id !== p.user_id || !settled(c.updated_at, now)) continue
        out.push({
          user_id: p.user_id,
          kind: 'plan',
          ref: `${c.plan_id}/${c.updated_at}`,
          upto: c.updated_at,
          title: c.told ? `${c.by} ændrede madplanen` : `${c.by} lavede en madplan`,
          body: `${rangeLabel(c.first, c.last)}, ${c.dinners} ${c.dinners === 1 ? 'middag' : 'middage'}`,
          url: `#madplan/${c.first}`,
          tag: `plan-${c.plan_id}`,
        })
      }
    }

    if (on('list')) {
      for (const c of input.list_changes) {
        if (c.user_id !== p.user_id || c.n < 1 || !settled(c.last_at, now)) continue
        const what = c.n === 1 && c.items[0] ? lower(c.items[0]) : `${c.n} varer`
        out.push({
          user_id: p.user_id,
          kind: 'list',
          ref: `${c.list_id}/${c.last_at}`,
          upto: c.last_at,
          title: `${listText(c.adders)} tilføjede ${what} til ${c.list_name}`,
          body: c.n > 1 ? `${c.items.slice(0, 3).join(', ')}${c.n > 3 ? ' …' : ''}` : undefined,
          url: `#lister/${c.list_id}`,
          tag: `list-${c.list_id}`,
        })
      }
    }
  }
  return out
}

/** Reminders for the same dinner that fall due together arrive as one notification. */
export function bundles(reminders: Reminder[]): Reminder[][] {
  const groups = new Map<string, Reminder[]>()
  for (const x of reminders) {
    const k = `${x.user_id}|${x.url}`
    groups.set(k, [...(groups.get(k) ?? []), x])
  }
  return [...groups.values()]
}

export const merge = (g: Reminder[]): Reminder => (g.length === 1 ? g[0] : { ...g[0], body: g.map((x) => x.body).filter(Boolean).join('\n') })

export const bundle = (reminders: Reminder[]): Reminder[] => bundles(reminders).map(merge)
