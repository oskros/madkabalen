import Anthropic from 'npm:@anthropic-ai/sdk@1.17.0'
import { createClient } from 'npm:@supabase/supabase-js@2.120.0'

const DAILY_LIMIT = 20
const MODEL = 'claude-opus-5-5'
const ORIGINS = ['https://oskros.github.io', 'http://localhost:5173', 'http://localhost:5180', 'http://localhost:4173']

let cors: Record<string, string> = {}
function corsFor(req: Request) {
  const origin = req.headers.get('Origin') ?? ''
  return {
    'Access-Control-Allow-Origin': ORIGINS.includes(origin) ? origin : ORIGINS[0],
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    Vary: 'Origin',
  }
}

type SlotIn = { day: number; main_id: string | null; side_id: string | null; locked: boolean }
type Body = { text: string; settings: { maxMinutes: number | null; avoid: string[] }; slots: SlotIn[] }

const isId = (x: unknown) => x === null || (typeof x === 'string' && /^[\w.-]{1,120}$/.test(x))
const isWord = (x: unknown) => typeof x === 'string' && x.length >= 2 && x.length <= 30

function parseBody(raw: unknown): Body | null {
  if (!raw || typeof raw !== 'object') return null
  const b = raw as Record<string, unknown>
  const settings = (b.settings ?? {}) as Record<string, unknown>
  const slots = b.slots
  if (typeof b.text !== 'string' || !Array.isArray(slots) || slots.length < 1 || slots.length > 7) return null
  const days = new Set<number>()
  for (const s of slots as Record<string, unknown>[]) {
    if (!s || typeof s !== 'object') return null
    if (!Number.isInteger(s.day) || (s.day as number) < 1 || (s.day as number) > 7 || days.has(s.day as number)) return null
    if (!isId(s.main_id ?? null) || !isId(s.side_id ?? null) || typeof s.locked !== 'boolean') return null
    days.add(s.day as number)
  }
  const maxMinutes = settings.maxMinutes ?? null
  if (maxMinutes !== null && (!Number.isInteger(maxMinutes) || (maxMinutes as number) < 5 || (maxMinutes as number) > 300)) return null
  const avoid = settings.avoid ?? []
  if (!Array.isArray(avoid) || avoid.length > 10 || !avoid.every(isWord)) return null
  return {
    text: b.text,
    settings: { maxMinutes: maxMinutes as number | null, avoid: avoid as string[] },
    slots: (slots as SlotIn[]).map((s) => ({ day: s.day, main_id: s.main_id ?? null, side_id: s.side_id ?? null, locked: s.locked })),
  }
}

const words = (xs: string[], n: number) => xs.map((x) => x.trim().toLowerCase()).filter(isWord).slice(0, n)
type Candidate = { id: string; name: string; active_minutes: number; heroes: string[]; proteins: string[]; is_vegetarian: boolean }

const dishTypes = ['ovnret', 'salat', 'pasta', 'gryderet', 'sandwich', 'grillet', 'suppe', 'karry', 'risotto', 'frikadelle', 'pizza', 'wok', 'burger', 'tærte', 'bowl', 'omelet']

const interpretSchema = {
  type: 'object',
  properties: {
    days: { type: 'array', items: { type: 'integer' } },
    keywords: { type: 'array', items: { type: 'string' } },
    dish_types: { type: 'array', items: { type: 'string', enum: dishTypes } },
    vegetarian: { type: 'boolean' },
    max_minutes: { type: ['integer', 'null'] },
    avoid: { type: 'array', items: { type: 'string' } },
  },
  required: ['days', 'keywords', 'dish_types', 'vegetarian', 'max_minutes', 'avoid'],
  additionalProperties: false,
}

const chooseSchema = {
  type: 'object',
  properties: {
    picks: {
      type: 'array',
      items: {
        type: 'object',
        properties: { day: { type: 'integer' }, recipe_id: { type: 'string' } },
        required: ['day', 'recipe_id'],
        additionalProperties: false,
      },
    },
    note: { type: 'string' },
  },
  required: ['picks', 'note'],
  additionalProperties: false,
}

