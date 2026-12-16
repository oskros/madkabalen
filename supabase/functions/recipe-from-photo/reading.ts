export const MODEL = 'claude-opus-5-5'
export const MAX_TOKENS = 16000
/** Claude Opus 5.5, USD per million tokens. */
const PRICE = { input: 4, output: 20 }

const CONF = { type: 'string', enum: ['high', 'medium', 'low'] } as const
const DOUBTS = {
  type: 'array',
  items: {
    type: 'object',
    properties: { word: { type: 'string' }, alternative: { type: 'string' } },
    required: ['word', 'alternative'],
    additionalProperties: false,
  },
} as const
const MEAL_TYPES = ['main', 'side', 'condiment', 'dessert', 'appetizer', 'smorrebrod', 'baking', 'drink', 'snack', 'breakfast', 'other'] as const
const MINUTES = { anyOf: [{ type: 'integer' }, { type: 'null' }] } as const

export const SCHEMA = {
  type: 'object',
  properties: {
    page_rotation_degrees: { type: 'integer', enum: [0, 90, 180, 270] },
    name: { type: 'string' },
    name_confidence: CONF,
    name_doubts: DOUBTS,
    servings: { anyOf: [{ type: 'integer' }, { type: 'null' }] },
    servings_text: { type: 'string' },
    meal_type: { type: 'string', enum: MEAL_TYPES },
    times: {
      type: 'object',
      properties: {
        active_minutes: MINUTES,
        passive_minutes: MINUTES,
        pre_prep: { type: 'string', enum: ['none', '1h_before', 'overnight', 'day_before'] },
        source_text: { type: 'string' },
      },
      required: ['active_minutes', 'passive_minutes', 'pre_prep', 'source_text'],
      additionalProperties: false,
    },
    ingredients: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          group: { type: 'string' },
          quantity: { type: 'string' },
          unit: { type: 'string' },
          item: { type: 'string' },
          name: { type: 'string' },
          note: { type: 'string' },
          confidence: CONF,
          doubts: DOUBTS,
        },
        required: ['group', 'quantity', 'unit', 'item', 'name', 'note', 'confidence', 'doubts'],
        additionalProperties: false,
      },
    },
    steps: {
      type: 'array',
      items: {
        type: 'object',
        properties: { group: { type: 'string' }, text: { type: 'string' }, confidence: CONF, doubts: DOUBTS },
        required: ['group', 'text', 'confidence', 'doubts'],
        additionalProperties: false,
      },
    },
    other_text: {
      type: 'array',
      items: {
        type: 'object',
        properties: { text: { type: 'string' }, kind: { type: 'string', enum: ['serving', 'signoff', 'other'] } },
        required: ['text', 'kind'],
        additionalProperties: false,
      },
    },
    dish_photos: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          x: { type: 'integer' },
          y: { type: 'integer' },
          width: { type: 'integer' },
          height: { type: 'integer' },
          shows: { type: 'string', enum: ['finished_dish', 'ingredients', 'cooking', 'other'] },
        },
        required: ['x', 'y', 'width', 'height', 'shows'],
        additionalProperties: false,
      },
    },
    dish_photo_pick: { anyOf: [{ type: 'integer' }, { type: 'null' }] },
  },
  required: ['page_rotation_degrees', 'name', 'name_confidence', 'name_doubts', 'servings', 'servings_text', 'meal_type', 'times',
    'ingredients', 'steps', 'other_text', 'dish_photos', 'dish_photo_pick'],
  additionalProperties: false,
} as const

