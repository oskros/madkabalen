import { costOf, MEDIA, readAnswer, request, type Image, type Message, type Params } from './reading.ts'

type Result = { data: unknown; error: { code?: string; message?: string } | null }
export type Db = { rpc(fn: string, args?: Record<string, unknown>): PromiseLike<Result> }
export type Reply = (status: number, body: unknown) => Response
export type Ask = (p: Params) => Promise<Message>
export type Deps = {
  clients(auth: string): { userDb: Db; adminDb: Db }
  apiKey: string | undefined
  ask(apiKey: string): Ask
  logError(what: string, e: unknown): void
}

/** A photo shrunk on the phone to a 1568 px long side is well under this; base64 characters. */
export const IMAGE_CHARS_MAX = 3_000_000
const SIDE_MAX = 1568
export const ERRORS = {
  method: 'Kun POST.',
  signIn: 'Log ind igen.',
  body: 'Billedet kan ikke sendes.',
  cap: 'Højst 20 opskrifter fra billede om dagen.',
  sousOff: 'Fra billede kræver Sous.',
  setup: 'Fra billede er ikke sat op.',
  refused: 'Siden kan ikke læses. Prøv et andet billede.',
  tooLong: 'Siden er for lang til at læse.',
  unreadable: 'Claude kunne ikke læse siden. Prøv igen.',
  failed: 'Det gik galt. Prøv igen.',
} as const

function readImage(v: unknown): Image | null {
  if (!v || typeof v !== 'object') return null
  const { data, type, width, height } = v as Record<string, unknown>
  if (typeof data !== 'string' || !data || data.length > IMAGE_CHARS_MAX || !/^[A-Za-z0-9+/]+=*$/.test(data)) return null
  if (!MEDIA.includes(type as Image['type'])) return null
  const side = (n: unknown) => typeof n === 'number' && Number.isInteger(n) && n > 0 && n <= SIDE_MAX
  if (!side(width) || !side(height)) return null
  return { data, type: type as Image['type'], width: width as number, height: height as number }
}

export function readBody(body: unknown): { page: Image; dish: Image | null } | null {
  if (!body || typeof body !== 'object') return null
  const { page, dish } = body as Record<string, unknown>
  const p = readImage(page)
  const d = dish === undefined || dish === null ? null : readImage(dish)
  if (!p || (dish != null && !d)) return null
  return { page: p, dish: d }
}

/**
 * Reads one recipe page, and the facing page with its photos when given, with Claude. Neither image is kept: they go to
 * Claude and nowhere else, and nothing of them is logged. Every call is counted against the household's daily cap first,
 * and its outcome and cost recorded after.
 */
export async function handle(req: Request, json: Reply, deps: Deps): Promise<Response> {
  if (req.method !== 'POST') return json(405, { error: ERRORS.method })
  const auth = req.headers.get('Authorization')
  if (!auth) return json(401, { error: ERRORS.signIn })
  const body = readBody(await req.json().catch(() => null))
  if (!body) return json(400, { error: ERRORS.body })
  if (!deps.apiKey) return json(500, { error: ERRORS.setup })
  const { userDb, adminDb } = deps.clients(auth)
  const begun = await userDb.rpc('begin_recipe_import', { p_pages: body.dish ? 2 : 1 })
  if (begun.error) {
    if (begun.error.code === 'MP413') return json(429, { error: ERRORS.cap })
    if (begun.error.code === 'MP403') return json(403, { error: ERRORS.sousOff })
    if (begun.error.code === '42501' || begun.error.code === 'PGRST301') return json(401, { error: ERRORS.signIn })
    deps.logError('begin_recipe_import', begun.error)
    return json(500, { error: ERRORS.failed })
  }
  const id = begun.data as string
  const finish = async (outcome: string, m: Message | null) => {
    const { error } = await adminDb.rpc('finish_recipe_import', {
      p_id: id, p_outcome: outcome, p_input: m?.usage?.input_tokens ?? 0, p_output: m?.usage?.output_tokens ?? 0,
      p_cost_micro_usd: Math.round(costOf(m?.usage) * 1e6),
    })
    if (error) deps.logError('finish_recipe_import', error)
  }
  let m: Message
  try {
    m = await deps.ask(deps.apiKey)(request(body.page, body.dish))
  } catch (e) {
    deps.logError('claude', e)
    await finish('failed', null)
    return json(502, { error: ERRORS.failed })
  }
  const read = readAnswer(m)
  await finish(read.ok ? 'read' : read.outcome, m)
  if (!read.ok) {
    const error = read.outcome === 'refused' ? ERRORS.refused : read.outcome === 'too_long' ? ERRORS.tooLong : ERRORS.unreadable
    return json(422, { error, outcome: read.outcome })
  }
  return json(200, { reading: read.reading, usd: costOf(m.usage) })
}
