import type { Confidence, Doubt, ReadLine, Reading } from '../supabase/functions/recipe-from-photo/reading'
import { UNIT_WORDS } from './grocery'
import { OWN_LIMITS, parseAmount, TIME_STEP, TO_TASTE } from './ownRecipe'

export type { Doubt, Reading } from '../supabase/functions/recipe-from-photo/reading'

/** What the catalogue lookup found for one read line: its ingredient, or a stored non-ingredient kind, and the other ingredients a combined line names. */
export type Match = { ingredient: string | null; noise: string | null; extras: string[] }

export type Mark = { confidence: Confidence; doubts: Doubt[] }
export type LineMark = Mark & { written: string; name: string }
/** How a recipe read from a page should be checked, by line and step position in what was saved. */
export type ImportReview = {
  name: Mark
  lines: LineMark[]
  steps: Mark[]
  servingsStated: boolean
}

export type ImportPayload = {
  id: null
  name: string
  meal_type: Reading['meal_type']
  servings: number | null
  active_minutes: number
  passive_minutes: number
  pre_prep_minutes: number
  pre_prep_note: string
  lines: Record<string, unknown>[]
  steps: string[]
  step_groups?: (string | null)[]
  ready: false
}

const NOTE_MAX = 120
const LOOKUPS_MAX = 4
const LOOKUP_CHARS = 200
const DEFAULT_ACTIVE = 30
const PREP_MINUTES: Record<Reading['times']['pre_prep'], number> = { none: 0, '1h_before': 60, overnight: 720, day_before: 1440 }

const clip = (s: string, n: number) => Array.from(s.trim()).slice(0, n).join('')
const group = (g: string) => clip(g.replace(/\s+/g, ' '), OWN_LIMITS.OWN_SECTION) || null
export const writtenLine = (l: ReadLine) => [l.quantity, l.unit, l.item].map((x) => x.trim()).filter(Boolean).join(' ')

/** The model gave one ingredient of a combined line ("salt og peber") its own entry: the next or previous entry shares the item. */
function splitByModel(lines: ReadLine[], n: number): boolean {
  const l = lines[n]
  return [lines[n - 1], lines[n + 1]].some((o) => o && o.item.trim() === l.item.trim() && o.name.trim() !== l.name.trim())
}

/** The words to look each line up by in the stored aliases, most specific first. */
export function lookups(lines: ReadLine[]): string[][] {
  return lines.map((l, n) => {
    const order = splitByModel(lines, n) ? [l.name, l.item] : [l.item, l.name, writtenLine(l)]
    return [...new Set(order.map((t) => clip(t, LOOKUP_CHARS)).filter(Boolean))].slice(0, LOOKUPS_MAX)
  })
}

/**
 * A written amount as the form holds it. A range ("5-6") takes its upper value, so the shopping list buys enough, and
 * keeps the range as written for the note. Anything else that is not a number goes to the note as written.
 */
export function readQuantity(q: string): { amount: string; range: string | null; rest: string | null } {
  const t = q.trim()
  if (!t) return { amount: '', range: null, rest: null }
  if (parseAmount(t) !== null) return { amount: t, range: null, rest: null }
  const parts = t.split(/\s*[-–]\s*/)
  if (parts.length === 2) {
    const [low, high] = parts.map(parseAmount)
    if (low !== null && high !== null && high > low) return { amount: parts[1], range: t, rest: null }
  }
  return { amount: '', range: null, rest: t }
}

/** A written unit as the form's unit: '' is the form's stk. A word the table does not know goes to the note as written. */
export function readUnit(u: string): { unit: string; unknown: string | null } {
  const word = u.trim()
  if (!word) return { unit: '', unknown: null }
  const unit = UNIT_WORDS[word.toLowerCase()] ?? UNIT_WORDS[word.toLowerCase().replace(/\.$/, '')]
  if (!unit) return { unit: '', unknown: word }
  return { unit: unit === 'stk' ? '' : unit, unknown: null }
}

const minutes = (n: number | null, fallback: number, max: number) =>
  n === null || n < 0 ? fallback : Math.min(max, Math.round(n / TIME_STEP) * TIME_STEP)

