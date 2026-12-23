/// <reference types="vite/client" />
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, vi } from 'vitest'
import { OUTPUT_DIR } from '../env'
import { cases, FIRST_DATE, type Case } from './matrix'
import { KNOWN_LABEL_BUG, planStats, summaryMarkdown, violations, type Dish, type PlanRecord } from './stats'
import type { Dinner, Pools, Recipe } from '../../src/types'
import { seasonMonth } from '../../supabase/functions/_shared/planning'

vi.mock('../../src/supabase', async () => {
  const { signIn } = await import('../accounts')
  const { client } = await signIn('e2e-1')
  return { supabase: client, isLocal: false }
})

const { compose, loadPools, myHousehold } = await import('../../src/api')
const { addSides, fillPlan, planDiets, setDates } = await import('../../src/planner')
const { supabase } = await import('../../src/supabase')
const { dayNo, addDays } = await import('../../src/dates')

const PLANS_DIR = join(OUTPUT_DIR, 'plans')
const POOLS_DIR = join(PLANS_DIR, 'pools')
const REPLAY = process.env.PLAN_QUALITY_REPLAY === '1'

const RECIPE_FACTS = 'id, meal_type, main_protein, pre_prep_minutes, source_host'
type Facts = { id: string; meal_type: string; main_protein: string | null; pre_prep_minutes: number | null; source_host: string | null }

/** Mirrors usePlans.create: a fresh session, no other plans around, one retry with new pools when a day stays empty. */
async function generate(c: Case): Promise<{ dinners: Dinner[]; pools: Pools; retried: boolean }> {
  const dates = Array.from({ length: c.settings.days }, (_, i) => addDays(FIRST_DATE, i))
  const kept = setDates([], dates.map(dayNo))
  const poolFile = join(POOLS_DIR, `${c.id}.json`)
  if (REPLAY) {
    const saved = (JSON.parse(readFileSync(poolFile, 'utf8')) as { pools: SavedPools[] }).pools.map(revive)
    const first = plate(fillPlan(kept, saved[0], c.settings, new Set()), saved[0], c)
    if (!first.some((s) => !s.main) || !saved[1]) return { dinners: first, pools: saved[0], retried: false }
    return { dinners: plate(fillPlan(kept, saved[1], c.settings, new Set()), saved[1], c), pools: saved[1], retried: true }
  }
  const month = seasonMonth(dates)
  const all: Pools[] = [await loadPools(c.settings, [], month, dates)]
  let dinners = await composed(fillPlan(kept, all[0], c.settings, new Set()), all[0], c)
  if (dinners.some((s) => !s.main)) {
    all.push(await loadPools(c.settings, [], month, dates))
    dinners = await composed(fillPlan(kept, all[1], c.settings, new Set()), all[1], c)
  }
  writeFileSync(poolFile, JSON.stringify({ pools: all.map(saved) }))
  return { dinners, pools: all[all.length - 1], retried: all.length > 1 }
}

type SavedPools = Omit<Pools, 'composed' | 'sideCards'> & { composed: [string, NonNullable<Pools['composed']> extends Map<string, infer V> ? V : never][]; sideCards: [string, Recipe][] }
const saved = (p: Pools): SavedPools => ({ ...p, composed: [...(p.composed ?? [])], sideCards: [...(p.sideCards ?? [])] })
const revive = (p: SavedPools): Pools => ({ ...p, composed: new Map(p.composed), sideCards: new Map(p.sideCards) })

/** As usePlans: the plan's mains first, then their plates from the composer's ranking. */
const plate = (dinners: Dinner[], p: Pools, c: Case) => addSides(dinners, dinners.map((s) => s.day), p, c.settings, new Set())
async function composed(dinners: Dinner[], p: Pools, c: Case): Promise<Dinner[]> {
  const diets = planDiets(dinners, c.settings)
  await compose(p, c.settings, dinners.filter((s) => s.main).map((s) => ({ main: s.main!, diet: diets.get(s.day) })))
  return plate(dinners, p, c)
}

