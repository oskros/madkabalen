import type { Recipe } from './types'
import { parseNumber } from './grocery'
import { readJson } from './listSync'
import { DbError, userMessage } from './errors'

/** The database's ceilings for a household's own recipes, mirrored from save_recipe; `sqlLimits.test.ts` keeps them in step. */
export const OWN_LIMITS = {
  OWN_RECIPES: 300,
  OWN_NAME: 120,
  OWN_LINES: 60,
  OWN_STEPS: 40,
  OWN_STEP: 1000,
  OWN_PREP_NOTE: 120,
  OWN_SERVINGS: 24,
  OWN_ACTIVE: 600,
  OWN_PASSIVE: 2880,
  REQUEST_NAME: 60,
  OPEN_REQUESTS: 20,
  REVIEW_REASON: 120,
  OWN_SECTION: 60,
  OWN_WRITTEN: 120,
  IMPORTS_DAY: 20,
} as const

export const TIME_STEP = 5
const WORD_END = '(?![\\p{L}\\p{N}_])'
const NON_WORD = '[^\\p{L}\\p{N}_]'
/** Lines sites put among the steps that say nothing about cooking: tips, times, sign-offs, links. As own_steps_meaningful. */
const JUNK_STEP = new RegExp(
  '^((tip|nb|obs|bemærk)' + WORD_END + '.*'
  + '|(tid|forberedelse|tilberedning|bagetid|køletid|hviletid|samlet tid)\\s*:?\\s*[0-9½¼¾,.\\s–-]*(min|minutter|time|timer|t)' + WORD_END + '.*'
  + '|(læs også|prøv også|se også|se flere|ses flere|få flere|find flere|flere opskrifter|relevante links|ingredienser|du skal bruge)' + WORD_END + '.*'
  + '|(velbekomme|god fornøjelse|god appetit|rigtig godt nytår|glædelig jul|nyd det)' + NON_WORD + '*'
  + '|(anretning\\s*:\\s*)?(anret )?(som vist|se billede).*'
  + '|((mandag|tirsdag|onsdag|torsdag|fredag|lørdag|søndag)' + NON_WORD + '*)+'
  + '|.*(få opskriften|\\(link fjernet\\)|køb den her|klik her|læs mere her|opskriften her).*)$',
  'isu',
)
export const isJunkStep = (step: string) => step.length <= 120 && JUNK_STEP.test(step)
export const AMOUNT_MAX = 100000
export const TO_TASTE = 'efter smag'

export const UNITS = ['g', 'kg', 'ml', 'cl', 'dl', 'l', 'stk', 'spsk', 'tsk', 'fed', 'bundt', 'dåse', 'pakke', 'håndfuld', 'skive',
  'stilk', 'knivspids', 'nip', 'potte', 'bakke', 'pose', 'glas', 'flaske', 'tube', TO_TASTE] as const

export type MealType = 'main' | 'side' | 'condiment' | 'dessert' | 'other'
  | 'appetizer' | 'smorrebrod' | 'baking' | 'drink' | 'snack' | 'breakfast'
export const MEAL_TYPES: { value: MealType; label: string }[] = [
  { value: 'main', label: 'Hovedret' },
  { value: 'side', label: 'Tilbehør' },
  { value: 'condiment', label: 'Dip og sauce' },
  { value: 'dessert', label: 'Dessert' },
  { value: 'other', label: 'Andet' },
  { value: 'appetizer', label: 'Forret' },
  { value: 'smorrebrod', label: 'Smørrebrød og pålæg' },
  { value: 'baking', label: 'Bagværk' },
  { value: 'drink', label: 'Drikke' },
  { value: 'snack', label: 'Slik og snacks' },
  { value: 'breakfast', label: 'Morgenmad' },
]
/** The types most own recipes are; the form folds the rest behind Flere. */
export const COMMON_MEAL_TYPES = 5
export const isCommonMealType = (t: MealType | null) => t === null || MEAL_TYPES.findIndex((m) => m.value === t) < COMMON_MEAL_TYPES