const interpretPrompt = `Du oversætter et ønske til en ugentlig madplan til søgefiltre. Opskrifterne er danske.

Felter:
- days: hvilke dage ønsket gælder. Kun dage fra listen over ulåste dage. Nævner ønsket ingen dag, så vælg de ulåste dage det mest naturligt gælder (én dag ved fx "noget asiatisk", flere ved fx "mere suppe denne uge").
- keywords: 3-10 danske ord der kan stå i en opskrifts navn, tags eller ingredienser, fx for asiatisk: wok, karry, nudler, ingefær, soja, teriyaki, thai, kimchi. Tom liste hvis ønsket kun handler om tid eller kosthold.
- dish_types: kun hvis ønsket tydeligt peger på en rettype.
- vegetarian: true kun hvis ønsket beder om vegetar.
- max_minutes: kun hvis ønsket nævner tid, fx "hurtig" = 25.
- avoid: ord for noget ønsket vil undgå, fx "fisk", "kød", "svampe".`

const choosePrompt = `Du vælger retter til en dansk ugeplan ud fra et ønske. Vælg præcis én opskrift pr. dag fra kandidaterne til den dag, så den passer bedst til ønsket og ikke gentager hovedingredienser eller protein fra resten af ugen.

note: én kort sætning på dansk til brugeren om hvad der blev byttet, fx "Dag 3 er nu bami goreng med kylling." Ingen udråbstegn, ingen indledning.`

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
}

async function structured<T>(client: Anthropic, system: string, user: string, schema: object): Promise<T> {
  const res = await client.beta.messages.create({
    model: MODEL,
    max_tokens: 800,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'low', format: { type: 'json_schema', schema } },
    system,
    messages: [{ role: 'user', content: user }],
  } as Anthropic.Beta.Messages.MessageCreateParamsNonStreaming)
  if (res.stop_reason === 'refusal') throw new Error('refused')
  const text = res.content.find((b) => b.type === 'text')
  if (!text || text.type !== 'text') throw new Error('no answer')
  return JSON.parse(text.text) as T
}

Deno.serve(async (req) => {
  cors = corsFor(req)
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json(405, { error: 'Kun POST.' })
  if (Number(req.headers.get('Content-Length') ?? 0) > 8000) return json(413, { error: 'Ønsket er for langt.' })
  try {
    return await handle(req)
  } catch (e) {
    console.error('wish failed', e)
    if (e instanceof Anthropic.RateLimitError) return json(503, { error: 'Claude har travlt. Prøv igen om lidt.' })
    if (e instanceof Anthropic.AuthenticationError) return json(500, { error: 'Ønsker er ikke sat op endnu.' })
    if (e instanceof Anthropic.APIError) return json(502, { error: 'Claude svarede ikke. Prøv igen.' })
    return json(500, { error: 'Ønsket kunne ikke klares. Prøv at skrive det anderledes.' })
  }
})