export const SYSTEM = `You transcribe a photo of one handwritten or printed Danish recipe page, often from a family notebook, into a structured recipe for a meal-planning app. The photo may be rotated; read it in whatever orientation makes the text upright and report the rotation you applied in page_rotation_degrees.

Transcribe, do not edit:
- Keep every word exactly as written: Danish, the writer's own wording, spelling and punctuation. Do not translate, correct, complete, reword or "improve" anything.
- Output only what is written on the page. Never add an ingredient, step, quantity, time or serving count that is not on the page. A drawing is not text: ignore illustrations and photos.
- When a word or number is hard to read, give your best reading, set confidence to "medium" or "low", and list it in doubts: "word" is the uncertain word exactly as you wrote it in the field, "alternative" is the most likely other reading, or "" when you have none. Leave doubts empty when everything is clear.

Ingredients: one entry per ingredient, in page order.
- quantity: the amount exactly as written ("250", "½", "5-6", "1-2"), or "" when the line has no amount ("oregano", "salt og peber").
- unit: the unit exactly as written ("g", "ds.", "spsk", "stilke", "dl", "fed", "stk."), or "".
- item: the rest of the line exactly as written, including descriptors ("tørrede abrikoser", "skinke i strimler", "olivenolie til stegning"). Keep parentheses and "evt." as written.
- name: the words of item that name the ingredient itself, as written ("skinke" in "skinke i strimler", "peber" in "friskkværnet peber", "tomatpuré" in "tomatpuré (ca. 140g)", "røde peberfrugter" in "røde peberfrugter").
- note: the words of item that are not in name, as written ("i strimler", "friskkværnet", "(ca. 140g)", "til stegning"), "" when none.
- A line that names more than one ingredient ("salt og peber") becomes one entry per ingredient, each with the same quantity, unit and item, and its own name ("salt", then "peber").
- A footnote on the page that belongs to a line (a line marked "*" and the text by the matching "*"): add the footnote text exactly as written to that line's note, after any other note, and leave the mark out of name.
- group: the section heading the line sits under when the ingredient list is split into sections (for example "DEJ", "FYLD"), as written; "" when there are no sections.

Steps: the method text in reading order, one entry per sentence or short instruction, wording exactly as written. group: the method's section heading as written, "" when none.

other_text: any other written text that is neither an ingredient line, a method step nor a footnote you put in a note, exactly as written, with its kind: "serving" for serving suggestions ("Kan serveres med:" and the list that follows, as one entry), "signoff" for greetings and sign-offs ("Velbekomme", smileys), "other" for anything else. Do not repeat the title or the INGREDIENSER heading here.

name: the recipe title as written. servings / servings_text: only if the page states a number of servings or portions; otherwise null and "". times: minutes only when the page states a time for the whole recipe or a step (active = hands-on cooking, passive = waiting such as rising, soaking, simmering, baking); null when not stated; source_text quotes the words the times come from. pre_prep: "overnight" or "day_before" only when the page says to start that early, otherwise "none". meal_type: your best classification of the dish: main (dinner dish), side, condiment (dip, sauce, dressing), dessert, appetizer, smorrebrod (open sandwiches and cold cuts), baking (bread, buns, cakes, biscuits), drink, snack (sweets and snacks), breakfast, other.

Dish photos: when a second image is given, it is the facing page of the notebook, with one or more photos glued or printed on it. For each photo on that second image give its bounding box as absolute pixel coordinates of the second image as sent (x and y of the top left corner, width and height), tight around the photo, and what it shows: "finished_dish" for the dish ready to eat, "ingredients", "cooking" for a step on the way (dough, unbaked, in the pan), "other". dish_photo_pick is the index in dish_photos of the photo that best shows the finished dish, or null when none does. With no second image, dish_photos is [] and dish_photo_pick is null.`

export type Media = 'image/jpeg' | 'image/webp' | 'image/png'
export const MEDIA: readonly Media[] = ['image/jpeg', 'image/webp', 'image/png']
export type Image = { data: string; type: Media; width: number; height: number }

export type Params = {
  model: string
  max_tokens: number
  system: string
  output_config: { format: { type: 'json_schema'; schema: unknown } }
  messages: { role: 'user'; content: ({ type: 'image'; source: { type: 'base64'; media_type: Media; data: string } } | { type: 'text'; text: string })[] }[]
}
export type Usage = { input_tokens: number; output_tokens: number; cache_creation_input_tokens?: number | null; cache_read_input_tokens?: number | null }
export type Message = { stop_reason: string | null; content: { type: string; text?: string }[]; usage?: Usage }

const image = (i: Image) => ({ type: 'image' as const, source: { type: 'base64' as const, media_type: i.type, data: i.data } })

export function request(page: Image, dish: Image | null): Params {
  const content: Params['messages'][number]['content'] = [image(page)]
  if (dish) content.push(image(dish), { type: 'text', text: `The first image is the recipe page. The second image, ${dish.width} x ${dish.height} pixels, is the facing page with the dish photos. Transcribe the recipe page and give the boxes of the photos on the second image.` })
  else content.push({ type: 'text', text: 'Transcribe this recipe page.' })
  return {
    model: MODEL,
    max_tokens: MAX_TOKENS,
    system: SYSTEM,
    output_config: { format: { type: 'json_schema', schema: SCHEMA } },
    messages: [{ role: 'user', content }],
  }
}

export const costOf = (u: Usage | undefined) => (u ? (u.input_tokens * PRICE.input + u.output_tokens * PRICE.output) / 1e6 : 0)

