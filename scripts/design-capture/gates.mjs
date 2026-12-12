// Reads a design capture and the check results gates.sh collected, and writes <outdir>/gates.md (and gates-style-diff.md).
// Usage: node scripts/design-capture/gates.mjs <outdir> <checksdir> [prevdir]. Exits 1 when a failing gate fails.
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gunzipSync } from 'node:zlib'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = join(HERE, '..', '..')
const LIMITS = JSON.parse(readFileSync(join(HERE, 'limits.json'), 'utf8'))
const [out, checks, prevArg] = process.argv.slice(2)
if (!out || !checks) {
  console.error('usage: node scripts/design-capture/gates.mjs <outdir> <checksdir> [prevdir]')
  process.exit(2)
}

const md = []
const summary = []
let failed = false
const gate = (id, title, pass, line, informational = false) => {
  if (!pass && !informational) failed = true
  summary.push(`| ${id} | ${title} | ${informational ? 'info' : pass ? 'pass' : '**fail**'} | ${line} |`)
}
const readGz = (f) => JSON.parse(gunzipSync(readFileSync(f)).toString())
const measures = (dir, project) => {
  const d = join(dir, 'measure', project)
  if (!existsSync(d)) return new Map()
  return new Map(readdirSync(d).filter((f) => f.endsWith('.json.gz')).sort().map((f) => [f.replace(/\.json\.gz$/, ''), readGz(join(d, f))]))
}
const projects = (dir) => (existsSync(join(dir, 'measure')) ? readdirSync(join(dir, 'measure')).sort() : [])
const tally = (values) => {
  const m = new Map()
  for (const v of values) m.set(v, (m.get(v) ?? 0) + 1)
  return [...m.entries()].sort((a, b) => b[1] - a[1])
}
const show = (entries, max = 12) => entries.slice(0, max).map(([v, n]) => `${v} (${n})`).join(', ') + (entries.length > max ? `, +${entries.length - max} more` : '')

// a. type checks and unit tests
{
  const status = JSON.parse(readFileSync(join(checks, 'status.json'), 'utf8'))
  const vitest = existsSync(join(checks, 'vitest.json')) ? JSON.parse(readFileSync(join(checks, 'vitest.json'), 'utf8')) : null
  const contrast = vitest?.testResults.find((r) => r.name.endsWith('src/contrast.test.ts'))
  const cPass = contrast ? contrast.assertionResults.filter((t) => t.status === 'passed').length : 0
  const cFail = contrast ? contrast.assertionResults.filter((t) => t.status === 'failed') : []
  const ok = status.tsc === 0 && status.tscE2e === 0 && status.vitest === 0 && contrast && cFail.length === 0
  md.push('## a. Type checks and unit tests', '',
    `- \`tsc -b\`: ${status.tsc === 0 ? 'pass' : 'fail'}`,
    `- \`tsc -p e2e\`: ${status.tscE2e === 0 ? 'pass' : 'fail'}`,
    `- vitest (empty VITE_SUPABASE_*): ${vitest ? `${vitest.numPassedTests} passed, ${vitest.numFailedTests} failed, ${vitest.numTotalTestSuites} suites` : 'no report'}`,
    `- \`src/contrast.test.ts\` (Filt, light and dark): ${contrast ? `${cPass} passed, ${cFail.length} failed` : 'not run'}`,
    ...cFail.map((t) => `  - ${t.fullName}`),
    ...(vitest ? vitest.testResults.flatMap((r) => r.assertionResults.filter((t) => t.status === 'failed').map((t) => `  - failed: ${relative(ROOT, r.name)} > ${t.fullName}`)).slice(0, 40) : []),
    '', 'Logs: `checks/tsc.log`, `checks/tsc-e2e.log`, `checks/vitest.log`.', '')
  gate('a', 'tsc, tsc e2e, vitest, contrast', ok, `vitest ${vitest?.numPassedTests ?? 0}/${vitest?.numTotalTests ?? 0}, contrast ${cPass}/${cPass + cFail.length}`)
}