/** Pre-prep the reminders already know: an hour before, overnight and the day before. */
export const PREP_CHOICES: { value: number; label: string }[] = [
  { value: 0, label: 'Ingen' },
  { value: 60, label: '1 time før' },
  { value: 720, label: 'Natten over' },
  { value: 1440, label: 'Dagen før' },
]

export type OwnStatus = 'draft' | 'ready' | 'in_review' | 'tagged'
export type RequestStatus = 'open' | 'resolved' | 'declined'

export type OwnLine = {
  item: string
  ingredient?: string
  quantity?: number
  unit?: string
  note?: string
  request?: string
  request_status?: RequestStatus
  request_name?: string
  /** The section heading the line sits under, e.g. DEJ. */
  group?: string
  /** A line read from a page that names no catalogue ingredient yet, as written. */
  written?: string
}

export type OwnRecipe = {
  id: string
  name: string
  own_status: OwnStatus
  meal_type: string | null
  servings: string | null
  active_minutes: number
  passive_minutes: number | null
  pre_prep_minutes: number | null
  pre_prep_note: string | null
  ingredients: OwnLine[]
  instructions: string[]
  /** The section heading of each step, beside instructions; null when the recipe has no sections. */
  step_groups?: (string | null)[] | null
  updated_at: string
  change_request: 'edit' | 'delete' | null
  main_protein: Recipe['main_protein']
  protein_groups?: Recipe['protein_groups']
  /** Set on the draft copy a family edits to replace a locked recipe. */
  replaces_id: string | null
  /** Why the owner sent it back after review; the family can edit and send it again. */
  declined_reason: string | null
  /** The family's say on the tags of a tagged recipe, kept when the owner tags it again. */
  chips: Record<OwnTag, boolean> | null
}

export type OwnTag = 'suppe' | 'boernevenlig'
export const OWN_TAGS: { tag: OwnTag; label: string }[] = [
  { tag: 'suppe', label: 'Suppe' },
  { tag: 'boernevenlig', label: 'Børnevenlig' },
]

export type FormRequest = { id: string; name: string; status: RequestStatus }
export type FormLine = {
  key: string; amount: string; unit: string; ingredient: string | null; note: string; request: FormRequest | null
  /** The section the line belongs to; '' is a section whose name is still being typed. */
  group: string | null
  written: string | null
}
export type FormStep = { key: string; text: string; group: string | null }

export type RecipeForm = {
  id: string | null
  name: string
  /** Null until the family says, for a recipe read from a page that does not say. */
  servings: number | null
  mealType: MealType | null
  active: number
  passive: number
  prep: number
  prepNote: string
  lines: FormLine[]
  steps: FormStep[]
}

let lineSeq = 0
const lineKey = () => `l${++lineSeq}`
let stepSeq = 0
const stepKey = () => `s${++stepSeq}`

export const blankLine = (group: string | null = null): FormLine => ({ key: lineKey(), amount: '', unit: '', ingredient: null, note: '', request: null, group, written: null })
export const newStep = (text = '', group: string | null = null): FormStep => ({ key: stepKey(), text, group })

export const NEW_SERVINGS = 4

export function emptyForm(): RecipeForm {
  return { id: null, name: '', servings: NEW_SERVINGS, mealType: 'main', active: 30, passive: 0, prep: 0, prepNote: '', lines: [], steps: [] }
}

const amountText = (n: number | undefined) => (n === undefined || n === null ? '' : String(n).replace('.', ','))

export function toForm(r: OwnRecipe): RecipeForm {
  return {
    id: r.id,
    name: r.name,
    servings: r.servings === null ? null : Number(r.servings.match(/\d+/)?.[0] ?? NEW_SERVINGS) || NEW_SERVINGS,
    mealType: MEAL_TYPES.some((m) => m.value === r.meal_type) ? (r.meal_type as MealType) : null,
    active: r.active_minutes ?? 0,
    passive: r.passive_minutes ?? 0,
    prep: r.pre_prep_minutes ?? 0,
    prepNote: r.pre_prep_note ?? '',
    lines: r.ingredients.map((l) => ({
      key: lineKey(),
      amount: amountText(l.quantity),
      unit: l.unit ?? '',
      ingredient: l.ingredient ?? null,
      note: l.note ?? '',
      request: l.request ? { id: l.request, name: l.request_name ?? l.item, status: l.request_status ?? 'open' } : null,
      group: l.group ?? null,
      written: l.ingredient || l.request ? null : l.written ?? null,
    })),
    steps: r.instructions.map((text, n) => newStep(text, r.step_groups?.length === r.instructions.length ? r.step_groups[n] ?? null : null)),
  }
}

