import { toWeigh, weighed, withModel, type ModelLine, type Weigh, type Weighed } from './grams.ts'
import { ruleLines, writeKcal } from './kcal.ts'
import { costOf, parse, quote, RECIPES_MAX, stageOne, stageTwo, tags, type Answers, type Message, type OwnRecipe, type Params, type Step } from './tagging.ts'

type Result = { data: unknown; error: { code?: string; message?: string } | null }
export type Db = {
  rpc(fn: string, args?: Record<string, unknown>): PromiseLike<Result>
  from(table: string): { insert(rows: Record<string, unknown>[]): PromiseLike<{ error: { message?: string } | null }> }
}
export type Reply = (status: number, body: unknown) => Response
export type Ask = (p: Params) => Promise<Message>
export type Deps = {
  clients(auth: string): { userDb: Db; adminDb: Db }
  apiKey: string | undefined
  ask(apiKey: string): Ask
  logError(what: string, e: unknown): void
}

export type QueueRecipe = OwnRecipe & { picked: boolean }
export type Outcome = { id: string; name: string; error?: string }

const WORKERS = 6
const IDS_MAX = 200
const ID_CHARS_MAX = 100
export const ERRORS = {
  method: 'Kun POST.',
  body: 'Ugyldig forespørgsel.',
  admin: 'Kun admin.',
  none: 'Ingen valgte opskrifter.',
  tooMany: `Højst ${RECIPES_MAX} ad gangen.`,
  setup: 'Tagging er ikke sat op.',
  failed: 'Det gik galt. Prøv igen.',
  noAnswer: 'Claude svarede ikke.',
  changed: 'Ændret undervejs.',
  notSaved: 'Kunne ikke gemmes.',
} as const

function readBody(body: unknown): { mode: 'quote' | 'run'; ids: string[] } | null {
  if (!body || typeof body !== 'object') return null
  const { mode, ids } = body as { mode?: unknown; ids?: unknown }
  if (mode !== 'quote' && mode !== 'run') return null
  if (!Array.isArray(ids) || ids.length > IDS_MAX || ids.some((id) => typeof id !== 'string' || !id || id.length > ID_CHARS_MAX)) return null
  return { mode, ids }
}

async function pool<T, R>(items: T[], work: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length)
  let next = 0
  const worker = async () => {
    while (next < items.length) {
      const n = next++
      out[n] = await work(items[n])
    }
  }
  await Promise.all(Array.from({ length: Math.min(WORKERS, items.length) }, worker))
  return out
}

type Spend = { usd: number; input: number; output: number }

async function collect(recipes: OwnRecipe[], answers: Map<string, Answers>, errors: Map<string, string[]>, ask: Ask, spend: Spend,
  build: (r: OwnRecipe) => Partial<Record<Step, Params>>, logError: Deps['logError'], seen?: (r: OwnRecipe, step: Step, m: Message) => void) {
  const jobs = recipes.flatMap((r) => (Object.entries(build(r)) as [Step, Params][]).map(([step, p]) => ({ r, step, p })))
  const replies = await pool(jobs, (j) => ask(j.p).then((m) => m, (e) => {
    logError(`${j.r.id} ${j.step}`, e)
    return null
  }))
  jobs.forEach(({ r, step, p }, n) => {
    const m = replies[n]
    if (m) {
      spend.usd += costOf(p.model, m.usage)
      spend.input += (m.usage?.input_tokens ?? 0) + (m.usage?.cache_creation_input_tokens ?? 0) + (m.usage?.cache_read_input_tokens ?? 0)
      spend.output += m.usage?.output_tokens ?? 0
    }
    if (m) seen?.(r, step, m)
    const a = answers.get(r.id)!
    try {
      if (!m) throw new Error('no answer')
      ;(a as Record<Step, unknown>)[step] = parse(step, m, a.pairing?.role)
    } catch (e) {
      errors.get(r.id)!.push(`${step}: ${e instanceof Error ? e.message : String(e)}`)
    }
  })
}

/** The lines each recipe's kid label request also weighs: those the kcal rules leave unresolved. */
async function toWeighAll(recipes: OwnRecipe[], adminDb: Db, logError: Deps['logError']) {
  const rules = await ruleLines(recipes.map((r) => r.id), adminDb, logError)
  const weigh = new Map<string, Weigh[]>(recipes.map((r) => [r.id, toWeigh(rules.get(r.id) ?? [], r.servings)]))
  return { rules, weigh }
}

