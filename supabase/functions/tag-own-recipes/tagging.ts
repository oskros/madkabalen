import { GRAMS_OUT_PER_ITEM, GRAMS_SCHEMA, GRAMS_SYSTEM, weighText, type Weigh } from './grams.ts'
import { SCHEMAS, SETTINGS, SYSTEM } from './prompts.ts'

export type Ingredient = { item?: string; group?: string; ingredient?: string } | string | null
export type OwnRecipe = {
  id: string; name: string; meal_type: string | null; servings: string | null; main_protein: string | null
  ingredients: Ingredient[] | null; instructions: unknown[] | null; updated_at: string; replaces_id: string | null
}
type Hints = OwnRecipe & { dish_type: string[]; cuisine: string | null }

export type Step = 'pairing' | 'dishtype' | 'dishtype_sonnet' | 'kidlabel' | 'families' | 'goes_with'
export type Params = {
  model: string
  max_tokens: number
  system: { type: 'text'; text: string; cache_control: { type: 'ephemeral' } }[]
  thinking: { type: 'adaptive' }
  output_config: { effort: string; format: { type: 'json_schema'; schema: unknown } }
  messages: { role: 'user'; content: string }[]
}
export type Usage = { input_tokens: number; output_tokens: number; cache_creation_input_tokens?: number | null; cache_read_input_tokens?: number | null }
export type Message = { stop_reason: string | null; content: { type: string; text?: string }[]; usage?: Usage }

export type Pairing = {
  role: string; role_confidence: string; stivelse: string; groent: string; protein: string; friskhed: string
  tyngde: string; cuisine: string; needs_condiment: boolean
}
export type Family = { family: string; confidence: string; reason: string }
export type GoesWith = { goes_with: string[]; role: string; kind: string }
export type Answers = {
  pairing?: Pairing; dishtype?: [string[], boolean | null]; dishtype_sonnet?: [string[], boolean | null]
  kidlabel?: [string, boolean]; families?: Family; goes_with?: GoesWith
}
export type Tags = {
  pairing: (Pairing & { tag_version: number }) | null
  family: { family: string; sure: boolean } | null
  goes_with: GoesWith | null
  dish_type: string[]
  kid_friendly: string
  kid_sure: boolean
}

export const RECIPES_MAX = 10
const FAMILY_KINDS = ['main', 'side', 'condiment'] as const
type Kind = (typeof FAMILY_KINDS)[number]
const isKind = (v: unknown): v is Kind => (FAMILY_KINDS as readonly unknown[]).includes(v)

const chars = (s: string) => Array.from(s)
const len = (s: string) => chars(s).length
const head = (s: string, n: number) => chars(s).slice(0, n).join('')
const tail = (s: string, n: number) => chars(s).slice(-n).join('')
const beforeLastSpace = (s: string) => (s.includes(' ') ? s.slice(0, s.lastIndexOf(' ')) : s)
const afterFirstSpace = (s: string) => (s.includes(' ') ? s.slice(s.indexOf(' ') + 1) : s)

/** Python's json.dumps(v, ensure_ascii=False), whose separators are ", " and ": ". */
export function pyJson(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(pyJson).join(', ')}]`
  if (v && typeof v === 'object') return `{${Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}: ${pyJson(x)}`).join(', ')}}`
  return JSON.stringify(v ?? null)
}

const stepText = (s: unknown) => (typeof s === 'string' ? s : pyJson(s))
const items = (r: OwnRecipe) => (r.ingredients ?? []).filter((i): i is { item: string; group?: string } => !!i && typeof i === 'object' && !!i.item)

function groupedLines(r: OwnRecipe): string[] {
  const lines: string[] = []
  let group: string | undefined
  for (const i of items(r)) {
    if (i.group && i.group !== group) {
      group = i.group
      lines.push(`${group}:`)
    }
    lines.push(`- ${i.item}`)
  }
  return lines
}

function method(r: OwnRecipe, max: number): string {
  const text = (r.instructions ?? []).map(stepText).join(' ')
  return len(text) > max ? `${beforeLastSpace(head(text, max))} …` : text
}

export function recipeText(r: OwnRecipe): string {
  const ing = items(r).map((i) => `- ${i.item}`).join('\n')
  const steps = (r.instructions ?? []).map((s, n) => `${n + 1}. ${stepText(s)}`).join('\n')
  return `Navn: ${r.name}\nPortioner: ${r.servings || 'ukendt'}\n\nIngredienser:\n${ing}\n\nFremgangsmåde:\n${steps}`
}

