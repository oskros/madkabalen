import { thawNames, type FishLine } from '../_shared/frozen.ts'
import { addDays, copenhagenNow, daysBetween, dayNo, fromDayNo, MINUTES_PER_DAY as day, rangeLabel, relativeHeading } from '../_shared/dates.ts'
import { count, listText } from '../_shared/text.ts'
import { dayHash } from '../_shared/links.ts'
import { servingsFactor, soakNote, type SoakLine } from '../_shared/soak.ts'

export const KINDS = ['thaw', 'prep', 'cook', 'start', 'plan', 'rating', 'list', 'owner', 'recipe'] as const
export type ReminderKind = (typeof KINDS)[number]
/** Kinds people opt into; everyone starts with these switched off. */
export const DEFAULT_OFF: ReminderKind[] = ['cook']

export type Person = { user_id: string; household_id: string; name: string; off: string[]; dinner_time: string; frozen_fish: boolean }
export type Subscription = { user_id: string; endpoint: string; p256dh: string; auth: string }
export type Dish = {
  id: string
  name: string
  side: boolean
  pre_prep_minutes: number | null
  pre_prep_note: string | null
  post_prep_minutes?: number | null
  post_prep_note?: string | null
  prep_minutes?: number | null
  cook_minutes?: number | null
  passive_minutes?: number | null
  /** The servings the recipe states, which its amounts are for. */
  servings?: string | null
  /** The lines of legumes it soaks, when its soak note came from the catalogue. */
  soak?: SoakLine[] | null
}
/**
 * `done` holds the people who rated every dish of the dinner or skipped rating it; `freezer` the meat and fish the household takes from its own freezer for the plan;
 * `servings` the household's portions, which the plan's amounts are for.
 */
export type Dinner = { household_id: string; plan_id: string; status: 'draft' | 'locked'; date: string; dishes: Dish[]; done: string[]; freezer?: string[]; servings?: number }
/** `rows` counts the plan's list rows still to buy; `checked` is true once any of them is bought. */
export type PlanInfo = { plan_id: string; household_id: string; first: string; last: string; dinners: number; rows: number; checked: boolean }
/** A ready plan someone else changed after the person last heard about it; `told` is true when the person already got a push about this plan. */
export type PlanChange = { user_id: string; plan_id: string; first: string; last: string; dinners: number; updated_at: string; by: string; told: boolean }
/** Items others added to a shared list after the person last heard about that list. */
export type ListChange = { user_id: string; list_id: string; list_name: string; n: number; last_at: string; adders: string[]; items: string[] }
export type ThawLine = FishLine & { plan_id: string; label: string | null; thaw?: boolean }

export type Input = {
  people: Person[]
  subscriptions: Subscription[]
  dinners: Dinner[]
  plans: PlanInfo[]
  plan_changes: PlanChange[]
  list_changes: ListChange[]
  lines: ThawLine[]
}

export type Reminder = { user_id: string; kind: ReminderKind; ref: string; upto?: string; title: string; body?: string; url: string; tag: string }

export const GRACE = 180
export const QUIET = 10
export const THAW_AT = 20 * 60
export const START_AT = 18 * 60
/** A wait this long, such as a soak, is started the evening before rather than the same morning. */
export const OVERNIGHT_FROM = 8 * 60
export const RATING_DELAY = 120
export const COOK_STEP = 5

export const minutesOf = (time: string) => {
  const [h, m] = time.split(':').map(Number)
  return h * 60 + (m || 0)
}

/** Minutes since 1970-01-01 00:00 on Copenhagen wall clocks, where every household lives. */
export function localMinutes(now: Date): number {
  const { date, minutes } = copenhagenNow(now)
  return dayNo(date) * day + minutes
}

const at = (date: string, minute: number) => dayNo(date) * day + minute

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1)

/** "I aften", "I morgen", or "Fre 11." for a dinner on `date`, said on `said`. */
const whenLabel = (date: string, said: string) => (daysBetween(said, date) <= 0 ? 'I aften' : relativeHeading(date, said))

const dayOf = (minute: number) => fromDayNo(Math.floor(minute / day))

/** Minutes of cooking, from start until the dish is done; the waits before and after it are not included. */
export const totalMinutes = (x: Dish) => (x.prep_minutes ?? 0) + (x.cook_minutes ?? 0) + (x.passive_minutes ?? 0)