// b. touch targets on phone
{
  const min = LIMITS.touchMin
  const rows = []
  let measured = 0
  const phones = projects(out).filter((p) => p.startsWith('phone'))
  for (const project of phones) {
    for (const [screen, m] of measures(out, project)) {
      for (const t of m.targets ?? []) {
        measured++
        if (t.w < min - 0.5 || t.h < min - 0.5) rows.push({ project, screen, ...t })
      }
    }
  }
  const unique = new Map()
  for (const r of rows) {
    const key = `${r.screen}|${r.path}`
    const seen = unique.get(key)
    if (seen) seen.projects.push(r.project)
    else unique.set(key, { ...r, projects: [r.project] })
  }
  const list = [...unique.values()]
  const byControl = tally(list.map((r) => r.desc.replace(/ ".*$/, '')))
  md.push(`## b. Touch targets (phone, at least ${min}x${min} CSS px)`, '',
    `${measured} target measurements in ${phones.join(' and ') || 'no phone project'}; ${list.length} distinct targets below ${min} px on some screen.`,
    'Hit areas are probed with elementFromPoint from the centre outwards, so a pseudo-element or wrapping label that enlarges the target counts; controls covered by a scrim are skipped.', '',
    '### By control', '', '| Control | Screens |', '| --- | --- |', ...byControl.map(([c, n]) => `| \`${c}\` | ${n} |`), '',
    '### Every violation', '', '| Screen | Target | Hit area (w x h) | Box | Projects |', '| --- | --- | --- | --- | --- |',
    ...list.map((r) => `| ${r.screen} | \`${r.desc.replace(/\|/g, '\\|')}\`${r.disabled ? ' (disabled)' : ''} | ${r.w} x ${r.h} | ${r.box.join(' x ')} | ${r.projects.join(', ')} |`), '')
  gate('b', 'Touch targets >= 44 px', list.length === 0 && measured > 0, `${list.length} violations (${byControl.length} control kinds) in ${measured} measurements`)
}

// c. pattern counts per control type
{
  const lines = ['## c. Control patterns', '',
    'Distinct values over every captured screen. Geometry and font sizes from phone-light, background colours per theme (phone-light, phone-dark). Desktop geometry is listed for reference. Limits come from `scripts/design-capture/limits.json`, which follows the decision log.', '']
  const all = (project) => [...measures(out, project).values()].flatMap((m) => m.controls ?? [])
  const light = all('phone-light')
  const dark = all('phone-dark')
  const desk = all('desktop-light')
  const metrics = {
    height: (c) => `${c.h}px`, size: (c) => `${c.w}x${c.h}`, radius: (c) => c.radius, 'font size': (c) => c.fs,
  }
  const over = []
  const counts = []
  for (const type of [...new Set([...light, ...desk].map((c) => c.type))]) {
    const mine = light.filter((c) => c.type === type)
    lines.push(`### ${type}`, '', '| Metric | Variants | Values (count) |', '| --- | --- | --- |')
    for (const [metric, f] of Object.entries(metrics)) {
      if (metric === 'size' && type !== 'icon button') continue
      const t = tally(mine.map(f))
      const limit = LIMITS.variants[type]?.[metric]
      if (limit !== undefined && t.length > limit) over.push(`${type} ${metric} ${t.length} > ${limit}`)
      lines.push(`| ${metric}${limit !== undefined ? ` (limit ${limit})` : ''} | ${t.length} | ${show(t)} |`)
      if (limit !== undefined) counts.push(`${type} ${metric} ${t.length}/${limit}`)
    }
    for (const [label, set] of [['background, light', mine], ['background, dark', dark.filter((c) => c.type === type)]]) {
      const t = tally(set.map((c) => c.bg))
      lines.push(`| ${label} | ${t.length} | ${show(t)} |`)
    }
    const dh = tally(desk.filter((c) => c.type === type).map((c) => `${c.h}px`))
    lines.push(`| height, desktop | ${dh.length} | ${show(dh)} |`, '')
    const byClass = tally(mine.map((c) => `${c.cls} @ ${c.h}px`))
    lines.push('<details><summary>Class and height combinations</summary>', '', ...byClass.map(([v, n]) => `- \`${v}\` (${n})`), '', '</details>', '')
  }
  const screensOf = (project) => [...measures(out, project).entries()].flatMap(([screen, m]) => (m.controls ?? []).map((c) => ({ ...c, screen })))
  const clipped = [...screensOf('phone-light'), ...screensOf('phone-dark')].filter((c) => c.clipped && (c.type === 'chip' || c.type === 'segmented'))
  const clippedNames = tally(clipped.map((c) => `${c.screen}: ${c.type} "${c.name}"`))
  if (clipped.length) over.push(`${clippedNames.length} chip or segment labels cut with an ellipsis`)
  lines.push('### Truncated chip and segment labels (phone, 390 px)', '', ...(clippedNames.length ? clippedNames.map(([v]) => `- ${v}`) : ['None.']), '')
  md.push(...lines)
  gate('c', 'Control variants within limits', over.length === 0 && light.length > 0, over.length ? over.join('; ') : `${counts.join(', ')}, truncated labels 0`)
}

// d. colour literals outside the token files
{
  const TOKEN_FILES = new Set(['src/tokens.css'])
  const NAMED = new Set('aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen'.split(' '))
  const walk = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : f.endsWith('.css') ? [join(d, f)] : []))
  const offenders = []
  for (const file of walk(join(ROOT, 'src'))) {
    const rel = relative(ROOT, file)
    if (TOKEN_FILES.has(rel)) continue
    const css = readFileSync(file, 'utf8')
    const plain = css.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '))
    for (const m of plain.matchAll(/([\w-]+)\s*:\s*([^;{}]+)/g)) {
      const value = m[2].replace(/--[\w-]+/g, '')
      const hits = [
        ...value.matchAll(/#[0-9a-f]{3,8}\b/gi), ...value.matchAll(/\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/gi),
        ...[...value.matchAll(/[a-z]+/gi)].filter((w) => NAMED.has(w[0].toLowerCase())),
      ]
      if (!hits.length) continue
      const line = plain.slice(0, m.index).split('\n').length
      offenders.push(`- \`${rel}:${line}\` \`${m[1]}: ${m[2].trim()}\``)
    }
  }
  md.push('## d. Colour literals outside the token files', '', `Token files: ${[...TOKEN_FILES].map((f) => `\`${f}\``).join(', ')}.`, '',
    ...(offenders.length ? offenders : ['None.']), '')
  gate('d', 'No colour literals outside tokens', offenders.length === 0, `${offenders.length} offenders`)
}

// e. layout shift in the recorded flows
{
  const max = LIMITS.shiftMax
  const rows = []
  const flowsDir = join(out, 'flows')
  const flows = existsSync(flowsDir) ? readdirSync(flowsDir).filter((f) => statSync(join(flowsDir, f)).isDirectory()).sort() : []
  const lines = []
  let worstTap = 0
  let worstIdle = 0
  let missing = 0
  for (const flow of flows) {
    for (const project of readdirSync(join(flowsDir, flow)).sort()) {
      const f = join(flowsDir, flow, project, 'motion.json')
      if (!existsSync(f)) {
        missing++
        continue
      }
      const motion = JSON.parse(readFileSync(f, 'utf8'))
      const tap = motion.filter((m) => m.kind === 'after-tap' && !m.disclosure)
      const idle = motion.filter((m) => m.kind === 'idle')
      const t = Math.max(0, ...tap.map((m) => m.max))
      const i = Math.max(0, ...idle.map((m) => m.max))
      worstTap = Math.max(worstTap, t)
      worstIdle = Math.max(worstIdle, i)
      lines.push(`| ${flow} | ${project} | ${t} | ${i} | ${motion.filter((m) => m.disclosure).map((m) => `${m.step} (${m.max})`).join('; ') || ''} |`)
      for (const m of motion) {
        if (m.max > max && !m.disclosure) rows.push(`- ${flow}, ${project}, ${m.kind}: ${m.step}: ${m.top.filter((s) => s.px > max).map((s) => `\`${s.desc}\` ${s.px} px`).join(', ')}`)
      }
    }
  }
  md.push(`## e. Layout shift in flows (fail above ${max} px)`, '',
    'Positions are layout positions (offsetTop chains), so scrolling and transform animations are not shifts. After a tap: the frame 60 ms after the tap against the settled frame, leaving out the tapped element, its ancestors and its contents. Idle: the settled layout against the layout just before the next tap, and 800 ms after the first and last frames. A tap that toggles `aria-expanded` is a disclosure: its unfolding is listed, not failed.', '',
    '| Flow | Project | Max after tap (px) | Max idle (px) | Disclosures (max px) |', '| --- | --- | --- | --- | --- |', ...lines, '',
    '### Above the limit', '', ...(rows.length ? rows : ['None.']), '')
  gate('e', 'Layout shift <= 24 px', rows.length === 0 && flows.length > 0 && missing === 0, `max after tap ${worstTap} px, max idle ${worstIdle} px, ${rows.length} steps over${missing ? `, ${missing} flows without motion data` : ''}`)
}

