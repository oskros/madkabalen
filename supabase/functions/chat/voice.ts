import { readBytes } from './context.ts'
import { budgetOf, type Client, type Reply, type UserDb } from './handler.ts'

export const TRANSCRIBE_MODEL = 'gpt-transcribe'
export const TRANSCRIBE_URL = 'https://api.openai.com/v1/audio/transcriptions'
export const VOICE_MAX_BYTES = 1024 * 1024
export const VOICE_MAX_SECONDS = 35
/** OpenAI charges $0.0045 per minute of audio. */
export const VOICE_MICRO_USD_PER_SECOND = 75
/** Above the densest speech recording a browser makes (192 kbit/s), so a file this size holds at least that many seconds. */
const VOICE_BYTES_PER_SECOND_MAX = 24_000
const TRANSCRIBE_TIMEOUT_MS = 30_000
const TRANSCRIBE_CONTEXT = 'Madplan og indkøbsliste på dansk.'
export const BASE_KEYWORDS = [
  'Madkabalen', 'Sous', 'aftensmad', 'madplan', 'opskrift', 'indkøbsliste', 'kartofler', 'brunede kartofler', 'gulerødder', 'løg', 'rødløg', 'hvidløg',
  'porrer', 'squash', 'rødkål', 'hvidkål', 'broccoli', 'agurk', 'peberfrugt', 'hakkede tomater', 'hakket oksekød', 'hakket svinekød',
  'kyllingebryst', 'laks', 'torsk', 'flæsk', 'flæskesteg', 'medisterpølse', 'leverpostej', 'rugbrød', 'havregryn', 'skyr', 'ymer',
  'letmælk', 'piskefløde', 'madlavningsfløde', 'creme fraiche', 'smør', 'mayonnaise', 'remoulade', 'ketchup', 'sennep', 'kardemomme',
  'kanel', 'gær', 'hvedemel', 'ris', 'pasta', 'frikadeller', 'lasagne', 'boller i karry', 'stegt flæsk', 'tarteletter', 'risotto',
  'risalamande', 'æbleskiver', 'pebernødder', 'peberrod', 'gløgg', 'dåser', 'kilo', 'gram', 'liter', 'bæger', 'pakke',
]
export const KEYWORDS_MAX = 150
export const KEYWORDS_CHARS_MAX = 2500
const KEYWORD_CHARS_MAX = 60
const HINT_LIST_ITEMS = 400
const HINT_PLAN_SLOTS = 40
const AUDIO_EXTENSIONS: Record<string, string> = {
  'audio/webm': 'webm',
  'audio/ogg': 'ogg',
  'audio/mp4': 'mp4',
  'audio/m4a': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/mpeg': 'mp3',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
}

export type VoiceDeps = {
  clients(auth: string): { userDb: UserDb; adminDb: Client }
  openaiKey: string | undefined
  fetch: typeof fetch
  logError(what: string, e: unknown): void
}

export const isVoicePath = (url: string) => new URL(url).pathname.replace(/\/+$/, '').endsWith('/transcribe')

type Named = { name?: unknown }
type SlotIds = { main_id?: unknown; side_id?: unknown }

export function keywords(...groups: unknown[][]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  let chars = 0
  for (const group of groups) {
    for (const raw of group) {
      if (typeof raw !== 'string') continue
      const word = raw.trim().replace(/\s+/g, ' ')
      const key = word.toLowerCase()
      if (!word || word.length > KEYWORD_CHARS_MAX || seen.has(key)) continue
      if (out.length >= KEYWORDS_MAX || chars + word.length > KEYWORDS_CHARS_MAX) return out
      seen.add(key)
      out.push(word)
      chars += word.length
    }
  }
  return out
}

/** The household's own words: what it puts on its lists and the dishes in its latest plans. */
export async function householdKeywords(db: UserDb): Promise<string[]> {
  const [items, slots] = await Promise.all([
    db.from('list_items').select('name').order('created_at', { ascending: false }).limit(HINT_LIST_ITEMS),
    db.from('plan_slots').select('main_id, side_id').order('date', { ascending: false }).limit(HINT_PLAN_SLOTS),
  ])
  if (items.error) throw items.error
  if (slots.error) throw slots.error
  const ids = [...new Set(((slots.data ?? []) as SlotIds[]).flatMap((s) => [s.main_id, s.side_id]).filter((id): id is string => typeof id === 'string'))]
  let recipes: Named[] = []
  if (ids.length) {
    const { data, error } = await db.from('recipes').select('name').in('id', ids)
    if (error) throw error
    recipes = data ?? []
  }
  return keywords(recipes.map((r) => r.name), ((items.data ?? []) as Named[]).map((i) => i.name))
}

export const voiceCost = (seconds: number, bytes: number) =>
  Math.ceil(Math.max(1, seconds, bytes / VOICE_BYTES_PER_SECOND_MAX)) * VOICE_MICRO_USD_PER_SECOND