async function handle(req: Request) {
  const auth = req.headers.get('Authorization')
  if (!auth) return json(401, { error: 'Log ind igen.' })
  const userDb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: auth } },
  })
  const adminDb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

  const { data: household, error: householdError } = await userDb.rpc('my_household')
  if (householdError) return json(401, { error: 'Log ind igen.' })
  if (!household) return json(403, { error: 'Du er ikke med i en husstand.' })

  const raw = await req.text()
  if (raw.length > 8000) return json(413, { error: 'Ønsket er for langt.' })
  let parsed: unknown = null
  try {
    parsed = JSON.parse(raw)
  } catch {
    return json(400, { error: 'Ugyldigt ønske.' })
  }
  const body = parseBody(parsed)
  if (!body) return json(400, { error: 'Ugyldigt ønske.' })
  const text = body.text.trim().slice(0, 300)
  if (!text) return json(400, { error: 'Skriv et ønske.' })
  const open = body.slots.filter((s) => !s.locked).map((s) => s.day)
  if (open.length === 0) return json(400, { error: 'Alle dage er låst. Lås en dag op først.' })

  const apiKey = Deno.env.get('ANTHROPIC_API_KEY')
  if (!apiKey) return json(503, { error: 'Ønsker er ikke sat op endnu.' })

  const { data: reserved, error: reserveError } = await adminDb.rpc('reserve_wish', { p_household: household })
  if (reserveError) throw reserveError
  if (reserved === -1) return json(403, { error: 'Ønsker er ikke slået til for jeres husstand.' })
  if (reserved === -2) return json(429, { error: 'Der er brugt for mange ønsker i dag. Prøv igen i morgen.' })
  if (reserved === -3) return json(429, { error: `I har brugt dagens ${DAILY_LIMIT} ønsker. Prøv igen i morgen.` })
  const remaining = Math.max(0, DAILY_LIMIT - (reserved as number))

  const planIds = body.slots.flatMap((s) => [s.main_id, s.side_id]).filter((x): x is string => Boolean(x))
  const { data: current, error: cardsError } = await userDb.rpc('recipe_cards', { p_ids: planIds })
  if (cardsError) throw cardsError
  const cards = new Map<string, Candidate>((current ?? []).map((r: Candidate) => [r.id, r]))
  const planText = body.slots
    .map((s) => `Dag ${s.day}${s.locked ? ' (låst)' : ''}: ${s.main_id ? cards.get(s.main_id)?.name ?? '?' : 'tom'}`)
    .join('\n')

  const client = new Anthropic({ apiKey })
  const filters = await structured<{
    days: number[]; keywords: string[]; dish_types: string[]; vegetarian: boolean; max_minutes: number | null; avoid: string[]
  }>(client, interpretPrompt, `Ugeplan:\n${planText}\n\nUlåste dage: ${open.join(', ')}\n\nØnske: ${text}`, interpretSchema)

  const days = [...new Set(filters.days.filter((d) => open.includes(d)))]
  if (days.length === 0) days.push(open[0])
  const avoid = words([...body.settings.avoid, ...filters.avoid], 20)
  const maxMinutes = Number.isInteger(filters.max_minutes) && filters.max_minutes! >= 5 ? Math.min(filters.max_minutes!, 300) : body.settings.maxMinutes

  const query = (keywords: string[] | null) =>
    userDb.rpc('plan_candidates', {
      p_meal_type: 'main',
      p_max_minutes: maxMinutes,
      p_vegetarian: filters.vegetarian === true,
      p_dish: filters.dish_types.length ? filters.dish_types.filter((d) => dishTypes.includes(d)) : null,
      p_avoid: avoid.length ? avoid : null,
      p_keywords: keywords,
      p_exclude: planIds,
      p_limit: 12 * days.length,
    })
  const keywords = words(filters.keywords, 10)
  let { data: candidates, error: candidatesError } = await query(keywords.length ? keywords : null)
  if (candidatesError) throw candidatesError
  if (!candidates?.length) ({ data: candidates, error: candidatesError } = await query(null))
  if (candidatesError) throw candidatesError
  if (!candidates?.length) return json(200, { slots: [], note: 'Ingen opskrifter passede til ønsket.', remaining })

  const others = body.slots.filter((s) => !days.includes(s.day) && s.main_id).map((s) => cards.get(s.main_id!)).filter(Boolean) as Candidate[]
  const list = (candidates as Candidate[])
    .map((c) => `${c.id} | ${c.name} | ${c.active_minutes || '?'} min | ${[...c.proteins, ...c.heroes].slice(0, 6).join(', ')}`)
    .join('\n')
  const choice = await structured<{ picks: { day: number; recipe_id: string }[]; note: string }>(
    client,
    choosePrompt,
    `Ønske: ${text}\nDage der skal vælges: ${days.join(', ')}\n\nResten af ugen:\n${others.map((o) => `- ${o.name} (${[...o.proteins, ...o.heroes].join(', ')})`).join('\n') || '- intet'}\n\nKandidater (id | navn | tid | ingredienser):\n${list}`,
    chooseSchema,
  )

  const valid = new Set((candidates as Candidate[]).map((c) => c.id))
  const seen = new Set<string>()
  const usedDays = new Set<number>()
  const picks = choice.picks.filter(
    (p) => days.includes(p.day) && !usedDays.has(p.day) && valid.has(p.recipe_id) && !seen.has(p.recipe_id) && seen.add(p.recipe_id) && usedDays.add(p.day),
  )
  return json(200, {
    slots: picks.map((p) => ({ day: p.day, main_id: p.recipe_id, side_id: null })),
    note: String(choice.note ?? '').slice(0, 200),
    remaining,
  })
}