/** Asks Claude both stages for the recipes and writes each complete answer through own_tags_write, as tag-own-recipes.py does.
 *  The kid label request also weighs the lines the kcal rules leave unresolved; each tagged recipe then gets its lines and
 *  kcal, on the original when a tagged copy replaced it. */
export async function tagRecipes(recipes: OwnRecipe[], ask: Ask, adminDb: Db, logError: Deps['logError']) {
  const answers = new Map(recipes.map((r) => [r.id, {} as Answers]))
  const errors = new Map(recipes.map((r) => [r.id, [] as string[]]))
  const spend: Spend = { usd: 0, input: 0, output: 0 }
  const { rules, weigh } = await toWeighAll(recipes, adminDb, logError)
  const grams = new Map<string, Weighed[]>()
  await collect(recipes, answers, errors, ask, spend, (r) => stageOne(r, weigh.get(r.id)), logError, (r, step, m) => {
    if (step === 'kidlabel') grams.set(r.id, weighed(m, weigh.get(r.id) ?? []))
  })
  await collect(recipes, answers, errors, ask, spend, (r) => stageTwo(r, answers.get(r.id)!), logError)
  const outcomes: Outcome[] = []
  const kcal: [string, ModelLine[]][] = []
  for (const r of recipes) {
    const t = tags(r, answers.get(r.id)!)
    if (!t) {
      logError(`${r.id} left in the queue`, new Error(errors.get(r.id)!.join('; ') || 'an answer is missing'))
      outcomes.push({ id: r.id, name: r.name, error: ERRORS.noAnswer })
      continue
    }
    const { data, error } = await adminDb.rpc('own_tags_write', { p_id: r.id, p_seen: r.updated_at, p: t })
    if (error) {
      logError(`${r.id} write`, error)
      outcomes.push({ id: r.id, name: r.name, error: error.code === 'MP409' ? ERRORS.changed : ERRORS.notSaved })
    } else {
      outcomes.push({ id: r.id, name: r.name })
      const lines = rules.get(r.id)
      if (lines) kcal.push([typeof data === 'string' ? data : r.id, withModel(lines, grams.get(r.id) ?? [])])
    }
  }
  await writeKcal(kcal, adminDb, logError)
  return { outcomes, spend }
}

export async function handle(req: Request, json: Reply, deps: Deps): Promise<Response> {
  if (req.method !== 'POST') return json(405, { error: ERRORS.method })
  const auth = req.headers.get('Authorization')
  if (!auth) return json(401, { error: ERRORS.admin })
  const body = readBody(await req.json().catch(() => null))
  if (!body) return json(400, { error: ERRORS.body })
  const { userDb, adminDb } = deps.clients(auth)
  const { data, error } = await userDb.rpc('admin_review_recipes', { p_ids: body.ids })
  if (error) {
    if (error.code === '42501') return json(403, { error: ERRORS.admin })
    deps.logError('admin_review_recipes', error)
    return json(500, { error: ERRORS.failed })
  }
  const recipes = ((data ?? []) as QueueRecipe[]).filter((r) => r.picked)
  if (!recipes.length) return json(422, { error: ERRORS.none })
  if (recipes.length > RECIPES_MAX) return json(422, { error: ERRORS.tooMany })
  if (body.mode === 'quote') {
    const q = quote(recipes, (await toWeighAll(recipes, adminDb, deps.logError)).weigh)
    return json(200, { recipes: recipes.length, usd: q.expected, worst_usd: q.worst })
  }
  if (!deps.apiKey) return json(500, { error: ERRORS.setup })
  const { outcomes, spend } = await tagRecipes(recipes, deps.ask(deps.apiKey), adminDb, deps.logError)
  const tagged = outcomes.filter((o) => !o.error).length
  const { error: logged } = await adminDb.from('tagging_runs').insert([{
    recipes: recipes.length, tagged, usd: Number(spend.usd.toFixed(6)), input_tokens: spend.input, output_tokens: spend.output,
  }])
  if (logged) deps.logError('tagging_runs', logged)
  return json(200, { outcomes, usd: spend.usd })
}
