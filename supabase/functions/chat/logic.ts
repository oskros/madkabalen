import { DIET_LABEL, dietDays, dinnerDiet, fitsDiet, sideFits, type Diet, type DietCounts, type DishDiet } from '../_shared/diet.ts'
import { dinnerRecipeIds, fitsTime, WORD_MAX, WORD_MIN } from '../_shared/planning.ts'
import { tierOf, type Spaced, type VarietyDinner, type VarietyDish } from '../_shared/variety.ts'
import { addDays, dateLabel as dayLabel, dayNo, MONTHS_SHORT } from '../_shared/dates.ts'
import { listText } from '../_shared/text.ts'
import { type Pairing } from '../_shared/pairing.ts'
import { stapleLabel, withStaple, type Staple } from '../_shared/staples.ts'
import { favouriteCount } from '../_shared/favourites.ts'
import { contextLabel, type ListChange, type RecipeCard, type SettingChange, type StoredContext } from './context.ts'

export type Usage = { input: number; output: number; cacheRead: number; cacheWrite: number }

const PRICE = {
  small: { input: 0.1, output: 0.5 },
  large: { input: 0.5, output: 2.5 },
}
const LARGE_PROMPT = 100_000

export function costMicroUsd(u: Usage): number {
  const prompt = u.input + u.cacheRead + u.cacheWrite
  const p = prompt > LARGE_PROMPT ? PRICE.large : PRICE.small
  return Math.ceil(u.input * p.input + u.cacheWrite * p.input * 1.25 + u.cacheRead * p.input * 0.1 + u.output * p.output)
}

export function addUsage(a: Usage, b: Usage): Usage {
  return { input: a.input + b.input, output: a.output + b.output, cacheRead: a.cacheRead + b.cacheRead, cacheWrite: a.cacheWrite + b.cacheWrite }
}

export const NO_USAGE: Usage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }

export type Part = 'main' | 'side'

export type Dish = {
  id: string
  name: string
  host: string | null
  minutes: number | null
  total?: number | null
  proteins: string[]
  heroes?: string[]
  vegetarian: boolean
  vegan: boolean
  pescetarian?: boolean
  pairing?: Pairing | null
  mainProtein?: string | null
  dishType?: string[]
}

/** The plain staple on an evening, as Sous needs it. */
export type PlateStaple = Pick<Staple, 'id' | 'name' | 'starch_kind'>

export type Dinner = { date: string; past?: boolean; main: Dish | null; side: Dish | null; staple?: PlateStaple | null }

/** The evening's main as its side sees it: with a staple on the plate it has its starch. */
export const plateMain = (d: Pick<Dinner, 'main' | 'staple'>): Dish | null =>
  d.main?.pairing && d.staple ? { ...d.main, pairing: withStaple(d.main.pairing, d.staple) } : d.main

export type Change = { date: string; part: Part; recipe_id: string; from: string | null; from_id: string | null; to: string }

/** A change to a saved plan is only proposed: it reaches the plan when the family taps Byt. */
export type StoredChange = Omit<Change, 'date'> & { date?: string; kind?: undefined; plan_id?: string | null; proposed?: boolean }