export type Confidence = 'high' | 'medium' | 'low'
export type Doubt = { word: string; alternative: string }
export type ReadLine = { group: string; quantity: string; unit: string; item: string; name: string; note: string; confidence: Confidence; doubts: Doubt[] }
export type ReadStep = { group: string; text: string; confidence: Confidence; doubts: Doubt[] }
export type DishBox = { x: number; y: number; width: number; height: number; shows: 'finished_dish' | 'ingredients' | 'cooking' | 'other' }
export type Reading = {
  name: string
  name_confidence: Confidence
  name_doubts: Doubt[]
  servings: number | null
  meal_type: typeof MEAL_TYPES[number]
  times: { active_minutes: number | null; passive_minutes: number | null; pre_prep: 'none' | '1h_before' | 'overnight' | 'day_before' }
  ingredients: ReadLine[]
  steps: ReadStep[]
  other_text: { text: string; kind: 'serving' | 'signoff' | 'other' }[]
  dish_photos: DishBox[]
  dish_photo_pick: number | null
}

export type Outcome = { ok: true; reading: Reading } | { ok: false; outcome: 'refused' | 'too_long' | 'unreadable' }

const TEXT_MAX = 1000
const LINES_MAX = 60
const STEPS_MAX = 60
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const str = (v: unknown) => (typeof v === 'string' ? v.slice(0, TEXT_MAX) : '')
const conf = (v: unknown): Confidence => (v === 'medium' || v === 'low' ? v : 'high')
const int = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) ? v : null)
const doubts = (v: unknown): Doubt[] => (Array.isArray(v) ? v.filter(isObject).map((d) => ({ word: str(d.word), alternative: str(d.alternative) })).filter((d) => d.word) : [])
const oneOf = <T extends string>(v: unknown, all: readonly T[], fallback: T): T => (all.includes(v as T) ? (v as T) : fallback)

/** The answer as the app reads it, or why there is none. Anything the schema should have ruled out reads as unreadable. */
export function readAnswer(m: Message): Outcome {
  if (m.stop_reason === 'refusal') return { ok: false, outcome: 'refused' }
  if (m.stop_reason === 'max_tokens') return { ok: false, outcome: 'too_long' }
  const text = m.content.find((b) => b.type === 'text')?.text
  let out: unknown
  try {
    out = text === undefined ? null : JSON.parse(text)
  } catch {
    out = null
  }
  if (m.stop_reason !== 'end_turn' || !isObject(out) || !Array.isArray(out.ingredients) || !Array.isArray(out.steps) || !isObject(out.times)) {
    return { ok: false, outcome: 'unreadable' }
  }
  const times = out.times
  const photos = (Array.isArray(out.dish_photos) ? out.dish_photos : []).filter(isObject).map((b) => ({
    x: int(b.x) ?? 0, y: int(b.y) ?? 0, width: int(b.width) ?? 0, height: int(b.height) ?? 0,
    shows: oneOf(b.shows, ['finished_dish', 'ingredients', 'cooking', 'other'] as const, 'other'),
  }))
  const pick = int(out.dish_photo_pick)
  return {
    ok: true,
    reading: {
      name: str(out.name),
      name_confidence: conf(out.name_confidence),
      name_doubts: doubts(out.name_doubts),
      servings: int(out.servings),
      meal_type: oneOf(out.meal_type, MEAL_TYPES, 'main'),
      times: {
        active_minutes: int(times.active_minutes),
        passive_minutes: int(times.passive_minutes),
        pre_prep: oneOf(times.pre_prep, ['none', '1h_before', 'overnight', 'day_before'] as const, 'none'),
      },
      ingredients: out.ingredients.filter(isObject).slice(0, LINES_MAX).map((l) => ({
        group: str(l.group), quantity: str(l.quantity), unit: str(l.unit), item: str(l.item), name: str(l.name), note: str(l.note),
        confidence: conf(l.confidence), doubts: doubts(l.doubts),
      })),
      steps: out.steps.filter(isObject).slice(0, STEPS_MAX).map((s) => ({ group: str(s.group), text: str(s.text), confidence: conf(s.confidence), doubts: doubts(s.doubts) })),
      other_text: (Array.isArray(out.other_text) ? out.other_text : []).filter(isObject).map((o) => ({ text: str(o.text), kind: oneOf(o.kind, ['serving', 'signoff', 'other'] as const, 'other') })).filter((o) => o.text),
      dish_photos: photos,
      dish_photo_pick: pick !== null && pick >= 0 && pick < photos.length ? pick : null,
    },
  }
}