/** A typed amount as a number: "1,5", "½" and "1/2" all read; null when empty or not a positive number. */
export function parseAmount(text: string): number | null {
  const t = text.trim()
  if (!t) return null
  const n = parseNumber(t)
  return n !== null && n > 0 && n <= AMOUNT_MAX ? Math.round(n * 1000) / 1000 : null
}

const isBlank = (l: FormLine) => !l.amount.trim() && !l.ingredient && !l.request && !l.note.trim() && !l.written

export type LineState = 'ok' | 'pending' | 'declined' | 'missing'

/** What a filled-in row still lacks: an ingredient (or the owner's answer to a request), or an amount unless it is to taste. */
export function lineState(l: FormLine): LineState {
  if (l.request && !l.ingredient) return l.request.status === 'declined' ? 'declined' : 'pending'
  if (!l.ingredient) return 'missing'
  if (l.unit !== TO_TASTE && parseAmount(l.amount) === null) return 'missing'
  return 'ok'
}

export const usedLines = (f: RecipeForm) => f.lines.filter((l) => !isBlank(l))
const usedStepRows = (f: RecipeForm) => f.steps.filter((s) => s.text.trim())
export const usedSteps = (f: RecipeForm) => usedStepRows(f).map((s) => s.text.trim())
const groupName = (g: string | null) => g?.trim().replace(/\s+/g, ' ') || null

export type Problems = { name: boolean; servings: boolean; type: boolean; lines: Set<string>; noLines: boolean; steps: boolean }

export function problems(f: RecipeForm): Problems {
  const lines = usedLines(f)
  return {
    name: !f.name.trim(),
    servings: f.servings === null,
    type: !f.mealType,
    lines: new Set(lines.filter((l) => lineState(l) !== 'ok').map((l) => l.key)),
    noLines: lines.length === 0,
    steps: !usedSteps(f).some((step) => !isJunkStep(step)),
  }
}

export const isComplete = (p: Problems) => !p.name && !p.servings && !p.type && p.lines.size === 0 && !p.noLines && !p.steps

export function toPayload(f: RecipeForm, ready: boolean) {
  return {
    id: f.id,
    name: f.name.trim().slice(0, OWN_LIMITS.OWN_NAME),
    meal_type: f.mealType,
    servings: f.servings,
    active_minutes: f.active,
    passive_minutes: f.passive,
    pre_prep_minutes: f.prep,
    pre_prep_note: f.prep ? f.prepNote.trim() : '',
    lines: usedLines(f).map((l) => {
      const toTaste = l.unit === TO_TASTE
      const out: Record<string, unknown> = { quantity: toTaste ? null : parseAmount(l.amount), unit: l.unit || null }
      if (l.ingredient) out.ingredient = l.ingredient
      else if (l.request) out.request = l.request.id
      else if (l.written) out.written = l.written
      if (l.note.trim()) out.note = l.note.trim()
      const group = groupName(l.group)
      if (group) out.group = group
      return out
    }),
    steps: usedSteps(f),
    ...(stepGroups(f) ? { step_groups: stepGroups(f) } : {}),
    ready,
  }
}

function stepGroups(f: RecipeForm): (string | null)[] | null {
  const groups = usedStepRows(f).map((s) => groupName(s.group))
  return groups.some(Boolean) ? groups : null
}

/** Whether two forms would save the same recipe. */
export const sameForm = (a: RecipeForm, b: RecipeForm) => JSON.stringify(toPayload({ ...a, id: null }, false)) === JSON.stringify(toPayload({ ...b, id: null }, false))

