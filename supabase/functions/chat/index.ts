import Anthropic from 'npm:@anthropic-ai/sdk@1.17.0'
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.120.0'
import { addUsage, costMicroUsd, historyText, noUsage, validPicks, type ChatLine, type Usage } from './logic.ts'

const MODEL = 'claude-haiku-5-5'
const ORIGINS = ['https://oskros.github.io', 'http://localhost:5173', 'http://localhost:5180', 'http://localhost:4173']
const MAX_TEXT = 500

let cors: Record<string, string> = {}
function corsFor(req: Request) {
  const origin = req.headers.get('Origin') ?? ''
  return {
    'Access-Control-Allow-Origin': ORIGINS.includes(origin) ? origin : ORIGINS[0],
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    Vary: 'Origin',
  }
}

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
}

type Card = { id: string; name: string; active_minutes: number; heroes: string[]; proteins: string[]; needs_side: boolean }
type SlotRow = { day: number; main_id: string | null; side_id: string | null; locked: boolean }
type Change = { day: number; part: 'main' | 'side'; recipe_id: string; from: string | null; to: string }

const dishTypes = ['ovnret', 'salat', 'pasta', 'gryderet', 'sandwich', 'grillet', 'suppe', 'karry', 'risotto', 'frikadelle', 'pizza', 'wok', 'burger', 'tærte', 'bowl', 'omelet']

const interpretSchema = {
  type: 'object',
  properties: {
    reply_only: { type: 'boolean' },
    reply: { type: 'string' },
    part: { type: 'string', enum: ['main', 'side'] },
    days: { type: 'array', items: { type: 'integer' } },
    keywords: { type: 'array', items: { type: 'string' } },
    dish_types: { type: 'array', items: { type: 'string', enum: dishTypes } },
    vegetarian: { type: 'boolean' },
    max_minutes: { type: ['integer', 'null'] },
    avoid: { type: 'array', items: { type: 'string' } },
  },
  required: ['reply_only', 'reply', 'part', 'days', 'keywords', 'dish_types', 'vegetarian', 'max_minutes', 'avoid'],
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
    reply: { type: 'string' },
  },
  required: ['picks', 'reply'],
  additionalProperties: false,
}

const interpretPrompt = `Du hjælper en familie med at rette deres ugentlige madplan i en chat. Opskrifterne er danske. Du får ugeplanen, de seneste beskeder og den nye besked, og afgør hvad der skal ske.

Felter:
- reply_only: true hvis den nye besked er et spørgsmål, en tak eller andet der ikke kræver at retter byttes, eller hvis den kun vil ændre beholdte dage. Ellers false.
- reply: kun når reply_only er true: et kort svar på dansk, højst to sætninger. Beholdte dage kan ikke ændres; sig at man skal fjerne "Behold" først. Ellers tom streng.
- part: "side" hvis beskeden handler om tilbehøret, ellers "main".
- days: hvilke dage der skal byttes. Kun dage fra listen over dage der må ændres. Nævner beskeden ingen dag, så vælg de dage den mest naturligt gælder (én dag ved fx "noget asiatisk", flere ved fx "mere suppe denne uge"). Brug samtalen til at forstå "den", "i stedet" og lignende.
- keywords: 3-10 danske ord der kan stå i en opskrifts navn, tags eller ingredienser, fx for asiatisk: wok, karry, nudler, ingefær, soja, teriyaki, thai, kimchi. Tom liste hvis ønsket kun handler om tid eller kosthold.
- dish_types: kun hvis beskeden tydeligt peger på en rettype.
- vegetarian: true kun hvis beskeden beder om vegetar.
- max_minutes: kun hvis beskeden nævner tid, fx "hurtig" = 25.
- avoid: ord for noget beskeden vil undgå, fx "fisk", "kød", "svampe".`