// f. style diff against the previous round
{
  const prev = prevArg || (() => {
    const parent = dirname(out)
    const meta = (d) => {
      try {
        return JSON.parse(readFileSync(join(d, 'meta.json'), 'utf8')).date
      } catch {
        return null
      }
    }
    const mine = meta(out)
    return readdirSync(parent).map((d) => join(parent, d))
      .filter((d) => d !== out && existsSync(join(d, 'measure')) && meta(d) && (!mine || meta(d) < mine))
      .sort((a, b) => meta(b).localeCompare(meta(a)))[0]
  })()
  if (!prev || !existsSync(join(prev, 'measure'))) {
    md.push('## f. Style diff against the previous round', '', `No previous capture with computed-style dumps${prev ? ` (\`${prev}\` has none)` : ''}; this capture is the baseline for the next round.`, '')
    gate('f', 'Style diff vs previous round', true, `no baseline${prevArg ? ` in ${basename(prevArg)}` : ''}; this round is the baseline`, true)
  } else {
    const groups = new Map()
    let changed = 0
    let moved = 0
    const added = new Set()
    const removed = new Set()
    for (const project of projects(out)) {
      const before = measures(prev, project)
      for (const [screen, now] of measures(out, project)) {
        const was = before.get(screen)
        if (!was) {
          added.add(screen)
          continue
        }
        const props = now.props
        for (const [path, values] of Object.entries(now.styles)) {
          const old = was.styles[path]
          const cls = now.classes[path] || `<${path.split('>').pop().split(':')[0]}>`
          if (!old || was.classes[path] !== now.classes[path]) {
            moved++
            continue
          }
          const diffs = props.flatMap((p, i) => (was.props[i] === p && old[i] !== values[i] ? [`${p}: ${old[i]} → ${values[i]}`] : []))
          if (!diffs.length) continue
          changed++
          const g = groups.get(cls) ?? { n: 0, screens: new Set(), props: new Map() }
          g.n++
          g.screens.add(screen)
          for (const d of diffs) g.props.set(d, (g.props.get(d) ?? 0) + 1)
          groups.set(cls, g)
        }
      }
      for (const screen of before.keys()) if (!measures(out, project).has(screen)) removed.add(screen)
    }
    const sorted = [...groups.entries()].sort((a, b) => b[1].n - a[1].n)
    const detail = ['# Style diff', '', `Against \`${prev}\`. Elements are matched by DOM path; an element whose path or class changed is counted as moved, not compared.`, '',
      ...sorted.flatMap(([cls, g]) => [`## \`${cls}\``, '', `${g.n} elements on ${g.screens.size} screens: ${[...g.screens].slice(0, 8).join(', ')}${g.screens.size > 8 ? ', ...' : ''}`, '',
        ...[...g.props.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([d, n]) => `- ${d} (${n})`), ''])]
    writeFileSync(join(out, 'gates-style-diff.md'), detail.join('\n'))
    md.push('## f. Style diff against the previous round', '', `Against \`${prev}\`: ${changed} elements changed style in ${groups.size} class groups; ${moved} elements moved or changed class (not compared); new screens: ${[...added].join(', ') || 'none'}; dropped screens: ${[...removed].join(', ') || 'none'}.`, '',
      'Largest groups (full list in `gates-style-diff.md`):', '', ...sorted.slice(0, 25).map(([cls, g]) => `- \`${cls}\`: ${g.n} elements, ${g.screens.size} screens`), '')
    gate('f', 'Style diff vs previous round', true, `${changed} elements in ${groups.size} class groups changed`, true)
  }
}

const meta = existsSync(join(out, 'meta.json')) ? JSON.parse(readFileSync(join(out, 'meta.json'), 'utf8')) : {}
writeFileSync(join(out, 'gates.md'), [
  '# Design gates', '', `Capture of \`${meta.branch ?? '?'}\` at \`${meta.commit ?? '?'}\` (${meta.subject ?? ''}). Overall: **${failed ? 'fail' : 'pass'}**.`, '',
  '| Gate | Check | Result | Numbers |', '| --- | --- | --- | --- |', ...summary, '', ...md,
].join('\n'))
console.log(summary.join('\n'))
console.log(`gates: ${failed ? 'FAIL' : 'pass'} (${join(out, 'gates.md')})`)
process.exit(failed ? 1 : 0)
