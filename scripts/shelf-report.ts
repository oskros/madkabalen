// Phase 0 of docs/plans/datoer-og-indkob.md: counts the shelf-life notes existing plans would get.
// Usage: node scripts/shelf-report.ts <export.json> <shelf_life.csv> <category_defaults.csv> > report.md
// The export holds locked plans, optional synthetic plans, their recipes' grocery lines (as grocery_items returns them)
// and ingredient families; it is made by a read-only query outside this repo.
import { readFileSync } from 'node:fs'
import { buildList, type Line } from '../src/grocery.ts'
import { frozenKeys } from '../src/frozen.ts'
import { addDays, dayNo, shelfNotes, shopDay, type ShelfRow } from '../src/shelf.ts'
import { shelfTable, type ShelfEntry } from '../src/shelfData.ts'

type Slot = { day: number; main_id: string | null; side_id: string | null }
type Plan = { id: string; household_id: string; week: string; frozen_fish?: boolean; slots: Slot[] }
type Export = { plans: Plan[]; synthetic: Plan[]; lines: Line[]; names: Record<string, string>; family: Record<string, string> }

const [exportPath, shelfPath, categoryPath] = process.argv.slice(2)
const data: Export = JSON.parse(readFileSync(exportPath, 'utf8'))
const lookup = shelfTable(readFileSync(shelfPath, 'utf8'), readFileSync(categoryPath, 'utf8'))
const linesOf = new Map<string, Line[]>()
for (const l of data.lines) linesOf.set(l.recipe_id, [...(linesOf.get(l.recipe_id) ?? []), l])

function isoMonday(week: string): string {
  const [y, w] = week.split('-W').map(Number)
  const jan4 = `${y}-01-04`
  const weekday = (new Date(dayNo(jan4) * 86400000).getUTCDay() + 6) % 7
  return addDays(jan4, -weekday + (w - 1) * 7)
}

type Variant = { name: string; anchor: number; hideLow: boolean; frozen: 'household' | 'on' | 'off'; slack?: number }
type Found = { key: string; kind: 'late' | 'hard'; k: number; entry: ShelfEntry; own: boolean }
type Result = { plan: Plan; dinners: number; found: Found[] }

const ownRow = (key: string, category: string) => lookup(key, category)?.confidence != null

function analyse(plan: Plan, v: Variant): Result {
  const monday = isoMonday(plan.week)
  const dateOf = (day: number) => addDays(monday, day - 1)
  const dayOf = new Map<string, number>()
  for (const s of plan.slots) for (const r of [s.main_id, s.side_id]) if (r && !dayOf.has(r)) dayOf.set(r, s.day)
  const lines = [...dayOf.keys()].flatMap((r) => linesOf.get(r) ?? [])
  const items = buildList(lines, 4, dayOf, 4)
  const frozenOn = v.frozen === 'on' || (v.frozen === 'household' && Boolean(plan.frozen_fish))
  const frozen = frozenOn ? frozenKeys(lines, (id) => data.names[id] ?? '') : new Set<string>()
  const first = dateOf(Math.min(...plan.slots.map((s) => s.day)))
  const shop = addDays(shopDay(first, addDays(first, -1)), v.anchor)
  const entries = new Map<string, ShelfEntry | null>()
  const rows = items.filter((i) => i.category !== 'equipment').map((i): ShelfRow => {
    const entry = lookup(i.key, i.category)
    entries.set(i.key, entry)
    const kept = entry && !(v.hideLow && entry.confidence === 'low') ? entry : null
    const slack = v.slack ?? 0
    const shelf = kept && slack ? { ...kept, keeps_days: kept.keeps_days + slack, unripe_keeps_days: kept.unripe_keeps_days === null ? null : kept.unripe_keeps_days + slack } : kept
    return { key: i.key, dates: i.days.map(dateOf), lines: i.lines, shelf, family: data.family[i.key] ?? null, frozen: frozen.has(i.key) }
  })
  const notes = shelfNotes(rows, shop, shop)
  const categoryOf = new Map(items.map((i) => [i.key, i.category]))
  const found = [...notes].map(([key, n]): Found => {
    const row = rows.find((r) => r.key === key)!
    const date = n.date ?? row.dates.slice().sort().at(-1)!
    return { key, kind: n.kind, k: dayNo(date) - dayNo(shop), entry: entries.get(key)!, own: ownRow(key, categoryOf.get(key)!) }
  })
  return { plan, dinners: plan.slots.filter((s) => s.main_id).length, found }
}

const median = (xs: number[]) => {
  if (xs.length === 0) return NaN
  const s = [...xs].sort((a, b) => a - b)
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2
}
const count = (r: Result, kind: 'late' | 'hard') => r.found.filter((f) => f.kind === kind).length
const pct = (xs: number[], p: number) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(xs.length * p))]

function byDaysOut(results: Result[]): string {
  const n = new Map<number, number>()
  for (const r of results) for (const f of r.found) if (f.kind === 'late') n.set(f.k, (n.get(f.k) ?? 0) + 1)
  return [...n].sort((a, b) => a[0] - b[0]).map(([k, c]) => `+${k}: ${c}`).join(', ')
}

