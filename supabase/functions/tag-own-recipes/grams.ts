/**
 * Grams for the ingredient lines the kcal rules leave unresolved, asked in the kid label request. The instructions,
 * schema and bounds are those of the grams batch in oar_configs scripts/meal-plans/kcal/batch.py.
 */
import type { LineRow } from '../_shared/kcalLines.ts'

export const GRAMS_OUT_PER_ITEM = 70
const GRAMS_MIN = 0.5
const GRAMS_MAX = 10000
const CONFIDENCE = ['high', 'medium', 'low'] as const

export const GRAMS_SYSTEM = `In the same JSON answer, also fill "grams". You estimate the weight in grams of Danish recipe ingredient lines that a \
rule-based parser could not weigh, so a recipe app can estimate kcal per serving.

Each item gives a key, the recipe's servings, the line as printed and the catalogue ingredient it maps to. Return one \
item per key:
- key: as given.
- grams: the total grams of that ingredient the whole line means, for the whole recipe, as bought (with peel or bone \
if the line counts whole items). For a line without an amount (garnish, "til stegning", "til servering"), the amount a \
typical Danish home cook uses for that many servings. null if the line is not food or the amount cannot be judged.
- confidence: "high" for a standard piece or pack weight, "medium" for a typical amount, "low" for a guess.
- reasoning: one short sentence on the weight you used (for example "one Danish butter pack is 250 g").
Use typical Danish supermarket sizes. Do not round to make the number look precise; a plain typical value is right.`

export const GRAMS_SCHEMA = {
  type: 'array',
  items: {
    type: 'object',
    additionalProperties: false,
    required: ['key', 'grams', 'confidence', 'reasoning'],
    properties: {
      key: { type: 'string' },
      grams: { anyOf: [{ type: 'number' }, { type: 'null' }] },
      confidence: { type: 'string', enum: CONFIDENCE },
      reasoning: { type: 'string' },
    },
  },
} as const

export type Weigh = { key: string; servings: string; line: string; ingredient: string }
export type Weighed = { key: string; grams: number; confidence: (typeof CONFIDENCE)[number]; reasoning: string }
export type ModelLine = LineRow & { source?: 'model'; confidence?: string; reasoning?: string }

const keyOf = (i: number) => `l${i}`

/** The lines to ask about: unresolved by the rules, with a catalogue ingredient. */
export function toWeigh(rows: LineRow[], servings: string | null): Weigh[] {
  const n = /\d+/.exec(servings ?? '')?.[0]
  const srv = n && Number(n) > 0 ? n : '4'
  return rows.filter((x) => x.status === 'unresolved' && x.ing).map((x) => ({ key: keyOf(x.i), servings: srv, line: x.raw, ingredient: x.ing! }))
}

export const weighText = (items: Weigh[]) =>
  `Weigh these ${items.length} lines:\n${items.map((w) => JSON.stringify(w)).join('\n')}`

/** The answers in a reply that pass batch.py's checks: a key asked about, grams within bounds, a known confidence. */
export function weighed(reply: { content: { type: string; text?: string }[] }, items: Weigh[]): Weighed[] {
  const asked = new Set(items.map((w) => w.key))
  let answer: unknown
  try {
    answer = JSON.parse(reply.content.find((b) => b.type === 'text')?.text ?? '')
  } catch {
    return []
  }
  const list = answer && typeof answer === 'object' ? (answer as { grams?: unknown }).grams : null
  if (!Array.isArray(list)) return []
  return list.filter((x): x is Weighed => !!x && typeof x === 'object' && asked.has(x.key) && typeof x.grams === 'number'
    && x.grams >= GRAMS_MIN && x.grams <= GRAMS_MAX && CONFIDENCE.includes(x.confidence) && typeof x.reasoning === 'string')
}

/** The rule rows with the model's grams in place, as batch.py load writes them. */
export function withModel(rows: LineRow[], answers: Weighed[]): ModelLine[] {
  const by = new Map(answers.map((a) => [a.key, a]))
  return rows.map((x) => {
    const a = x.status === 'unresolved' && x.ing ? by.get(keyOf(x.i)) : undefined
    return a ? { ...x, status: 'grams', grams: a.grams, rule: 'model', source: 'model', confidence: a.confidence, reasoning: a.reasoning } : x
  })
}