/** A dish with a wait after its cooking is made ahead: at dinner time it is only reheated or plated. */
export const madeAhead = (x: Pick<Dish, 'post_prep_minutes'>) => (x.post_prep_minutes ?? 0) > 0

/**
 * Minutes of cooking at dinner time. The side is cooked alongside the main, so the longer of the two sets the time.
 * A made-ahead dish is not cooked then. Null when the main has no time, or nothing is cooked at dinner time.
 */
export function cookMinutes(dishes: Dish[]): number | null {
  const main = dishes.find((x) => !x.side)
  const sides = dishes.filter((x) => x.side && !madeAhead(x)).map(totalMinutes)
  if (main && madeAhead(main)) {
    const side = Math.max(0, ...sides)
    return side > 0 ? side : null
  }
  const total = main ? totalMinutes(main) : 0
  if (total <= 0) return null
  return Math.max(total, ...sides)
}

/**
 * When to remind about a dish's waits, as minutes before dinner counted the way `prepAt` takes them. The wait before
 * the cooking ends when the cooking starts: with the dinner's cooking, or for a made-ahead dish its own cooking before
 * the wait after it. That wait starts when the dish is done.
 */
export function dishWaits(x: { pre_prep_minutes?: number | null; post_prep_minutes?: number | null; total: number }, cook: number) {
  const pre = x.pre_prep_minutes ?? 0
  const post = x.post_prep_minutes ?? 0
  return {
    pre: pre > 0 ? { minutes: pre + post, cook: post > 0 ? x.total : cook } : null,
    post: post > 0 ? { minutes: post, cook: x.total } : null,
  }
}

/** When to start cooking: counted back from dinner time and rounded down to `COOK_STEP` minutes. */
export const cookAt = (date: string, minutes: number, dinnerTime: string) => at(date, Math.floor((minutesOf(dinnerTime) - minutes) / COOK_STEP) * COOK_STEP)

/**
 * When to remind about a recipe's pre-prep: `OVERNIGHT_FROM` or more ahead means the evening before at 20:00,
 * a day or more means 20:00 that many days before, a part day counting as a whole one, and anything shorter is the same day, counted back
 * from when cooking starts and rounded down to the half hour.
 */
export function prepAt(date: string, minutes: number, dinnerTime: string, cook = 0): number {
  if (minutes >= day) return at(addDays(date, -Math.ceil(minutes / day)), THAW_AT)
  if (minutes >= OVERNIGHT_FROM) return at(addDays(date, -1), THAW_AT)
  return at(date, Math.floor((minutesOf(dinnerTime) - cook - minutes) / 30) * 30)
}

const due = (when: number, now: number, until = Infinity) => when <= now && now < when + GRACE && now < until
const settled = (iso: string, now: Date) => Date.parse(iso) <= now.getTime() - QUIET * 60_000

function byPlan(lines: ThawLine[]): Map<string, ThawLine[]> {
  const out = new Map<string, ThawLine[]>()
  for (const l of lines) {
    const list = out.get(l.plan_id)
    if (list) list.push(l)
    else out.set(l.plan_id, [l])
  }
  return out
}

function thawFor(d: Dinner, lines: ThawLine[], fish: boolean): string[] {
  const thaw = thawNames(lines, fish, new Set(d.freezer ?? []))
  return [...new Set(d.dishes.flatMap((x) => thaw.get(x.id) ?? []))]
}

const dishNames = (d: Dinner) => listText(d.dishes.map((x) => x.name))
const mainDish = (d: Dinner): Dish | undefined => d.dishes.find((x) => !x.side) ?? d.dishes[0]
const mainName = (d: Dinner) => mainDish(d)?.name ?? 'Aftensmad'
const mainId = (d: Dinner) => mainDish(d)?.id