export function pairingText(r: OwnRecipe): string {
  return `Navn: ${r.name}\n\nIngredienser:\n${groupedLines(r).join('\n')}\n\nFremgangsmåde (uddrag):\n${method(r, SETTINGS.pairing_method_chars)}`
}

export function goesWithText(r: Hints): string {
  const dish = r.dish_type.length ? `\nRettype: ${r.dish_type.join(', ')}` : ''
  return `Navn: ${r.name}${dish}\n\nIngredienser:\n${groupedLines(r).slice(0, SETTINGS.goes_max_lines).join('\n')}` +
    `\n\nFremgangsmåde (uddrag):\n${method(r, SETTINGS.goes_method_chars)}`
}

function familySteps(instructions: unknown[] | null): string {
  const text = (instructions ?? []).map((s, n) => `${n + 1}. ${stepText(s)}`).join('\n')
  const max = SETTINGS.families_step_chars
  if (len(text) <= max) return text
  return `${beforeLastSpace(head(text, 1500))}\n[…]\n${afterFirstSpace(tail(text, max - 1500))}`
}

export function familiesText(kind: Kind, r: Hints): string {
  let hints = `Sidens kategori: ${r.meal_type ?? 'None'}`
  if (kind === 'main') hints += `; rettype: ${r.dish_type.join(', ') || '-'}; protein: ${r.main_protein || '-'}; køkken: ${r.cuisine || '-'}`
  return `Navn: ${r.name}\n${hints}\n\nIngredienser:\n${groupedLines(r).join('\n')}\n\nFremgangsmåde:\n${familySteps(r.instructions)}`
}

function params(model: string, maxTokens: number, system: string, effort: string, schema: unknown, content: string): Params {
  return {
    model,
    max_tokens: maxTokens,
    system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
    thinking: { type: 'adaptive' },
    output_config: { effort, format: { type: 'json_schema', schema } },
    messages: [{ role: 'user', content }],
  }
}

/** The kid label request also weighs the lines the kcal rules leave unresolved, in the same answer. */
function withGrams(p: Params, weigh: Weigh[]): Params {
  if (!weigh.length) return p
  const schema = p.output_config.format.schema as { properties: Record<string, unknown>; required: string[] }
  return {
    ...p,
    max_tokens: p.max_tokens + GRAMS_OUT_PER_ITEM * weigh.length,
    system: [...p.system, { type: 'text', text: GRAMS_SYSTEM, cache_control: { type: 'ephemeral' } }],
    output_config: { ...p.output_config, format: { type: 'json_schema', schema: { ...schema, properties: { ...schema.properties, grams: GRAMS_SCHEMA }, required: [...schema.required, 'grams'] } } },
    messages: [{ role: 'user', content: `${p.messages[0].content}\n\n${weighText(weigh)}` }],
  }
}

const M = SETTINGS.max_tokens
export const request = {
  pairing: (r: OwnRecipe) => params(SETTINGS.haiku, M.pairing, SYSTEM.pairing, SETTINGS.pairing_effort, SCHEMAS.pairing, pairingText(r)),
  dishtype: (r: OwnRecipe) => params(SETTINGS.haiku, M.dishtype, SYSTEM.dishtype_sure, SETTINGS.dishtype_haiku_effort, SCHEMAS.dishtype_sure, recipeText(r)),
  dishtype_sonnet: (r: OwnRecipe) => params(SETTINGS.sonnet, M.dishtype, SYSTEM.dishtype, SETTINGS.dishtype_sonnet_effort, SCHEMAS.dishtype, recipeText(r)),
  kidlabel: (r: OwnRecipe, weigh: Weigh[] = []) => withGrams(params(SETTINGS.haiku, M.kidlabel, SYSTEM.kidlabel, SETTINGS.kidlabel_effort, SCHEMAS.kidlabel, recipeText(r)), weigh),
  families: (kind: Kind, r: Hints) => params(SETTINGS.haiku, M.families, SYSTEM[`families_${kind}`], SETTINGS.families_effort, SCHEMAS[`families_${kind}`], familiesText(kind, r)),
  goes_with: (r: Hints) => params(SETTINGS.haiku, M.goes_with, SYSTEM.goes_with, SETTINGS.goes_with_effort, SCHEMAS.goes_with, goesWithText(r)),
}

const hints = (r: OwnRecipe, dish: string[] = [], cuisine: string | null = null): Hints => ({ ...r, dish_type: dish, cuisine })
const needsPairing = (r: OwnRecipe) => (SETTINGS.pairing_meal_types as readonly (string | null)[]).includes(r.meal_type)