const choosePrompt = `Du vælger retter til en dansk ugeplan i en chat. Vælg præcis én opskrift pr. dag fra kandidaterne, så den passer bedst til beskeden og samtalen og ikke gentager hovedingredienser eller protein fra resten af ugen.

reply: en eller to korte sætninger på dansk til familien om hvad der blev byttet, fx "Dag 3 er nu bami goreng med kylling." Ingen udråbstegn, ingen indledning.`

class Refused extends Error {}

async function structured<T>(client: Anthropic, system: string, user: string, schema: object, maxTokens: number, usage: { total: Usage }): Promise<T> {
  const res = await client.messages.create({
    model: MODEL,
    max_tokens: maxTokens,
    thinking: { type: 'disabled' },
    output_config: { effort: 'low', format: { type: 'json_schema', schema } },
    system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: user }],
  } as unknown as Anthropic.Messages.MessageCreateParamsNonStreaming)
  const u = res.usage as unknown as Record<string, number | null>
  usage.total = addUsage(usage.total, {
    input: u.input_tokens ?? 0,
    output: u.output_tokens ?? 0,
    cacheRead: u.cache_read_input_tokens ?? 0,
    cacheWrite: u.cache_creation_input_tokens ?? 0,
  })
  if (res.stop_reason === 'refusal') throw new Refused()
  const text = res.content.find((b) => b.type === 'text')
  if (!text || text.type !== 'text') throw new Error('no answer')
  return JSON.parse(text.text) as T
}

Deno.serve(async (req) => {
  cors = corsFor(req)
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json(405, { error: 'Kun POST.' })
  if (Number(req.headers.get('Content-Length') ?? 0) > 4000) return json(413, { error: 'Beskeden er for lang.' })
  try {
    return await handle(req)
  } catch (e) {
    console.error('chat failed', e)
    if (e instanceof Refused) return json(422, { error: 'Claude ville ikke svare på det. Prøv at skrive det anderledes.' })
    if (e instanceof Anthropic.RateLimitError) return json(503, { error: 'Claude har travlt. Prøv igen om lidt.' })
    if (e instanceof Anthropic.AuthenticationError) return json(500, { error: 'Claude er ikke sat op endnu.' })
    if (e instanceof Anthropic.APIError) return json(502, { error: 'Claude svarede ikke. Prøv igen.' })
    return json(500, { error: 'Det gik galt. Prøv at skrive det anderledes.' })
  }
})

async function budgetOf(db: SupabaseClient) {
  const { data } = await db.rpc('my_llm_budget')
  const row = Array.isArray(data) ? data[0] : null
  return row ? { spent: Number(row.spent_micro_usd), budget: Number(row.budget_micro_usd) } : null
}