export function dueReminders(input: Input, now: Date): Reminder[] {
  const t = localMinutes(now)
  const out: Reminder[] = []
  const linesOf = byPlan(input.lines)

  for (const p of input.people) {
    const on = (k: ReminderKind) => !p.off.includes(k)
    const home = input.dinners.filter((d) => d.household_id === p.household_id)

    for (const d of home) {
      if (d.status === 'locked' && on('thaw') && due(at(addDays(d.date, -1), THAW_AT), t)) {
        const names = thawFor(d, linesOf.get(d.plan_id) ?? [], p.frozen_fish)
        if (names.length) out.push({ user_id: p.user_id, kind: 'thaw', ref: d.date, title: `I morgen: ${mainName(d)}`, body: `Tø ${listText(names)} op.`, url: dayHash({ date: d.date }), tag: `thaw-${d.date}` })
      }
      const cook = cookMinutes(d.dishes)
      const dinnerAt = at(d.date, minutesOf(p.dinner_time))
      if (d.status === 'locked' && on('prep')) {
        for (const x of d.dishes) {
          const waits = dishWaits({ ...x, total: totalMinutes(x) }, cook ?? 0)
          const asked = [
            { at: waits.pre, note: (d.servings && x.soak && soakNote(x.soak, servingsFactor(x.servings ?? null, d.servings))) || x.pre_prep_note, fallback: 'Kræver forberedelse.', ref: '', tag: 'prep' },
            { at: waits.post, note: x.post_prep_note, fallback: 'Laves i forvejen.', ref: '/made', tag: 'made' },
          ]
          for (const w of asked) {
            if (!w.at) continue
            const when = prepAt(d.date, w.at.minutes, p.dinner_time, w.at.cook)
            if (!due(when, t, dinnerAt)) continue
            out.push({
              user_id: p.user_id,
              kind: 'prep',
              ref: `${d.date}/${x.id}${w.ref}`,
              title: `${whenLabel(d.date, dayOf(when))}: ${x.name}`,
              body: w.note?.trim() || w.fallback,
              url: dayHash({ date: d.date, recipe: x.id }),
              tag: `${w.tag}-${d.date}-${x.id}`,
            })
          }
        }
      }
      if (d.status === 'locked' && on('cook') && cook && due(cookAt(d.date, cook, p.dinner_time), t, dinnerAt)) {
        out.push({
          user_id: p.user_id,
          kind: 'cook',
          ref: d.date,
          title: 'Start madlavningen',
          body: `${dishNames(d)}, klar kl. ${p.dinner_time.replace(':', '.')}`,
          url: dayHash({ date: d.date, recipe: mainId(d) }),
          tag: `cook-${d.date}`,
        })
      }
      if (on('rating') && !d.done.includes(p.user_id) && due(at(d.date, minutesOf(p.dinner_time) + RATING_DELAY), t)) {
        out.push({ user_id: p.user_id, kind: 'rating', ref: d.date, title: 'Bedøm aftensmaden', body: dishNames(d), url: dayHash({ date: d.date, rate: true }), tag: `rating-${d.date}` })
      }
    }

    if (on('start')) {
      for (const plan of input.plans) {
        if (plan.household_id !== p.household_id || plan.checked || !due(at(addDays(plan.first, -1), START_AT), t)) continue
        out.push({
          user_id: p.user_id,
          kind: 'start',
          ref: `${plan.plan_id}/${plan.first}`,
          title: 'I morgen starter madplanen',
          body: plan.rows ? `${count(plan.rows, 'vare', 'varer')} på listen.` : undefined,
          url: dayHash({ date: plan.first }),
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
          body: `${rangeLabel(c.first, c.last)}, ${count(c.dinners, 'middag', 'middage')}`,
          url: dayHash({ date: c.first }),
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

const DINNER_KINDS: ReminderKind[] = ['thaw', 'prep', 'cook', 'rating']

/** Reminders for the same dinner that fall due together arrive as one notification. */
export function bundles(reminders: Reminder[]): Reminder[][] {
  const groups = new Map<string, Reminder[]>()
  for (const x of reminders) {
    const k = `${x.user_id}|${DINNER_KINDS.includes(x.kind) ? x.ref.slice(0, 10) : x.url}`
    groups.set(k, [...(groups.get(k) ?? []), x])
  }
  return [...groups.values()]
}

const BUNDLE_TITLE: Partial<Record<ReminderKind, string>> = { owner: 'Nyt i Admin' }

/** A bundle that names a dish opens that dish. Several of the owner's notices share one title and list each in the body. */
export const merge = (g: Reminder[]): Reminder => {
  if (g.length === 1) return g[0]
  const title = BUNDLE_TITLE[g[0].kind]
  return {
    ...g[0],
    title: title ?? g[0].title,
    body: g.map((x) => (title ? `${x.title}: ${x.body}` : x.body)).filter(Boolean).join('\n'),
    url: (g.find((x) => x.kind === 'prep' || x.kind === 'cook') ?? g[0]).url,
  }
}

export const bundle = (reminders: Reminder[]): Reminder[] => bundles(reminders).map(merge)