/** The draft a reading saves as, and how to check it, before the family has touched anything. */
export function fromReading(r: Reading, matches: Match[]): { payload: ImportPayload; review: ImportReview } {
  const lines: Record<string, unknown>[] = []
  const marks: LineMark[] = []
  r.ingredients.forEach((l, n) => {
    const written = clip(writtenLine(l), OWN_LIMITS.OWN_WRITTEN)
    if (!written) return
    const m = matches[n] ?? { ingredient: null, noise: null, extras: [] }
    const q = readQuantity(l.quantity)
    const u = readUnit(l.unit)
    const amount = parseAmount(q.amount)
    const note = clip([q.range, u.unknown, q.rest, l.note.trim()].filter(Boolean).join(', '), NOTE_MAX)
    // A line with neither amount nor unit, such as oregano or salt og peber, is to taste.
    const unit = !l.quantity.trim() && !l.unit.trim() ? TO_TASTE : u.unit
    const base: Record<string, unknown> = { quantity: amount, unit: unit || null }
    if (note) base.note = note
    const g = group(l.group)
    if (g) base.group = g
    const mark = { confidence: l.confidence, doubts: l.doubts, written, name: l.name.trim() }
    lines.push(m.ingredient ? { ...base, ingredient: m.ingredient } : { ...base, written: clip(l.name, OWN_LIMITS.OWN_WRITTEN) || written })
    marks.push(mark)
    for (const extra of m.extras) {
      lines.push({ quantity: amount, unit: unit || null, ingredient: extra, ...(g ? { group: g } : {}) })
      marks.push({ ...mark, doubts: [] })
    }
  })

  const kept = r.steps.map((s) => ({ text: s.text.trim(), group: group(s.group), mark: { confidence: s.confidence, doubts: s.doubts } }))
    .concat(r.other_text.filter((o) => o.kind !== 'signoff').map((o) => ({ text: o.text.trim(), group: null, mark: { confidence: 'high' as const, doubts: [] } })))
    .filter((s) => s.text)
  const steps = kept.slice(0, OWN_LIMITS.OWN_STEPS)
  if (kept.length > OWN_LIMITS.OWN_STEPS) {
    const last = steps[steps.length - 1]
    steps[steps.length - 1] = { ...last, text: [last.text, ...kept.slice(OWN_LIMITS.OWN_STEPS).map((s) => s.text)].join(' ') }
  }
  const stepGroups = steps.map((s) => s.group)
  const stated = r.servings !== null && r.servings >= 1 && r.servings <= OWN_LIMITS.OWN_SERVINGS

  return {
    payload: {
      id: null,
      name: clip(r.name.replace(/\s+/g, ' '), OWN_LIMITS.OWN_NAME),
      meal_type: r.meal_type,
      servings: stated ? r.servings : null,
      active_minutes: minutes(r.times.active_minutes, DEFAULT_ACTIVE, OWN_LIMITS.OWN_ACTIVE),
      passive_minutes: minutes(r.times.passive_minutes, 0, OWN_LIMITS.OWN_PASSIVE),
      pre_prep_minutes: PREP_MINUTES[r.times.pre_prep],
      pre_prep_note: '',
      lines: lines.slice(0, OWN_LIMITS.OWN_LINES),
      steps: steps.map((s) => clip(s.text, OWN_LIMITS.OWN_STEP)),
      ...(stepGroups.some(Boolean) ? { step_groups: stepGroups } : {}),
      ready: false,
    },
    review: {
      name: { confidence: r.name_confidence, doubts: r.name_doubts },
      lines: marks.slice(0, OWN_LIMITS.OWN_LINES),
      steps: steps.map((s) => s.mark),
      servingsStated: stated,
    },
  }
}

/** A doubt still to settle: its word is still in the text. */
export const openDoubts = (text: string, doubts: Doubt[]) => doubts.filter((d) => d.word && text.includes(d.word))

/** The text with the doubted word replaced by its alternative, first place only. */
export function accept(text: string, d: Doubt): string {
  const at = text.indexOf(d.word)
  return at < 0 || !d.alternative ? text : text.slice(0, at) + d.alternative + text.slice(at + d.word.length)
}

/** The part of a box that lies on the image, in whole pixels; null when too little is left to show. */
export function clampBox(b: { x: number; y: number; width: number; height: number }, w: number, h: number, min = 40) {
  const x = Math.max(0, Math.min(w, Math.round(b.x)))
  const y = Math.max(0, Math.min(h, Math.round(b.y)))
  const width = Math.min(w - x, Math.round(b.width) - (x - Math.round(b.x)))
  const height = Math.min(h - y, Math.round(b.height) - (y - Math.round(b.y)))
  return width >= min && height >= min ? { x, y, width, height } : null
}