async function handle(req: Request) {
  const auth = req.headers.get('Authorization')
  if (!auth) return json(401, { error: 'Log ind igen.' })
  const userDb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: auth } },
  })
  const adminDb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

  const { data: userData, error: userError } = await userDb.auth.getUser()
  if (userError || !userData?.user) return json(401, { error: 'Log ind igen.' })
  const userId = userData.user.id
  const { data: household, error: householdError } = await userDb.rpc('my_household')
  if (householdError) return json(401, { error: 'Log ind igen.' })
  if (!household) return json(403, { error: 'Du er ikke med i en familie.' })

  let body: { plan_id?: unknown; text?: unknown }
  try {
    body = JSON.parse(await req.text())
  } catch {
    return json(400, { error: 'Ugyldig besked.' })
  }
  const planId = typeof body.plan_id === 'string' && /^[0-9a-f-]{36}$/i.test(body.plan_id) ? body.plan_id : null
  const text = typeof body.text === 'string' ? body.text.trim().slice(0, MAX_TEXT) : ''
  if (!planId) return json(400, { error: 'Ugyldig plan.' })
  if (!text) return json(400, { error: 'Skriv en besked.' })

  const { data: plan, error: planError } = await userDb.from('plans').select('id, household_id, settings').eq('id', planId).maybeSingle()
  if (planError) throw planError
  if (!plan || plan.household_id !== household) return json(404, { error: 'Planen findes ikke.' })
  const { data: slotRows, error: slotsError } = await userDb.from('plan_slots').select('day, main_id, side_id, locked').eq('plan_id', planId).order('day')
  if (slotsError) throw slotsError
  const slots = (slotRows ?? []) as SlotRow[]
  const open = slots.filter((s) => !s.locked).map((s) => s.day)

  const apiKey = Deno.env.get('ANTHROPIC_API_KEY')
  if (!apiKey) return json(503, { error: 'Claude er ikke sat op endnu.' })

  const { data: started, error: startError } = await adminDb.rpc('begin_llm_request', { p_user: userId, p_household: household })
  if (startError) throw startError
  if (started === -1) return json(403, { error: 'Claude er ikke slået til for jeres familie.' })
  if (started === -2) return json(429, { error: 'Claude er brugt meget i dag. Prøv igen i morgen.', budget: await budgetOf(userDb) })
  if (started === -3) return json(429, { error: 'Du har brugt dagens Claude-forbrug. Prøv igen i morgen.', budget: await budgetOf(userDb) })

  const usage = { total: noUsage }
  let result: { reply: string; changes: Change[] }
  try {
    result = await converse({ userDb, planId, slots, open, text, settings: plan.settings ?? {}, apiKey, usage })
  } finally {
    const { error } = await adminDb.rpc('record_llm_usage', {
      p_user: userId, p_household: household, p_input: usage.total.input, p_output: usage.total.output,
      p_cache_read: usage.total.cacheRead, p_cache_write: usage.total.cacheWrite, p_cost: costMicroUsd(usage.total),
    })
    if (error) console.error('usage not recorded', error)
  }
  const { error: insertError } = await adminDb.from('chat_messages').insert([
    { plan_id: planId, household_id: household, user_id: userId, role: 'user', content: text, changes: [] },
    { plan_id: planId, household_id: household, user_id: userId, role: 'assistant', content: result.reply, changes: result.changes },
  ])
  if (insertError) throw insertError
  return json(200, { ...result, budget: await budgetOf(userDb) })
}