export function stageOne(r: OwnRecipe, weigh: Weigh[] = []): Partial<Record<Step, Params>> {
  return { dishtype: request.dishtype(r), kidlabel: request.kidlabel(r, weigh), ...(needsPairing(r) ? { pairing: request.pairing(r) } : {}) }
}

export function stageTwo(r: OwnRecipe, a: Answers): Partial<Record<Step, Params>> {
  const out: Partial<Record<Step, Params>> = {}
  const dish = a.dishtype
  if (!dish || !dish[1]) out.dishtype_sonnet = request.dishtype_sonnet(r)
  const role = a.pairing?.role
  if (isKind(role)) out.families = request.families(role, hints(r, dish ? dish[0] : [], a.pairing!.cuisine))
  if (role === 'condiment' && a.pairing!.role_confidence === 'sure') out.goes_with = request.goes_with(hints(r, dish ? dish[0] : []))
  return out
}

/** Every stage-two request the recipe could need, for the quote before stage one has answered. */
export function stageTwoWorst(r: OwnRecipe): Partial<Record<Step, Params>> {
  const out: Partial<Record<Step, Params>> = { dishtype_sonnet: request.dishtype_sonnet(r) }
  const kind = isKind(r.meal_type) ? r.meal_type : null
  if (kind) out.families = request.families(kind, hints(r))
  if (kind === 'condiment') out.goes_with = request.goes_with(hints(r))
  return out
}

/** Input tokens of one request, estimated from the text as the CLI does without an API key. */
export const estimatedTokens = (p: Params) => Math.round(len(pyJson(p.system) + pyJson(p.messages)) / SETTINGS.chars_per_token)

type Price = { input: number; cache_write: number; cache_read: number; output: number }
const priceOf = (model: string): Price => (SETTINGS.price as Record<string, Price>)[model]

/** USD for the run: expected (Sonnet for the usual share of dish types, mean output) and worst (every request, no cache hits, every answer at max_tokens). */
export function quote(recipes: OwnRecipe[], weigh: ReadonlyMap<string, Weigh[]> = new Map()) {
  let expected = 0
  let worst = 0
  let requests = 0
  let inputTokens = 0
  for (const r of recipes) {
    const lines = weigh.get(r.id) ?? []
    for (const [step, p] of Object.entries({ ...stageOne(r, lines), ...stageTwoWorst(r) }) as [Step, Params][]) {
      const n = estimatedTokens(p)
      const price = priceOf(p.model)
      const share = step === 'dishtype_sonnet' ? SETTINGS.cascade_flag_rate : 1
      const out = SETTINGS.expected_output[step] + (step === 'kidlabel' ? GRAMS_OUT_PER_ITEM * lines.length : 0)
      expected += (share * (n * price.input + out * price.output)) / 1e6
      worst += (n * price.cache_write + p.max_tokens * price.output) / 1e6
      requests += 1
      inputTokens += n
    }
  }
  return { requests, input_tokens: inputTokens, expected, worst }
}

export function costOf(model: string, u: Usage | undefined): number {
  if (!u) return 0
  const p = priceOf(model)
  return (u.input_tokens * p.input + (u.cache_creation_input_tokens ?? 0) * p.cache_write + (u.cache_read_input_tokens ?? 0) * p.cache_read + u.output_tokens * p.output) / 1e6
}

class Invalid extends Error {}
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const sameKeys = (o: unknown, keys: readonly string[]) => isObject(o) && Object.keys(o).length === keys.length && keys.every((k) => k in o)
const oneOf = (v: unknown, values: readonly unknown[]) => values.includes(v)
const enumOf = (schema: { properties: Record<string, unknown> }, key: string) => (schema.properties[key] as { enum: readonly string[] }).enum

function answer(m: Message): unknown {
  if (m.stop_reason !== 'end_turn') throw new Invalid(`stop_reason ${m.stop_reason}`)
  const text = m.content.find((b) => b.type === 'text')?.text
  if (text === undefined) throw new Invalid('no text block')
  try {
    return JSON.parse(text)
  } catch {
    throw new Invalid('not json')
  }
}

const DIMS = ['stivelse', 'groent', 'protein', 'friskhed'] as const

