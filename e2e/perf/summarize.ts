/**
 * Markdown tables from the run files of one or more rounds.
 * Run: node e2e/perf/summarize.ts RUNS_DIR ROUND [ROUND...]
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Run } from './analyse.ts'

const [dir, ...rounds] = process.argv.slice(2)
const runs: Run[] = readdirSync(dir)
  .filter((f) => f.endsWith('.json') && rounds.some((r) => f.startsWith(`${r}-`)))
  .map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as Run)

const median = (xs: number[]) => {
  if (!xs.length) return NaN
  const s = [...xs].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}
const ms = (n: number) => (Number.isNaN(n) ? '-' : `${Math.round(n)}`)
const kb = (n: number) => (Number.isNaN(n) ? '-' : (n / 1024).toFixed(1))
const spread = (xs: number[]) => `${ms(median(xs))} (${ms(Math.min(...xs))}-${ms(Math.max(...xs))})`
const table = (head: string[], rows: (string | number)[][]) =>
  [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.join(' | ')} |`)].join('\n')

const ok = (r: Run) => !r.failure
const temp = (r: Run) => (r.cold ? (r.target === 'live' ? 'first' : 'cold') : 'warm')
const groupKey = (r: Run) => `${r.target} · ${r.profile === 'none' ? 'no throttling' : 'Fast 4G'} · ${temp(r)}${ok(r) ? '' : ` · FAILED: ${r.failure}`}`
const groups = new Map<string, Run[]>()
for (const r of runs.sort((a, b) => a.target.localeCompare(b.target) || b.profile.localeCompare(a.profile) || Number(b.cold) - Number(a.cold) || a.run - b.run)) {
  groups.set(groupKey(r), [...(groups.get(groupKey(r)) ?? []), r])
}

const out: string[] = []
out.push(`Rounds: ${rounds.join(', ')}. ${runs.length} runs. Times in ms, median (min-max).`, '')

out.push('### Total: tap on Lav madplan to finished proposal', '')
out.push(table(['group', 'n', 'total', 'network busy', 'client, no request in flight', 'of which long tasks', 'requests', 'max parallel', 'failed requests', 'runs at (UTC) and notes'],
  [...groups].map(([k, rs]) => [k, rs.length, spread(rs.map((r) => r.derived.totalMs)), spread(rs.map((r) => r.derived.networkMs)), spread(rs.map((r) => r.derived.clientMs)),
    ms(median(rs.map((r) => r.derived.longTaskOffNetworkMs))), ms(median(rs.map((r) => r.derived.requests))), ms(median(rs.map((r) => r.derived.maxConcurrency))), rs.reduce((n, r) => n + r.derived.failed, 0),
    [rs.map((r) => r.at.slice(11, 16)).join(', '), ...new Set(rs.map((r) => r.note).filter(Boolean))].join('; ')])))
out.push('')

const stageNames = [...new Set(runs.flatMap((r) => r.derived.stages.map((s) => s.stage)))]
out.push('### Per stage (time the progress text was shown)', '')
out.push(table(['group', 'tap to first text', ...stageNames], [...groups].map(([k, rs]) => [k, ms(median(rs.map((r) => r.derived.firstStageMs ?? NaN))),
  ...stageNames.map((s) => ms(median(rs.map((r) => r.derived.stages.filter((x) => x.stage === s).reduce((n, x) => n + x.ms, 0)))))])))
out.push('')

out.push('### App open (context, not the target)', '')
out.push(table(['group', 'tabs painted', 'Ny madplan ready and network quiet (incl. 750 ms quiet wait)'], [...groups].map(([k, rs]) => [k, ms(median(rs.map((r) => r.derived.appShellMs ?? NaN))), spread(rs.map((r) => r.derived.appReadyMs))])))
out.push('')

for (const [k, rs] of groups) {
  const names = [...new Set(rs.flatMap((r) => r.derived.calls.map((c) => c.name)))]
  const rows = names.map((name) => {
    const per = rs.map((r) => r.derived.calls.filter((c) => c.name === name))
    const all = per.flat()
    return {
      name,
      start: median(all.map((c) => c.startMs)),
      row: [name, ms(median(per.map((p) => p.length))), ms(median(all.map((c) => c.startMs))), spread(all.map((c) => c.ms)), ms(median(all.filter((c) => c.waitMs !== null).map((c) => c.waitMs!))),
        kb(median(all.map((c) => c.bytes))), kb(median(all.map((c) => c.decoded))), [...new Set(all.map((c) => c.stage))].join(', ')],
    }
  }).sort((a, b) => a.start - b.start)
  out.push(`### Requests: ${k}`, '')
  out.push(table(['call', 'per run', 'start', 'duration', 'server wait (TTFB)', 'KB on wire', 'KB decoded', 'stage'], rows.map((r) => r.row)))
  out.push('')
  const mid = [...rs].sort((a, b) => a.derived.totalMs - b.derived.totalMs)[Math.floor((rs.length - 1) / 2)]
  out.push(`Critical path of the median run (#${mid.run}, ${mid.derived.totalMs} ms): requests that overlap form one wave; waves run one after another.`, '')
  const count = (xs: string[]) => [...xs.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map<string, number>())].map(([n, c]) => (c > 1 ? `${n} ×${c}` : n)).join(', ')
  out.push(table(['wave', 'start', 'length', 'gap before (no request in flight)', 'longest', 'calls'], mid.derived.waves.map((w, i) => [i + 1, w.startMs, w.ms, w.gapBeforeMs, w.longest, count(w.calls)])))
  const tail = mid.derived.totalMs - Math.max(0, ...mid.derived.waves.map((w) => w.endMs))
  out.push(tail >= 0 ? `After the last wave: ${tail} ms until the proposal showed.` : `The last wave ended ${-tail} ms after the proposal showed.`, '')
}

console.log(out.join('\n'))