export async function handleVoice(req: Request, json: Reply, deps: VoiceDeps): Promise<Response> {
  const key = deps.openaiKey
  if (req.method === 'GET') return key ? json(200, { voice: true }) : json(503, { error: 'Tale er ikke slået til.' })
  if (req.method !== 'POST') return json(405, { error: 'Kun POST.' })

  const auth = req.headers.get('Authorization')
  if (!auth) return json(401, { error: 'Log ind igen.' })
  const { userDb, adminDb } = deps.clients(auth)
  const { logError } = deps
  const { data: userData, error: userError } = await userDb.auth.getUser()
  if (userError || !userData?.user) return json(401, { error: 'Log ind igen.' })
  const userId = userData.user.id
  const { data: household, error: householdError } = await userDb.rpc('my_household')
  if (householdError) return json(401, { error: 'Log ind igen.' })
  if (!household) return json(403, { error: 'Du er ikke med i en familie.' })
  if (!key) return json(503, { error: 'Tale er ikke slået til.' })

  const type = (req.headers.get('Content-Type') ?? '').split(';')[0].trim().toLowerCase()
  const extension = AUDIO_EXTENSIONS[type]
  if (!extension) return json(415, { error: 'Ukendt lydformat.' })
  const seconds = Number(new URL(req.url).searchParams.get('seconds'))
  if (!Number.isFinite(seconds) || seconds <= 0) return json(400, { error: 'Ugyldig optagelse.' })
  if (seconds > VOICE_MAX_SECONDS || Number(req.headers.get('Content-Length') ?? 0) > VOICE_MAX_BYTES) return json(413, { error: 'Optagelsen er for lang.' })
  const audio = await readBytes(req, VOICE_MAX_BYTES)
  if (audio === null) return json(413, { error: 'Optagelsen er for lang.' })
  if (!audio.byteLength) return json(400, { error: 'Ingen lyd.' })

  const { data: started, error: startError } = await adminDb.rpc('begin_llm_request', { p_user: userId, p_household: household })
  if (startError) throw startError
  if (started === -1) return json(403, { error: 'Sous er ikke slået til for jeres familie.' })
  if (started === -2) return json(429, { error: 'Sous er brugt meget i dag. Prøv igen i morgen.', budget: await budgetOf(userDb) })
  if (started === -3) return json(429, { error: 'Du har brugt dagens Sous-forbrug. Prøv igen i morgen.', budget: await budgetOf(userDb) })
  if (started === -4) return json(409, { error: 'Sous svarer allerede.' })

  try {
    const own = await householdKeywords(userDb).catch((e) => {
      logError('voice hints not read', { code: (e as { code?: unknown })?.code })
      return []
    })
    const form = new FormData()
    form.append('file', new Blob([audio], { type }), `tale.${extension}`)
    form.append('model', TRANSCRIBE_MODEL)
    form.append('languages[]', 'da')
    form.append('prompt', TRANSCRIBE_CONTEXT)
    for (const word of keywords(BASE_KEYWORDS, own)) form.append('keywords[]', word)
    form.append('response_format', 'json')
    let res: Response
    try {
      res = await deps.fetch(TRANSCRIBE_URL, {
        method: 'POST', headers: { Authorization: `Bearer ${key}` }, body: form, signal: AbortSignal.timeout(TRANSCRIBE_TIMEOUT_MS),
      })
    } catch (e) {
      logError('transcription failed', { name: (e as { name?: unknown })?.name })
      return json(502, { error: 'Talen blev ikke til tekst. Prøv igen.' })
    }
    if (!res.ok) {
      await res.body?.cancel().catch(() => {})
      logError('transcription failed', { status: res.status })
      if (res.status === 429) return json(503, { error: 'Sous har travlt. Prøv igen om lidt.' })
      if (res.status === 401) return json(503, { error: 'Tale er ikke slået til.' })
      return json(502, { error: 'Talen blev ikke til tekst. Prøv igen.' })
    }
    const out = await res.json().catch(() => null) as { text?: unknown; usage?: { type?: unknown; seconds?: unknown } } | null
    const billed = out?.usage?.type === 'duration' && typeof out.usage.seconds === 'number' ? Math.max(seconds, out.usage.seconds) : seconds
    try {
      const { error } = await adminDb.rpc('record_llm_usage', {
        p_user: userId, p_household: household, p_input: 0, p_output: 0, p_cache_read: 0, p_cache_write: 0, p_cost: voiceCost(billed, audio.byteLength),
      })
      if (error) logError('usage not recorded', error)
    } catch (e) {
      logError('usage not recorded', e)
    }
    const text = typeof out?.text === 'string' ? out.text.trim() : ''
    const budget = await budgetOf(userDb).catch(() => null)
    if (!text) return json(422, { error: 'Sous hørte ikke noget.', budget })
    return json(200, { text, budget })
  } finally {
    try {
      const { error } = await adminDb.rpc('end_llm_request', { p_user: userId })
      if (error) logError('request not ended', error)
    } catch (e) {
      logError('request not ended', e)
    }
  }
}