function summary(results: Result[]): string {
  const late = results.map((r) => count(r, 'late'))
  const hard = results.map((r) => count(r, 'hard'))
  const seven = results.filter((r) => r.dinners === 7).map((r) => count(r, 'late'))
  return [
    `| | value |`, `|---|---|`,
    `| plans | ${results.length} (${seven.length} with 7 dinners) |`,
    `| median "holder ikke" rows, 7-dinner plans | ${seven.length ? median(seven) : 'n/a'} |`,
    `| median "holder ikke" rows, all plans | ${median(late)} |`,
    `| 90th percentile "holder ikke", all plans | ${pct(late, 0.9)} |`,
    `| share of plans with 2 or fewer "holder ikke" | ${Math.round((100 * late.filter((x) => x <= 2).length) / late.length)}% |`,
    `| median "køb den hård" rows | ${median(hard)} |`,
    `| median dinners with a "holder ikke" row | ${median(results.map((r) => new Set(r.found.filter((f) => f.kind === 'late').map((f) => f.k)).size))} |`,
    `| "holder ikke" rows by days out | ${byDaysOut(results)} |`,
  ].join('\n')
}

function causes(results: Result[], top = 20): string {
  const by = new Map<string, { late: number; hard: number; f: Found; ks: number[] }>()
  for (const r of results) for (const f of r.found) {
    const c = by.get(f.key) ?? { late: 0, hard: 0, f, ks: [] }
    c[f.kind]++
    c.ks.push(f.k)
    by.set(f.key, c)
  }
  const list = [...by].sort((a, b) => b[1].late + b[1].hard - (a[1].late + a[1].hard)).slice(0, top)
  return [
    '| # | ingredient | holder ikke | køb hård | keeps_days | ripe/unripe | confidence | from | median days out |',
    '|---|---|---|---|---|---|---|---|---|',
    ...list.map(([key, c], i) => `| ${i + 1} | ${key} | ${c.late} | ${c.hard} | ${c.f.entry.keeps_days} | ${c.f.entry.ripens ? `${c.f.entry.ripe_keeps_days}/${c.f.entry.unripe_keeps_days}` : ''} | ${c.f.entry.confidence ?? ''} | ${c.f.own ? 'own row' : 'category'} | ${median(c.ks)} |`),
  ].join('\n')
}

function perPlan(results: Result[]): string {
  const households = new Map<string, string>()
  const label = (h: string) => households.get(h) ?? (households.set(h, String.fromCharCode(65 + households.size)), households.get(h)!)
  const fmt = (r: Result, kind: 'late' | 'hard') => r.found.filter((f) => f.kind === kind).map((f) => `${f.key} (+${f.k})`).join(', ') || '-'
  return [
    '| plan | household | week | dinners | frozen fish | holder ikke | køb den hård |', '|---|---|---|---|---|---|---|',
    ...results.map((r) => `| ${r.plan.id.slice(0, 8)} | ${label(r.plan.household_id)} | ${r.plan.week} | ${r.dinners} | ${r.plan.frozen_fish ? 'on' : 'off'} | ${count(r, 'late')}: ${fmt(r, 'late')} | ${count(r, 'hard')}: ${fmt(r, 'hard')} |`),
  ].join('\n')
}

const base: Variant = { name: 'design', anchor: 0, hideLow: false, frozen: 'household' }
const out: string[] = []
const live = data.plans.map((p) => analyse(p, base))
const liveLow = data.plans.map((p) => analyse(p, { ...base, hideLow: true }))
out.push('# Phase 0: shelf-life notes on existing plans', '',
  'Rule: `shelfNotes` in `src/shelf.ts`. Dates from the 2.4 rule (Monday of the ISO week plus day - 1), `ready_at` = first dinner - 1, so `shopDay` = first dinner - 1. "+k" is days from `shopDay` to the noted dinner.', '',
  '## Live locked plans', '', perPlan(live), '', summary(live), '',
  'With confidence = low hidden:', '', summary(liveLow), '', '### Note causes, live', '', causes(live), '')

if (data.synthetic.length) {
  const variants: Variant[] = [
    { name: 'design anchor, frozen fish off', anchor: 0, hideLow: false, frozen: 'off' },
    { name: 'design anchor, frozen fish off, low confidence hidden', anchor: 0, hideLow: true, frozen: 'off' },
    { name: 'design anchor, frozen fish on', anchor: 0, hideLow: false, frozen: 'on' },
    { name: 'design anchor, frozen fish on, low confidence hidden', anchor: 0, hideLow: true, frozen: 'on' },
    { name: 'anchor 1 day earlier (shop 2 days before the first dinner), frozen fish off', anchor: -1, hideLow: false, frozen: 'off' },
    { name: 'anchor on the first dinner day, frozen fish off', anchor: 1, hideLow: false, frozen: 'off' },
    { name: 'design anchor, frozen fish on, every keeps_days + 2 (sensitivity, not a design option)', anchor: 0, hideLow: false, frozen: 'on', slack: 2 },
  ]
  out.push(`## Synthetic 7-dinner plans (${data.synthetic.length})`, '',
    'Random mains from `recipe_browse` (has_facts, meal_type main, not hidden), with a random side when the main needs one. Not what the planner picks: no variety, season or rating weighting. A stand-in for the missing 7-dinner plans, not evidence of what households cook.', '')
  for (const v of variants) {
    const rs = data.synthetic.map((p) => analyse(p, v))
    out.push(`### ${v.name}`, '', summary(rs), '')
    if (v.anchor === 0 && !v.hideLow) {
      const fish = rs.flatMap((r) => r.found).filter((f) => lookup(f.key, 'fish') && data.lines.some((l) => l.name === f.key && l.category === 'fish'))
      out.push(`Fish rows noted "holder ikke": ${fish.filter((f) => f.kind === 'late').length} across ${rs.length} plans.`, '', causes(rs), '')
    }
  }
}
console.log(out.join('\n'))
