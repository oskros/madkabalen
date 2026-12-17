import { BIRD_PARTS, Facts, resolveLines, type FactRows, type Line, type LineRow } from '../_shared/kcalLines.ts'
import type { ModelLine } from './grams.ts'
import type { Db, Deps } from './handler.ts'

type Inputs = { recipes: { id: string; servings: string | null; steps: string[] | null; lines: Line[] | null }[]; facts: FactRows }

/** Each recipe's lines resolved by the rules; none when the inputs cannot be read, which is logged and never fails the tagging. */
export async function ruleLines(ids: string[], adminDb: Db, logError: Deps['logError']): Promise<Map<string, LineRow[]>> {
  const out = new Map<string, LineRow[]>()
  if (!ids.length) return out
  try {
    const { data, error } = await adminDb.rpc('kcal_inputs', { p_ids: ids, p_extra: BIRD_PARTS.map(([, part]) => part) })
    if (error) throw error
    const { recipes, facts } = data as Inputs
    const f = new Facts(facts)
    for (const r of recipes) out.set(r.id, resolveLines(f, r))
  } catch (e) {
    logError('kcal', e)
  }
  return out
}

/** Stores each tagged recipe's lines and recomputes its kcal; a failure is logged. */
export async function writeKcal(writes: [string, ModelLine[]][], adminDb: Db, logError: Deps['logError']): Promise<void> {
  for (const [id, lines] of writes) {
    try {
      const { error } = await adminDb.rpc('kcal_write', { p_id: id, p_lines: lines })
      if (error) logError(`${id} kcal`, error)
    } catch (e) {
      logError(`${id} kcal`, e)
    }
  }
}
