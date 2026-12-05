import Anthropic from 'npm:@anthropic-ai/sdk@^1.17'
import { createClient } from 'npm:@supabase/supabase-js@2'

const DAILY_LIMIT = 20
const GLOBAL_DAILY_LIMIT = 100
const MODEL = 'claude-opus-5-5'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

type SlotIn = { day: number; main_id: string | null; side_id: string | null; locked: boolean }
type Body = { text: string; settings: { maxMinutes: number | null; avoid: string[] }; slots: SlotIn[] }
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
    max_tokens: 4000,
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
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })

  const auth = req.headers.get('Authorization')
  if (!auth) return json(401, { error: 'Log ind igen.' })
  const userDb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: auth } },
  })
  const adminDb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

  const { data: household } = await userDb.rpc('my_household')
  if (!household) return json(403, { error: 'Du er ikke med i en husstand.' })

  const body = (await req.json()) as Body
  const text = (body.text ?? '').trim().slice(0, 300)
  if (!text) return json(400, { error: 'Skriv et ønske.' })
  const open = body.slots.filter((s) => !s.locked).map((s) => s.day)
  if (open.length === 0) return json(400, { error: 'Alle dage er låst. Lås en dag op først.' })

  const { data: access } = await adminDb.from('households').select('llm_enabled').eq('id', household).single()
  if (!access?.llm_enabled) return json(403, { error: 'Ønsker er ikke slået til for jeres husstand.' })

  const today = new Date().toISOString().slice(0, 10)
  const { data: allToday } = await adminDb.from('wish_usage').select('count').eq('day', today)
  const totalToday = (allToday ?? []).reduce((n: number, r: { count: number }) => n + r.count, 0)
  if (totalToday >= GLOBAL_DAILY_LIMIT) return json(429, { error: 'Der er brugt for mange ønsker i dag. Prøv igen i morgen.' })
  const { data: usage } = await adminDb.from('wish_usage').select('count').eq('household_id', household).eq('day', today).maybeSingle()
  const used = usage?.count ?? 0
  if (used >= DAILY_LIMIT) return json(429, { error: `I har brugt dagens ${DAILY_LIMIT} ønsker. Prøv igen i morgen.` })

  const planIds = body.slots.flatMap((s) => [s.main_id, s.side_id]).filter((x): x is string => Boolean(x))
  const { data: current } = await userDb.rpc('recipe_cards', { p_ids: planIds })
  const cards = new Map<string, Candidate>((current ?? []).map((r: Candidate) => [r.id, r]))
  const planText = body.slots
    .map((s) => `Dag ${s.day}${s.locked ? ' (låst)' : ''}: ${s.main_id ? cards.get(s.main_id)?.name ?? '?' : 'tom'}`)
    .join('\n')

  const apiKey = Deno.env.get('ANTHROPIC_API_KEY')
  if (!apiKey) return json(503, { error: 'Ønsker er ikke sat op endnu.' })
  const client = new Anthropic({ apiKey })
  try {
    const filters = await structured<{
      days: number[]; keywords: string[]; dish_types: string[]; vegetarian: boolean; max_minutes: number | null; avoid: string[]
    }>(client, interpretPrompt, `Ugeplan:\n${planText}\n\nUlåste dage: ${open.join(', ')}\n\nØnske: ${text}`, interpretSchema)

    const days = filters.days.filter((d) => open.includes(d))
    if (days.length === 0) days.push(open[0])

    const query = (keywords: string[] | null) =>
      userDb.rpc('plan_candidates', {
        p_meal_type: 'main',
        p_max_minutes: filters.max_minutes ?? body.settings.maxMinutes,
        p_vegetarian: filters.vegetarian,
        p_dish: filters.dish_types.length ? filters.dish_types : null,
        p_avoid: [...body.settings.avoid, ...filters.avoid].length ? [...body.settings.avoid, ...filters.avoid] : null,
        p_keywords: keywords,
        p_exclude: planIds,
        p_limit: 12 * days.length,
      })
    let { data: candidates } = await query(filters.keywords.length ? filters.keywords.map((k) => k.toLowerCase()) : null)
    if (!candidates?.length) ({ data: candidates } = await query(null))
    if (!candidates?.length) return json(200, { slots: [], note: 'Ingen opskrifter passede til ønsket.', remaining: DAILY_LIMIT - used - 1 })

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

    await adminDb.from('wish_usage').upsert({ household_id: household, day: today, count: used + 1 })
    const valid = new Set((candidates as Candidate[]).map((c) => c.id))
    const seen = new Set<string>()
    const picks = choice.picks.filter((p) => days.includes(p.day) && valid.has(p.recipe_id) && !seen.has(p.recipe_id) && seen.add(p.recipe_id))
    return json(200, {
      slots: picks.map((p) => ({ day: p.day, main_id: p.recipe_id, side_id: null })),
      note: choice.note,
      remaining: DAILY_LIMIT - used - 1,
    })
  } catch (e) {
    console.error('wish failed', e)
    if (e instanceof Anthropic.RateLimitError) return json(503, { error: 'Claude har travlt. Prøv igen om lidt.' })
    if (e instanceof Anthropic.AuthenticationError) return json(500, { error: 'Ønsker er ikke sat op endnu.' })
    if (e instanceof Anthropic.APIError) return json(502, { error: 'Claude svarede ikke. Prøv igen.' })
    return json(500, { error: 'Ønsket kunne ikke klares. Prøv at skrive det anderledes.' })
  }
})