async function converse(ctx: {
  userDb: SupabaseClient; planId: string; slots: SlotRow[]; open: number[]; text: string
  settings: { maxMinutes?: number | null; avoid?: string[] }; apiKey: string; usage: { total: Usage }
}) {
  const { userDb, planId, slots, open, text, settings, usage } = ctx
  const ids = slots.flatMap((s) => [s.main_id, s.side_id]).filter((x): x is string => Boolean(x))
  const { data: current, error: cardsError } = await userDb.rpc('recipe_cards', { p_ids: ids })
  if (cardsError) throw cardsError
  const cards = new Map<string, Card>((current ?? []).map((r: Card) => [r.id, r]))
  const name = (id: string | null) => (id ? cards.get(id)?.name ?? '?' : 'intet')
  const planText = slots
    .map((s) => `Dag ${s.day}${s.locked ? ' (beholdt)' : ''}: ${name(s.main_id)}${s.side_id ? `, tilbehør: ${name(s.side_id)}` : ''}`)
    .join('\n')

  const { data: past } = await userDb.from('chat_messages').select('role, content').eq('plan_id', planId).order('created_at', { ascending: false }).limit(10)
  const history = historyText(((past ?? []) as ChatLine[]).reverse())

  const client = new Anthropic({ apiKey: ctx.apiKey, maxRetries: 1 })
  const context = `Ugeplan:\n${planText}\n\nDage der må ændres: ${open.join(', ') || 'ingen'}\n\nSamtale indtil nu:\n${history || '(ingen)'}\n\nNy besked: ${text}`
  const intent = await structured<{
    reply_only: boolean; reply: string; part: 'main' | 'side'; days: number[]; keywords: string[]; dish_types: string[]
    vegetarian: boolean; max_minutes: number | null; avoid: string[]
  }>(client, interpretPrompt, context, interpretSchema, 600, usage)

  const days = [...new Set((intent.days ?? []).filter((d) => open.includes(d)))]
  if (intent.reply_only || days.length === 0) {
    const reply = String(intent.reply || (open.length ? 'Hvad skal jeg ændre? Nævn gerne en dag.' : 'Alle dage er beholdt. Fjern "Behold" på en dag først.')).slice(0, 400)
    return { reply, changes: [] as Change[] }
  }

  const part = intent.part === 'side' ? 'side' : 'main'
  const words = (xs: string[] | undefined, n: number) => (xs ?? []).map((x) => x.trim().toLowerCase()).filter((x) => x.length >= 2 && x.length <= 30).slice(0, n)
  const avoid = words([...(settings.avoid ?? []), ...intent.avoid], 20)
  const maxMinutes = Number.isInteger(intent.max_minutes) && intent.max_minutes! >= 5
    ? Math.min(intent.max_minutes!, 300)
    : part === 'side' ? 30 : settings.maxMinutes ?? null
  const query = (keywords: string[] | null) =>
    userDb.rpc('plan_candidates', {
      p_meal_type: part,
      p_max_minutes: maxMinutes,
      p_vegetarian: intent.vegetarian === true,
      p_dish: part === 'main' && intent.dish_types.length ? intent.dish_types.filter((d) => dishTypes.includes(d)) : null,
      p_avoid: avoid.length ? avoid : null,
      p_keywords: keywords,
      p_exclude: ids,
      p_limit: 12 * days.length,
    })
  const keywords = words(intent.keywords, 10)
  let { data: candidates, error: candidatesError } = await query(keywords.length ? keywords : null)
  if (candidatesError) throw candidatesError
  if (!candidates?.length) ({ data: candidates, error: candidatesError } = await query(null))
  if (candidatesError) throw candidatesError
  if (!candidates?.length) return { reply: 'Jeg fandt ingen opskrifter der passede. Prøv at skrive det anderledes.', changes: [] as Change[] }

  const list = (candidates as Card[])
    .map((c) => `${c.id} | ${c.name} | ${c.active_minutes || '?'} min | ${[...(c.proteins ?? []), ...(c.heroes ?? [])].slice(0, 6).join(', ')}`)
    .join('\n')
  const choice = await structured<{ picks: unknown; reply: string }>(
    client,
    choosePrompt,
    `${context}\n\nVælg ${part === 'side' ? 'tilbehør' : 'hovedret'} til dag: ${days.join(', ')}\n\nKandidater (id | navn | tid | ingredienser):\n${list}`,
    chooseSchema,
    1000,
    usage,
  )

  const byId = new Map((candidates as Card[]).map((c) => [c.id, c]))
  const picks = validPicks(choice.picks, days, new Set(byId.keys()))
  if (picks.length === 0) return { reply: 'Jeg kunne ikke finde et godt bytte. Prøv at skrive det anderledes.', changes: [] as Change[] }

  const changes: Change[] = []
  for (const p of picks) {
    const slot = slots.find((s) => s.day === p.day)!
    const patch = part === 'main' ? { main_id: p.recipe_id, side_id: null } : { side_id: p.recipe_id }
    const { error } = await userDb.from('plan_slots').update(patch).eq('plan_id', planId).eq('day', p.day).eq('locked', false)
    if (error) throw error
    changes.push({ day: p.day, part, recipe_id: p.recipe_id, from: part === 'main' ? slot.main_id && name(slot.main_id) : slot.side_id && name(slot.side_id), to: byId.get(p.recipe_id)!.name })
  }
  await userDb.from('plans').update({ updated_at: new Date().toISOString() }).eq('id', planId)
  return { reply: String(choice.reply ?? '').slice(0, 400) || 'Planen er rettet.', changes }
}