async function facts(ids: string[]): Promise<Map<string, Facts>> {
  const out = new Map<string, Facts>()
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await supabase.from('recipes').select(RECIPE_FACTS).in('id', ids.slice(i, i + 100))
    if (error) throw new Error(error.message)
    for (const row of data as Facts[]) out.set(row.id, row)
  }
  return out
}

function dish(r: Recipe | null, f: Map<string, Facts>): Dish | null {
  if (!r) return null
  const x = f.get(r.id)
  return {
    id: r.id, name: r.name, source_url: r.source_url, source_host: x?.source_host ?? null,
    active_minutes: r.active_minutes, passive_minutes: r.passive_minutes, total_minutes: r.active_minutes + (r.passive_minutes ?? 0),
    pre_prep_minutes: x?.pre_prep_minutes ?? null, meal_type: x?.meal_type ?? null, needs_side: r.needs_side,
    main_protein: x?.main_protein ?? r.main_protein ?? null, proteins: r.proteins, heroes: r.heroes,
    is_vegetarian: r.is_vegetarian, is_vegan: r.is_vegan, is_pescetarian: Boolean(r.is_pescetarian),
    dish_type: r.dish_type ?? [], tags: r.tags ?? [], season_hits: r.season_hits, rating: r.rating,
    ingredient_names: r.ingredient_names ?? [],
  }
}

const poolSizes = (p: Pools) => ({ mains: p.mains.length, veg: p.veg.length, vegan: p.vegan?.length ?? 0, pesc: p.pesc?.length ?? 0, sides: p.sideCards?.size ?? 0 })

test('generate plans', { timeout: 30 * 60_000 }, async () => {
  if (!REPLAY) rmSync(PLANS_DIR, { recursive: true, force: true })
  mkdirSync(POOLS_DIR, { recursive: true })
  for (const f of readdirSync(PLANS_DIR).filter((f) => f.endsWith('.json'))) rmSync(join(PLANS_DIR, f))
  const household = await myHousehold()
  const records: PlanRecord[] = []
  const only = process.env.PLAN_QUALITY_ONLY ? new RegExp(process.env.PLAN_QUALITY_ONLY) : null
  for (const c of cases()) {
    if (only && !only.test(c.id)) continue
    if (REPLAY && !existsSync(join(POOLS_DIR, `${c.id}.json`))) continue
    const { dinners, pools, retried } = await generate(c)
    const ids = dinners.flatMap((s) => [s.main?.id, s.side?.id]).filter((x): x is string => Boolean(x))
    const f = await facts(ids)
    const diets = planDiets(setDates([], dinners.map((s) => s.day)), c.settings)
    const shown = planDiets(dinners, c.settings)
    const record: PlanRecord = {
      id: c.id, group: c.group, run: c.run ?? null, settings: c.settings, retried, pools: poolSizes(pools),
      household: household ? { avoid_groups: household.avoid_groups, avoid: household.avoid, allergies: household.allergies, source_weights: household.source_weights } : null,
      days: dinners.map((s) => ({ date: s.date, diet: diets.get(s.day) ?? null, shown_diet: shown.get(s.day) ?? null, main: dish(s.main, f), side: dish(s.side, f) })),
    }
    record.stats = planStats(record)
    records.push(record)
    writeFileSync(join(PLANS_DIR, `${c.id}.json`), JSON.stringify(record, null, 2))
  }
  writeFileSync(join(PLANS_DIR, 'summary.md'), summaryMarkdown(records))
  expect(records.length).toBeGreaterThan(0)
  const broken = records.flatMap((r) => violations(r).map((v) => `${r.id}: ${v}`))
  const known = broken.filter((v) => v.includes(KNOWN_LABEL_BUG))
  if (known.length) console.warn(`Known bug, diet label on the wrong day:\n${known.join('\n')}`)
  expect(broken.filter((v) => !known.includes(v)), 'clear-cut rule violations').toEqual([])
})