function parsePairing(m: Message): Pairing {
  const out = answer(m)
  const s = SCHEMAS.pairing
  if (!sameKeys(out, s.required)) throw new Invalid('fields')
  const o = out as Record<string, unknown>
  if (!oneOf(o.role, enumOf(s, 'role')) || !oneOf(o.role_confidence, ['sure', 'unsure'])) throw new Invalid('role')
  const levels = (s.properties.has.properties.stivelse as { enum: readonly string[] }).enum
  if (!sameKeys(o.has, DIMS) || Object.values(o.has as object).some((v) => !levels.includes(v))) throw new Invalid('has')
  if (typeof o.needs_condiment !== 'boolean' || !oneOf(o.tyngde, ['heavy', 'light'])) throw new Invalid('needs_condiment')
  if (typeof o.cuisine !== 'string' || !/^[a-z]{3,20}$/.test(o.cuisine)) throw new Invalid('cuisine')
  return {
    role: o.role as string, role_confidence: o.role_confidence as string, ...(o.has as Record<(typeof DIMS)[number], string>),
    tyngde: o.tyngde as string, cuisine: o.cuisine, needs_condiment: o.needs_condiment && o.role === 'main',
  }
}

function parseDishtype(m: Message, sure: boolean): [string[], boolean | null] {
  const out = answer(m)
  if (!isObject(out)) throw new Invalid('answer')
  const labels = out.dish_type
  const all: readonly string[] = SETTINGS.dish_types
  if (!Array.isArray(labels) || labels.some((x) => !all.includes(x))) throw new Invalid('dish_type')
  const ordered = all.filter((x) => labels.includes(x))
  if (ordered.length > 3) throw new Invalid('more than 3 labels')
  if (sure && typeof out.sure !== 'boolean') throw new Invalid('sure')
  return [ordered, sure ? (out.sure as boolean) : null]
}

function parseKidlabel(m: Message): [string, boolean] {
  const out = answer(m)
  if (!isObject(out)) throw new Invalid('answer')
  if (!oneOf(out.kid_friendly, enumOf(SCHEMAS.kidlabel, 'kid_friendly'))) throw new Invalid('kid_friendly')
  if (typeof out.sure !== 'boolean') throw new Invalid('sure')
  return [out.kid_friendly as string, out.sure]
}

function parseFamilies(kind: string | undefined, m: Message): Family {
  const out = answer(m)
  if (!isKind(kind)) throw new Invalid('kind')
  if (!sameKeys(out, ['reason', 'family', 'confidence'])) throw new Invalid('fields')
  const o = out as Record<string, unknown>
  if (!oneOf(o.family, enumOf(SCHEMAS[`families_${kind}`], 'family')) || !oneOf(o.confidence, ['sure', 'unsure'])) throw new Invalid('family')
  return { family: o.family as string, confidence: o.confidence as string, reason: String(o.reason).trim() }
}

function parseGoesWith(m: Message): GoesWith {
  const out = answer(m)
  if (!sameKeys(out, SCHEMAS.goes_with.required)) throw new Invalid('fields')
  const o = out as Record<string, unknown>
  const goes: readonly string[] = SETTINGS.goes
  const gw = o.goes_with
  if (!Array.isArray(gw) || !gw.length || new Set(gw).size !== gw.length || gw.some((g) => !goes.includes(g)) || (gw.includes('any') && gw.length > 1)) {
    throw new Invalid('goes_with')
  }
  if (!oneOf(o.kind, SETTINGS.kinds) || !oneOf(o.kind_confidence, ['sure', 'unsure'])) throw new Invalid('kind')
  const moved = o.kind !== 'condiment' && o.kind_confidence === 'sure'
  return { goes_with: goes.filter((g) => gw.includes(g)), role: moved ? 'other' : 'condiment', kind: o.kind as string }
}

/** The parsed answer of one step; throws for anything but a complete, valid answer. */
export function parse(step: Step, m: Message, role?: string): Answers[Step] {
  if (step === 'pairing') return parsePairing(m)
  if (step === 'dishtype') return parseDishtype(m, true)
  if (step === 'dishtype_sonnet') return parseDishtype(m, false)
  if (step === 'kidlabel') return parseKidlabel(m)
  if (step === 'families') return parseFamilies(role, m)
  return parseGoesWith(m)
}

/** What own_tags_write gets for the recipe, or null while an answer it needs is missing. */
export function tags(r: OwnRecipe, a: Answers): Tags | null {
  const dish = 'dishtype_sonnet' in a ? a.dishtype_sonnet![0] : a.dishtype?.[0]
  if (dish == null || !a.kidlabel || (needsPairing(r) && !a.pairing)) return null
  return {
    pairing: a.pairing ? { ...a.pairing, tag_version: SETTINGS.tag_version } : null,
    family: a.families ? { family: a.families.family, sure: a.families.confidence === 'sure' } : null,
    goes_with: a.goes_with ?? null,
    dish_type: dish,
    kid_friendly: a.kidlabel[0],
    kid_sure: a.kidlabel[1],
  }
}