export type StatusChip = { label: string; tone: 'draft' | 'wait' | 'declined' }

export function statusChip(r: Pick<OwnRecipe, 'own_status' | 'ingredients' | 'change_request' | 'replaces_id' | 'declined_reason'>): StatusChip | null {
  if (r.change_request) return { label: r.change_request === 'delete' ? 'Sletning ønsket' : 'Ændring ønsket', tone: 'wait' }
  if (r.own_status === 'draft') return r.ingredients.some((l) => l.request && l.request_status !== 'resolved')
    ? { label: 'Afventer ingrediens', tone: 'wait' }
    : { label: r.replaces_id ? 'Ny udgave' : 'Kladde', tone: 'draft' }
  if (r.own_status === 'in_review') return { label: 'Til gennemgang', tone: 'wait' }
  if (r.own_status === 'ready' && r.declined_reason) return { label: 'Ikke godkendt', tone: 'declined' }
  return null
}

/** The form's unsent state on this device, so a draft survives going offline or closing the app. */
export const formKey = (householdId: string) => `madplan-recipe-form:${householdId}`

export function readLocalForm(storage: Pick<Storage, 'getItem'>, householdId: string): RecipeForm | null {
  const f = readJson<RecipeForm | null>(storage, formKey(householdId), null)
  if (!f || typeof f !== 'object' || !Array.isArray(f.lines) || !Array.isArray(f.steps)) return null
  return {
    ...f,
    lines: f.lines.map((l) => ({ ...l, group: l.group ?? null, written: l.written ?? null })),
    steps: f.steps.map((s: FormStep | string) => (typeof s === 'string' ? newStep(s) : { ...s, group: s.group ?? null })),
  }
}

export function keepLocalForm(storage: Pick<Storage, 'setItem' | 'removeItem'>, householdId: string, f: RecipeForm | null) {
  try {
    if (f) storage.setItem(formKey(householdId), JSON.stringify(f))
    else storage.removeItem(formKey(householdId))
  } catch {
    return
  }
}

/** The database's refusals of an own recipe, in Danish. */
const OWN_ERRORS: Record<string, string> = {
  'too many own recipes': `Højst ${OWN_LIMITS.OWN_RECIPES} opskrifter.`,
  'too many name': 'Navnet er for langt.',
  'too many ingredient name': 'Navnet er for langt.',
  'too many ingredient lines': `Højst ${OWN_LIMITS.OWN_LINES} ingredienser.`,
  'too many ingredient line': 'En note er for lang.',
  'too many section': 'Et afsnitsnavn er for langt.',
  'too many written': 'En ingredienslinje er for lang.',
  'invalid step groups': 'Noget i opskriften er ugyldigt.',
  'too many steps': `Højst ${OWN_LIMITS.OWN_STEPS} trin.`,
  'too many step': 'Et trin er for langt.',
  'too many pre-prep note': 'Forberedelsen er for lang.',
  'too many ingredient requests': 'For mange ingrediensønsker venter.',
  'too many change requests': 'For mange ændringer venter.',
  'unknown ingredient': 'En ingrediens findes ikke længere. Vælg en anden.',
  'recipe incomplete': 'Opskriften mangler noget.',
  'no request': 'Ingrediensønsket findes ikke længere.',
  'no open request': 'Ingrediensønsket er besvaret.',
  'recipe already being changed': 'Ændringen er allerede sendt.',
  'no reason': 'Skriv en grund.',
  'too many reason': 'Grunden er for lang.',
  MP404: 'Opskriften findes ikke længere.',
  MP413: 'For meget i opskriften.',
  MP422: 'Noget i opskriften er ugyldigt.',
  MP423: 'Opskriften er låst. Bed om ændring.',
}

export function ownMessage(e: unknown, online?: boolean): string {
  const known = e instanceof DbError && e.code?.startsWith('MP') ? OWN_ERRORS[e.message] ?? OWN_ERRORS[e.code] : undefined
  return known ?? userMessage(e, online)
}