export function isIsoDate(x: unknown): x is string {
  if (typeof x !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(x)) return false
  const d = new Date(`${x}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === x
}

export const dateLabel = (iso: string): string => (isIsoDate(iso) ? dayLabel(iso) : iso)

export type Found = { dish: Dish; part: Part }

export function hostOf(url: string | null | undefined): string | null {
  if (!url) return null
  try {
    return new URL(url).hostname.replace(/^www\./, '').toLowerCase()
  } catch {
    return null
  }
}

export type RecipeRow = {
  id: string; name: string; source_url: string | null; active_minutes: number | null; passive_minutes?: number | null
  proteins: string[] | null; heroes?: string[] | null; is_vegetarian: boolean | null; is_vegan: boolean | null; is_pescetarian?: boolean | null
  main_protein?: string | null; pairing?: Pairing | null; amounts_missing?: boolean | null; dish_type?: string[] | null
}

export function toDish(r: RecipeRow): Dish {
  return {
    id: r.id, name: r.name, host: hostOf(r.source_url), minutes: r.active_minutes || null,
    total: r.active_minutes ? r.active_minutes + (r.passive_minutes ?? 0) : null,
    proteins: r.proteins ?? [], heroes: r.heroes ?? [], vegetarian: Boolean(r.is_vegetarian), vegan: Boolean(r.is_vegan), pescetarian: Boolean(r.is_pescetarian),
    pairing: r.pairing ?? null, mainProtein: r.main_protein ?? null, dishType: r.dish_type ?? [],
  }
}

export const dietWord = (d: Dish): string | null => (d.vegan ? DIET_LABEL.vegan : d.vegetarian ? DIET_LABEL.veg : d.pescetarian ? DIET_LABEL.pesc : null)

const servedText = (d: Dish) => {
  const tips = (d.pairing?.served_with ?? []).map((t) => t.name)
  return tips.length ? [`kilden: server med ${listText(tips)}`] : []
}

/** A search hit for the model: id | navn | kilde | tid | kost | [type |] proteiner [| kilden: server med …]. */
export const recipeLine = (d: Dish, type?: string): string =>
  [d.id, d.name, d.host ?? '?', timeFact(d.minutes, d.total) ?? '? min', dietWord(d) ?? '-', ...(type ? [type] : []), d.proteins.slice(0, 3).join(', ') || '-', ...servedText(d)].join(' | ')

const MIN_MINUTES = 5
const MAX_MINUTES = 600

export const cleanMaxMinutes = (x: unknown): number | null =>
  Number.isInteger(x) && (x as number) >= MIN_MINUTES ? Math.min(x as number, MAX_MINUTES) : null

/** browse_recipes returns at most this many rows per call. */
export const BROWSE_MAX = 60

const TRANSIENT_CODES = new Set(['57014', '40001', '40P01'])
const TRANSIENT_TEXT = /statement timeout|timed? ?out|fetch failed|connection|ECONNRESET|bad gateway|service unavailable|gateway time-?out|\b50[234]\b/i

export function transient(e: unknown): boolean {
  const err = (e && typeof e === 'object' ? e : {}) as { code?: unknown; status?: unknown; message?: unknown }
  const code = String(err.code ?? '')
  if (TRANSIENT_CODES.has(code) || code.startsWith('08') || code.startsWith('53')) return true
  if (typeof err.status === 'number' && err.status >= 500) return true
  return TRANSIENT_TEXT.test(typeof err.message === 'string' ? err.message : String(e))
}

export function cleanWords(xs: unknown, max: number): string[] {
  if (!Array.isArray(xs)) return []
  const out = xs
    .filter((x): x is string => typeof x === 'string')
    .map((x) => x.trim().toLowerCase())
    .filter((x) => x.length >= WORD_MIN && x.length <= WORD_MAX)
  return [...new Set(out)].slice(0, max)
}

export function cleanHost(x: unknown): string | null {
  if (typeof x !== 'string') return null
  const h = x.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '')
  return /^[a-z0-9.-]{3,60}$/.test(h) && h.includes('.') ? h : null
}

export function offSources(weights: unknown): string[] {
  if (!weights || typeof weights !== 'object' || Array.isArray(weights)) return []
  return Object.entries(weights).filter(([, v]) => v === 'aldrig').map(([h]) => cleanHost(h)).filter((h): h is string => Boolean(h))
}

export function withoutOffSources<T extends { host: string | null }>(dishes: T[], off: string[] | undefined): T[] {
  const skip = new Set(off ?? [])
  return dishes.filter((d) => !d.host || !skip.has(d.host))
}

export const rowIds = (rows: { main_id: string | null; side_id: string | null }[]) => rows.flatMap((r) => [r.main_id, r.side_id]).filter((x): x is string => Boolean(x))


export type DayRef = { text: string; dates: string[] }

const DAY_NAMES = ['søndag', 'mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag']
const weekday = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay()
const dayOfMonth = (iso: string) => Number(iso.slice(8, 10))
const monthOf = (iso: string) => Number(iso.slice(5, 7))

/** Every place the message points at a dinner by day or date, with the plan dates it can mean. */
export function dayRefs(message: string, dinners: Dinner[], today: string): DayRef[] {
  const text = message.toLowerCase()
  const dates = dinners.map((d) => d.date)
  const refs: DayRef[] = []
  const weekdayRefs = new Set<DayRef>()
  const add = (t: string, hits: string[]) => refs.push({ text: t.trim(), dates: [...new Set(hits)] })
  const sortedDates = [...dates].sort()
  for (const m of text.matchAll(/\b(?:dag|middag|aften)\s+(?:nr\.?\s*)?(\d{1,2})\b|\b(\d{1,2})\.\s*(?:dag|middag|aften)\b/g)) {
    const n = Number(m[1] ?? m[2])
    add(m[0], n >= 1 && n <= sortedDates.length ? [sortedDates[n - 1]] : [])
  }
  for (const m of text.matchAll(/\b\d{4}-\d{2}-\d{2}\b/g)) add(m[0], dates.filter((d) => d === m[0]))
  for (const m of text.matchAll(/\b(\d{1,2})\.?\s*(jan|feb|mar|apr|maj|jun|jul|aug|sep|okt|nov|dec)[a-zæøå]*\.?/g)) {
    const month = MONTHS_SHORT.indexOf(m[2]) + 1
    add(m[0], dates.filter((d) => dayOfMonth(d) === Number(m[1]) && monthOf(d) === month))
  }
  for (const m of text.matchAll(/\b(\d{1,2})\/(\d{1,2})\b/g)) add(m[0], dates.filter((d) => dayOfMonth(d) === Number(m[1]) && monthOf(d) === Number(m[2])))
  for (const m of text.matchAll(/\b(?:den|d\.)\s*(\d{1,2})\.(?!\s*(?:\d|jan|feb|mar|apr|maj|jun|jul|aug|sep|okt|nov|dec|dag|middag|aften))/g)) {
    add(m[0], dates.filter((d) => dayOfMonth(d) === Number(m[1])))
  }
  for (const m of text.matchAll(/(?<![\p{L}])(søndag|mandag|tirsdag|onsdag|torsdag|fredag|lørdag)(?:ens|en|s)?(?![\p{L}])/gu)) {
    add(m[0], dates.filter((d) => weekday(d) === DAY_NAMES.indexOf(m[1])))
    weekdayRefs.add(refs[refs.length - 1])
  }
  for (const [t, n] of [['i overmorgen', 2], ['i morgen', 1], ['i aften', 0], ['i dag', 0]] as const) {
    if (new RegExp(`(?<![\\p{L}])${t}(?![\\p{L}])`, 'u').test(text)) add(t, dates.filter((d) => d === addDays(today, n)))
  }
  // "tirsdag den 15." names one dinner: the date settles which of the plan's Tuesdays.
  const exact = new Set(refs.filter((r) => r.dates.length === 1).map((r) => r.dates[0]))
  return refs.filter((r) => !(weekdayRefs.has(r) && r.dates.length > 1 && r.dates.some((d) => exact.has(d))))
}

/** Why a change to this date must wait for the family to say which dinner they mean, or null. */
export function unclearTarget(refs: DayRef[], date: unknown): string | null {
  const labels = (ds: string[]) => ds.map(dateLabel).join(', ')
  const none = refs.find((r) => r.dates.length === 0)
  if (none) return `Ikke byttet. "${none.text}" passer ikke på én middag i madplanen, som har middage på datoer. Spørg hvilken middag der menes, og nævn datoerne.`
  const many = refs.find((r) => r.dates.length > 1)
  if (many) return `Ikke byttet. "${many.text}" passer på flere middage: ${labels(many.dates)}. Spørg hvilken.`
  if (refs.length && !refs.some((r) => r.dates.includes(date as string))) {
    return `Ikke byttet. Beskeden peger på ${labels(refs.flatMap((r) => r.dates))}, ikke ${dateLabel(String(date))}. Byt kun den middag beskeden nævner, eller spørg.`
  }
  return null
}

export const dishDiet = (d: Pick<Dish, 'vegan' | 'vegetarian' | 'pescetarian'>): DishDiet => ({ vegan: d.vegan, vegetarian: d.vegetarian, pescetarian: Boolean(d.pescetarian) })

/** Diet days are counted per dinner in the plan, the same way the app's planner counts them. */
export function dayDiet(dinners: Dinner[], date: string, need?: DietCounts): Diet | undefined {
  if (!need) return undefined
  const order = [...dinners].sort((a, b) => a.date.localeCompare(b.date))
  const kept = order.flatMap((d, i) => (d.main ? [{ day: i + 1, dish: dinnerDiet(dishDiet(d.main), d.side ? dishDiet(d.side) : null) }] : []))
  return dietDays(order.length, need, kept).get(order.findIndex((d) => d.date === date) + 1)
}

/** A dinner on another plan within `NEIGHBOUR_DAYS`. */
export type Near = { date: string; main: Dish | null }

const asVariety = (d: Dish | null): VarietyDish | null => (d ? { heroes: d.heroes, proteins: d.proteins, main_protein: d.mainProtein, dish_type: d.dishType } : null)

/** The rung of the planner's `TIERS` a main reaches on this evening, against the rest of the plan and the neighbouring plans. */
export function mainTier(dish: Dish, dinners: Dinner[], near: Near[], date: string, need?: DietCounts, spaced?: Spaced): number {
  const open = dinners.map((d) => (d.date === date ? { ...d, main: null, side: null } : d))
  const around: VarietyDinner[] = [
    ...open.map((d) => ({ day: dayNo(d.date), main: asVariety(d.main), side: asVariety(d.side) })),
    ...near.map((n) => ({ day: dayNo(n.date), main: asVariety(n.main), side: null })),
  ]
  return tierOf(asVariety(dish)!, dayNo(date), around, dayDiet(open, date, need), spaced)
}

/** Mains in their best tier on any of these evenings first, in search order within a tier. */
export function byVariety(dishes: Dish[], dinners: Dinner[], near: Near[], dates: string[], need?: DietCounts, spaced?: Spaced): Dish[] {
  if (!dates.length) return dishes
  const tier = new Map(dishes.map((d) => [d.id, Math.min(...dates.map((date) => mainTier(d, dinners, near, date, need, spaced)))]))
  return [...dishes].sort((a, b) => tier.get(a.id)! - tier.get(b.id)!)
}

const dietKind = (d: Dish): Diet | undefined => (d.vegan ? 'vegan' : d.vegetarian ? 'veg' : d.pescetarian ? 'pesc' : undefined)

/** Mains from the same search that repeat less on this evening than the chosen one, keeping its diet and the evening's time limit; best first. */
export function moreVaried(chosen: Dish, pool: Dish[], dinners: Dinner[], near: Near[], date: string, limit: number | null, need?: DietCounts, spaced?: Spaced): Dish[] {
  const taken = new Set([...dinnerRecipeIds(dinners), ...near.flatMap((n) => (n.main ? [n.main.id] : []))])
  const mine = mainTier(chosen, dinners, near, date, need, spaced)
  return pool
    .filter((d) => d.id !== chosen.id && !taken.has(d.id) && fitsDiet(dishDiet(d), dietKind(chosen)) && fitsTime(d.minutes ?? 0, (d.total ?? 0) - (d.minutes ?? 0), limit))
    .map((d) => ({ d, tier: mainTier(d, dinners, near, date, need, spaced) }))
    .filter((x) => x.tier < mine)
    .sort((a, b) => a.tier - b.tier)
    .map((x) => x.d)
}

/** Favourite mains that fit this evening as the planner would place them: its diet day and time limit, not already on the plan or around it; most varied first. */
export function favouritesFitting(favourites: Dish[], dinners: Dinner[], near: Near[], date: string, limit: number | null, need?: DietCounts, spaced?: Spaced): Dish[] {
  const taken = new Set([...dinnerRecipeIds(dinners), ...near.flatMap((n) => (n.main ? [n.main.id] : []))])
  const open = dinners.map((d) => (d.date === date ? { ...d, main: null, side: null } : d))
  const diet = dayDiet(open, date, need)
  return favourites
    .filter((d) => !taken.has(d.id) && fitsDiet(dishDiet(d), diet) && fitsTime(d.minutes ?? 0, (d.total ?? 0) - (d.minutes ?? 0), limit))
    .map((d) => ({ d, tier: mainTier(d, dinners, near, date, need, spaced) }))
    .sort((a, b) => a.tier - b.tier)
    .map((x) => x.d)
}

/** The plan's Favoritdage against the favourites on it, for Sous's context and after each swap. */
export function favouriteDaysText(dinners: Dinner[], favourites: ReadonlySet<string>, favDays: number): string {
  const on = dinners.filter((d) => d.main && favourites.has(d.main.id))
  const which = on.map((d) => `${dateLabel(d.date)}: ${d.main!.name}`).join('; ')
  return `Favoritdage: mindst ${favDays} middage med en af familiens favoritter (hjertede retter); planen har ${favouriteCount(dinners, favourites)}${which ? ` (${which})` : ''}.`
}

export function replaceDish(dinners: Dinner[], input: unknown, found: Map<string, Found>, need?: DietCounts): string | null {
  const i = (input ?? {}) as Record<string, unknown>
  const part: Part = i.part === 'side' ? 'side' : 'main'
  if (!isIsoDate(i.date)) return 'Angiv middagens dato som ÅÅÅÅ-MM-DD fra madplanen.'
  const day = dinners.find((d) => d.date === i.date)
  if (!day) return `Planen har ingen middag ${dateLabel(i.date)}.`
  if (day.past) return `Middagen ${dateLabel(i.date)} har været og kan ikke ændres.`
  const hit = typeof i.recipe_id === 'string' ? found.get(i.recipe_id) : undefined
  if (!hit) return 'Ukendt opskrift. Brug et id fra en søgning.'
  if (hit.part !== part) return part === 'main' ? 'Opskriften er tilbehør, ikke en hovedret.' : 'Opskriften er en hovedret, ikke tilbehør.'
  if (part === 'side' && day.main) {
    const diet = dayDiet(dinners.map((d) => (d === day ? { ...d, side: null } : d)), day.date, need)
    if (!sideFits(dishDiet(day.main), dishDiet(hit.dish), diet)) {
      if (diet === 'vegan') return 'Middagen er vegansk, så tilbehøret skal også være vegansk.'
      if (day.main.vegetarian) return 'Hovedretten er vegetarisk, så tilbehøret skal også være vegetarisk.'
      return 'Middagen er en fiskemiddag, så tilbehøret må ikke have kød.'
    }
  }
  const current = part === 'main' ? day.main : day.side
  if (current?.id === hit.dish.id) return null
  if (dinnerRecipeIds(dinners).includes(hit.dish.id)) return 'Retten er allerede på planen.'
  if (part === 'main') {
    day.main = hit.dish
    day.side = null
    day.staple = null
  } else {
    day.side = hit.dish
  }
  return null
}

export const timeFact = (minutes: number | null, total?: number | null) =>
  !minutes ? null : total && total > minutes ? `${minutes} min arbejde, ${total} min i alt` : `${minutes} min i alt`

function dishLine(d: Dish): string {
  const facts = [d.host ?? 'ukendt kilde', timeFact(d.minutes, d.total) ?? 'tid ukendt', dietWord(d), d.proteins.length ? `proteiner: ${d.proteins.slice(0, 3).join(', ')}` : null]
  return `${d.name} [${facts.filter(Boolean).join(', ')}]`
}

export function planSummary(dinners: Dinner[], original: Dinner[], need?: DietCounts, sauceOf: (d: Dinner) => string | null = () => null): string {
  const order = dinners.map((d) => d.date).sort()
  const lines = dinners.map((d) => {
    const before = original.find((o) => o.date === d.date)
    const mainChanged = before?.main?.id !== d.main?.id
    const plate = [d.side ? dishLine(d.side) : null, d.staple && d.main ? `${stapleLabel(d.main, d.staple)} (basisvare)` : null].filter(Boolean).join(' + ')
    const side = plate || (mainChanged ? 'vælges af appen' : 'intet')
    const made = d.main?.pairing?.included_sides?.length ? ` | Med ${listText(d.main.pairing.included_sides)}` : ''
    const status = d.past ? 'har været' : 'kan ændres'
    const sauce = sauceOf(d)
    return `Middag ${order.indexOf(d.date) + 1}: ${dateLabel(d.date)} (${d.date}, ${status}): ${d.main ? dishLine(d.main) : 'ingen ret'}${made} | Tilbehør: ${side}${sauce ? ` | Passer med: ${sauce}` : ''}`
  })
  const mains = dinners.map((d) => d.main).filter((x): x is Dish => Boolean(x))
  const hosts = new Map<string, number>()
  for (const m of mains) hosts.set(m.host ?? 'ukendt', (hosts.get(m.host ?? 'ukendt') ?? 0) + 1)
  const hostText = [...hosts].sort((a, b) => b[1] - a[1]).map(([h, n]) => `${h} ${n}`).join(', ')
  const veg = mains.filter((m) => m.vegetarian).length
  const vegan = mains.filter((m) => m.vegan).length
  const pesc = mains.filter((m) => m.pescetarian).length
  lines.push(`Optælling af hovedretter i hele planen: kilder: ${hostText || 'ingen'}. Vegetar: ${veg}. Vegansk: ${vegan}. Fisk: ${pesc}.`)
  if (need) lines.push(dietNeed(need, { veg, vegan, pesc }))
  return lines.join('\n')
}

export function dietNeed(need: DietCounts, have: { veg: number; vegan: number; pesc: number }): string {
  const parts: string[] = []
  if (need.veganDays) parts.push(`vegansk mindst ${need.veganDays}, har ${have.vegan}`)
  if (need.vegDays || need.veganDays) parts.push(`vegetar (veganske tæller med) mindst ${need.vegDays + need.veganDays}, har ${have.veg}`)
  if (need.pescDays) parts.push(`${DIET_LABEL.pesc} mindst ${need.pescDays}, har ${have.pesc}`)
  return parts.length ? `Kostkrav for planen (antal middage i planen, ikke bestemte datoer): ${parts.join('; ')}.` : 'Kostkrav for planen: ingen.'
}

export function changesBetween(original: Dinner[], dinners: Dinner[]): Change[] {
  const out: Change[] = []
  for (const d of dinners) {
    const o = original.find((x) => x.date === d.date)
    if (!o) continue
    if (d.main && o.main?.id !== d.main.id) {
      out.push({ date: d.date, part: 'main', recipe_id: d.main.id, from: o.main?.name ?? null, from_id: o.main?.id ?? null, to: d.main.name })
    } else if (d.side && o.side?.id !== d.side.id) {
      out.push({ date: d.date, part: 'side', recipe_id: d.side.id, from: o.side?.name ?? null, from_id: o.side?.id ?? null, to: d.side.name })
    }
  }
  return out
}

export function toolStatus(name: string, input: unknown): string {
  const i = (input ?? {}) as Record<string, unknown>
  if (name === 'search_recipes') {
    const words = cleanWords(i.words, 3)
    if (words.length) return `Søger efter ${listText(words)}…`
    if (i.vegan === true) return 'Søger veganske retter…'
    if (i.vegetarian === true) return 'Søger vegetarretter…'
    if (i.pescetarian === true) return 'Søger fiskeretter…'
    if (i.part === 'side') return 'Søger tilbehør…'
    return 'Søger opskrifter…'
  }
  if (name === 'replace_dish') {
    if (!isIsoDate(i.date)) return 'Bytter en ret…'
    return i.part === 'side' ? `Bytter tilbehør ${dateLabel(i.date)}…` : `Bytter ${dateLabel(i.date)}…`
  }
  if (name === 'recipe_ratings') return 'Ser på jeres bedømmelser…'
  if (name === 'favourites') return 'Ser på jeres favoritter…'
  if (name === 'find_recipes') {
    const words = [typeof i.query === 'string' ? i.query.trim().toLowerCase() : '', ...cleanWords(i.ingredients, 2)].filter(Boolean)
    return words.length ? `Søger efter ${listText(words.slice(0, 3))}…` : 'Søger opskrifter…'
  }
  if (name === 'show_recipes') return 'Finder opskrifterne frem…'
  if (name === 'recipe_details') return 'Læser opskriften…'
  if (name === 'read_list') return 'Læser listen…'
  if (name === 'substitutes') return 'Finder erstatninger…'
  if (name === 'add_list_items') return 'Tilføjer til listen…'
  if (name === 'remove_list_items') return 'Fjerner fra listen…'
  if (name === 'check_list_items') return i.checked === false ? 'Fjerner kryds…' : 'Krydser af…'
  if (name === 'update_settings') return 'Gemmer indstillingen…'
  return 'Tænker…'
}

export const MEAL_TYPE_WORD: Record<string, string> = {
  main: 'hovedret', side: 'tilbehør', condiment: 'dip og sauce', appetizer: 'forret', dessert: 'dessert',
  smorrebrod: 'smørrebrød og pålæg', baking: 'bagværk', drink: 'drikke', snack: 'slik og snacks', breakfast: 'morgenmad',
  other: 'andet',
}

export type RatingLine = {
  recipe_id: string; recipe_name: string; meal_type: string | null; name: string; rating: number; comment: string | null
  avg_rating: number | string | null; rating_count: number
}

const stars = (n: unknown, fallback: number) => (Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 5 ? (n as number) : fallback)

export function ratingsText(rows: RatingLine[], input: Record<string, unknown>, limit = 40): { text: string; picked: { id: string; part: Part }[] } {
  const min = stars(input.min_stars, 1)
  const max = stars(input.max_stars, 5)
  const byRecipe = new Map<string, RatingLine[]>()
  for (const r of rows) byRecipe.set(r.recipe_id, [...(byRecipe.get(r.recipe_id) ?? []), r])
  const kept = [...byRecipe.values()].filter((rs) => rs.some((r) => r.rating >= min && r.rating <= max)).slice(0, limit)
  if (!kept.length) return { text: 'Ingen i familien har bedømt retter, der passer.', picked: [] }
  const picked: { id: string; part: Part }[] = []
  const text = kept.map((rs) => {
    const first = rs[0]
    const part = first.meal_type === 'main' || first.meal_type === 'side' ? first.meal_type : null
    if (part) picked.push({ id: first.recipe_id, part })
    const people = rs.map((r) => `${String(r.name ?? '').replace(/\s+/g, ' ').slice(0, 40)} ${r.rating}★${r.comment ? ` "${r.comment.replace(/\s+/g, ' ').slice(0, 140)}"` : ''}`).join(', ')
    const avg = first.avg_rating == null ? '-' : `${Number(first.avg_rating).toFixed(1).replace('.', ',')} (${first.rating_count})`
    return [first.recipe_id, first.recipe_name, MEAL_TYPE_WORD[first.meal_type ?? ''] ?? 'andet', people, `alle: ${avg}`].join(' | ')
  }).join('\n')
  return { text, picked }
}

export type Snap = { date: string; id: string | null; name: string | null }

export const snapshot = (dinners: Dinner[]): Snap[] =>
  dinners.map((d) => ({ date: d.date, id: d.main?.id ?? null, name: d.main?.name ?? null }))

export function editsSince(before: unknown, now: Dinner[]): string[] | null {
  if (!Array.isArray(before) || !before.every((b) => b && isIsoDate((b as Snap).date))) return null
  const snaps = before as Snap[]
  const lines: string[] = []
  if (snaps.length !== now.length) lines.push(`Planen har nu ${now.length} middage, før ${snaps.length}.`)
  const was = new Map(snaps.filter((b) => b.id).map((b) => [b.id as string, b]))
  const nowIds = new Set(now.map((d) => d.main?.id).filter(Boolean))
  const nowDates = new Set(now.map((d) => d.date))
  for (const d of now) {
    const label = dateLabel(d.date)
    const old = snaps.find((b) => b.date === d.date)
    const replaced = old?.name && old.id && !nowIds.has(old.id) ? old.name : null
    if (!d.main) {
      if (replaced) lines.push(`${label}: ${replaced} er fjernet.`)
      continue
    }
    const b = was.get(d.main.id)
    if (!b) {
      lines.push(`${label}: ${d.main.name} er sat ind${replaced ? ` i stedet for ${replaced}` : ''}.`)
      continue
    }
    if (b.date !== d.date) lines.push(`${d.main.name} er flyttet fra ${dateLabel(b.date)} til ${label}.`)
  }
  for (const b of snaps) {
    if (b.id && b.name && !nowDates.has(b.date) && !nowIds.has(b.id)) lines.push(`${b.name} er fjernet sammen med middagen ${dateLabel(b.date)}.`)
  }
  return lines
}

export type AnyChange = StoredChange | ListChange | SettingChange | RecipeCard
export type ChatLine = { role: 'user' | 'assistant'; content: string; changes?: AnyChange[] | null; context?: StoredContext | null }

/** After this long without a message, Sous starts a new conversation. */
export const CHAT_IDLE_MS = 3 * 60 * 60 * 1000
export const CHAT_HISTORY_MAX = 10

/** Oldest first. A turn stores its question and its answer in one insert, so they share a `created_at`, and the question goes first. */
export function turnOrder<T extends { created_at: string; role: string }>(messages: T[]): T[] {
  return [...messages].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at) || (a.role === 'user' ? 0 : 1) - (b.role === 'user' ? 0 : 1))
}

/** The newest run of messages with no gap over CHAT_IDLE_MS, counting the gap up to now, and nothing from before the person last chose Ny samtale. Messages are oldest first. */
export function currentConversation<T extends { created_at: string }>(messages: T[], freshFrom: string | null, now = Date.now()): T[] {
  const from = freshFrom ? Date.parse(freshFrom) : -Infinity
  let next = now
  let start = messages.length
  while (start > 0) {
    const at = Date.parse(messages[start - 1].created_at)
    if (at <= from || next - at > CHAT_IDLE_MS) break
    next = at
    start--
  }
  return messages.slice(start)
}

const PART_NAME: Record<Part, string> = { main: 'hovedret', side: 'tilbehør' }

function changeText(c: StoredChange): string {
  const from = c.from ? `${c.from}${c.from_id ? ` (id ${c.from_id})` : ''}` : 'ingen'
  const when = isIsoDate(c.date) ? `${dateLabel(c.date)} ` : ''
  return `${when}${PART_NAME[c.part]}: ${from} blev til ${c.to} (id ${c.recipe_id})`
}

export const LIST_VERB: Record<ListChange['op'], string> = { add: 'tilføjet', remove: 'fjernet', check: 'krydset af', uncheck: 'mangler igen' }
const shownValue = (v: unknown) => (Array.isArray(v) ? v.join(', ') || 'ingen' : typeof v === 'boolean' ? (v ? 'til' : 'fra') : String(v))

export const isPlanChange = (c: AnyChange): c is StoredChange => !c.kind
export const isProposal = (c: AnyChange): c is StoredChange => isPlanChange(c) && c.proposed === true

function changesText(changes: NonNullable<ChatLine['changes']>): string {
  const plan = changes.filter((c) => isPlanChange(c) && !isProposal(c)) as StoredChange[]
  const proposed = changes.filter(isProposal)
  const parts: string[] = []
  if (plan.length) parts.push(`Byttet: ${plan.map(changeText).join('; ')}`)
  if (proposed.length) parts.push(`Foreslået i den gemte madplan, byttes først når familien trykker Byt: ${proposed.map(changeText).join('; ')}`)
  for (const c of changes) {
    if (isPlanChange(c)) continue
    if (c.kind === 'list') parts.push(`${c.list} ${LIST_VERB[c.op]}: ${c.names.join(', ')}`)
    if (c.kind === 'setting') parts.push(`Indstilling ${c.label}: ${shownValue(c.from)} blev til ${shownValue(c.to)}`)
  }
  const cards = changes.filter((c): c is RecipeCard => !isPlanChange(c) && c.kind === 'recipe')
  if (cards.length) parts.push(`Viste opskrifter: ${cards.map((c) => `${c.name} (id ${c.id})`).join('; ')}`)
  return parts.join('] [')
}

export function historyText(lines: ChatLine[], max = 10, maxChars = 400): string {
  return lines
    .slice(-max)
    .map((l) => {
      const where = l.role === 'user' && l.context ? ` (fra ${contextLabel(l.context)})` : ''
      const said = `${l.role === 'user' ? 'Bruger' : 'Claude'}${where}: ${l.content.replace(/\s+/g, ' ').slice(0, maxChars)}`
      const done = l.changes?.length ? changesText(l.changes) : ''
      return done ? `${said} [${done}]` : said
    })
    .join('\n')
}

export function historyDishes(lines: ChatLine[]): { id: string; part: Part }[] {
  const out = new Map<string, Part>()
  for (const c of lines.flatMap((l) => l.changes ?? [])) {
    if (isPlanChange(c)) {
      out.set(c.recipe_id, c.part)
      if (c.from_id) out.set(c.from_id, c.part)
    } else if (c.kind === 'recipe' && c.part) {
      out.set(c.id, c.part)
    }
  }
  return [...out].map(([id, part]) => ({ id, part }))
}

export function budgetLeftPct(spent: number, budget: number): number {
  if (budget <= 0) return 0
  return Math.max(0, Math.min(100, Math.floor(100 * (1 - spent / budget))))
}
