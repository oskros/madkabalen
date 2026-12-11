// Diffs two folders of visual-harness shots: node e2e/visual/compare.mjs <before> <after> <out>
// Exits 1 when any shot differs beyond rasterisation noise, or a shot exists on one side only.
// When both folders hold computed-style dumps (VISUAL_STYLES=1), any style difference fails too.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { createRequire } from 'node:module'
import { gunzipSync } from 'node:zlib'

const require = createRequire(import.meta.url)
const { PNG } = require('playwright-core/lib/utilsBundle')
const { utils } = require('playwright-core/lib/coreBundle')
const pixelmatch = utils.getComparator('image/png')

const [before, after, out] = process.argv.slice(2)
if (!before || !after || !out) {
  console.error('usage: node e2e/visual/compare.mjs <before> <after> <out>')
  process.exit(2)
}

const files = (root, ext) => {
  const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : e.name.endsWith(ext) ? [join(dir, e.name)] : []))
  return existsSync(root) ? walk(root).map((f) => relative(root, f)).sort() : []
}
const pngs = (root) => files(root, '.png')

function exactDiff(a, b) {
  if (a.width !== b.width || a.height !== b.height) return Infinity
  const x = new Uint32Array(a.data.buffer, a.data.byteOffset, a.width * a.height)
  const y = new Uint32Array(b.data.buffer, b.data.byteOffset, b.width * b.height)
  let n = 0
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) n++
  return n
}

// Rasterisation noise: a few pixels on curved edges, each off by a few levels, that Chromium draws differently run to run.
const FAINT_DELTA_MAX = 8
const FAINT_PIXELS_MAX = 400

function classify(a, b, diff) {
  let strong = 0
  let faint = 0
  for (let i = 0; i < diff.data.length; i += 4) {
    if (diff.data[i] !== 255 || diff.data[i + 1] !== 0 || diff.data[i + 2] !== 0) continue
    let delta = 0
    for (let c = 0; c < 4; c++) delta = Math.max(delta, Math.abs(a.data[i + c] - b.data[i + c]))
    if (delta > FAINT_DELTA_MAX) strong++
    else faint++
  }
  return { strong, faint }
}

const left = pngs(before)
const right = new Set(pngs(after))
const rows = []
for (const file of left) {
  if (!right.has(file)) {
    rows.push({ file, status: 'missing-after' })
    continue
  }
  right.delete(file)
  const a = readFileSync(join(before, file))
  const b = readFileSync(join(after, file))
  const exact = exactDiff(PNG.sync.read(a), PNG.sync.read(b))
  if (exact === 0) {
    rows.push({ file, status: 'same', exact: 0 })
    continue
  }
  const res = pixelmatch(b, a, { threshold: 0, maxDiffPixels: 0 })
  const sized = res?.errorMessage.includes('Expected an image')
  const { strong, faint } = res === null ? { strong: 0, faint: 0 } : sized ? { strong: Infinity, faint: 0 } : classify(PNG.sync.read(a), PNG.sync.read(b), PNG.sync.read(res.diff))
  const noise = strong === 0 && faint <= FAINT_PIXELS_MAX
  const row = { file, status: noise ? 'noise-only' : 'diff', exact, strong, faint, message: sized ? res.errorMessage : null }
  if (res?.diff) {
    const base = join(out, 'diffs', file.replace(/\.png$/, ''))
    mkdirSync(dirname(base), { recursive: true })
    writeFileSync(`${base}.diff.png`, res.diff)
    copyFileSync(join(before, file), `${base}.before.png`)
    copyFileSync(join(after, file), `${base}.after.png`)
  }
  rows.push(row)
}
for (const file of right) rows.push({ file, status: 'missing-before' })

const STYLE_EXAMPLES = 20
const styleRows = []
const leftStyles = files(before, '.styles.json.gz')
const rightStyles = new Set(files(after, '.styles.json.gz'))
const label = (dump, key) => {
  const cls = dump.classes?.[key.split('|')[0].replace(/::(before|after)$/, '')]
  return cls ? ` (.${cls.trim().split(/\s+/).join('.')})` : ''
}
const parse = (s) => Object.fromEntries(s.split(';').map((d) => [d.slice(0, d.indexOf(':')), d.slice(d.indexOf(':') + 1)]))
for (const file of leftStyles) {
  if (!rightStyles.has(file)) {
    styleRows.push({ file, changed: 'missing-after', examples: [] })
    continue
  }
  rightStyles.delete(file)
  const sorted = (dump) => Object.fromEntries(Object.entries(dump).filter(([kind]) => kind !== 'classes').map(([kind, styles]) => [kind, Object.fromEntries(Object.entries(styles).map(([k, v]) => [k, v.split(';').sort().join(';')]))]))
  const raw = [before, after].map((root) => JSON.parse(gunzipSync(readFileSync(join(root, file))).toString()))
  const [a, b] = raw.map((dump) => ({ ...sorted(dump), classes: dump.classes }))
  const examples = []
  let changed = 0
  for (const kind of ['plain', 'forced']) {
    const keys = new Set([...Object.keys(a[kind]), ...Object.keys(b[kind])])
    for (const key of keys) {
      if (a[kind][key] === b[kind][key]) continue
      changed++
      if (examples.length >= STYLE_EXAMPLES) continue
      if (!a[kind][key] || !b[kind][key]) {
        examples.push(`${kind} ${key}${label(b, key)}: ${a[kind][key] ? 'gone' : 'new'}`)
        continue
      }
      const [x, y] = [parse(a[kind][key]), parse(b[kind][key])]
      const props = Object.keys({ ...x, ...y }).filter((p) => x[p] !== y[p])
      examples.push(`${kind} ${key}${label(b, key)}: ${props.map((p) => `${p} ${x[p]} -> ${y[p]}`).join(', ')}`)
    }
  }
  if (changed) styleRows.push({ file, changed, examples })
}
for (const file of rightStyles) styleRows.push({ file, changed: 'missing-before', examples: [] })

const count = (s) => rows.filter((r) => r.status === s).length
const failing = [...rows.filter((r) => r.status !== 'same' && r.status !== 'noise-only'), ...styleRows]
const lines = [
  '# Visual diff',
  '',
  `Before: \`${before}\``,
  `After: \`${after}\``,
  '',
  `${rows.length} shots: ${count('same')} identical, ${count('noise-only')} rasterisation noise only, ${count('diff')} different, ${count('missing-after') + count('missing-before')} on one side only.`,
  '',
  ...(leftStyles.length ? [`${leftStyles.length} computed-style dumps compared: ${styleRows.length} differ.`, ''] : []),
  failing.length === 0 ? '**Result: zero diff.**' : `**Result: ${failing.length} shots or style dumps differ.**`,
  '',
  ...(rows.some((r) => r.status !== 'same') ? ['| Shot | Status | Pixels changed | Changed by more than 8 levels | Faint, not antialiasing |', '|---|---|---|---|---|', ...rows.filter((r) => r.status !== 'same').map((r) => `| ${r.file} | ${r.status} | ${r.exact ?? ''} | ${r.strong ?? ''} | ${r.faint ?? ''} |`)] : []),
  '',
  ...styleRows.flatMap((r) => [`## Styles: ${r.file} (${r.changed})`, '', ...r.examples.map((e) => `- \`${e}\``), '']),
]
mkdirSync(out, { recursive: true })
writeFileSync(join(out, 'summary.md'), lines.join('\n'))
writeFileSync(join(out, 'summary.json'), JSON.stringify({ shots: rows, styles: styleRows }, null, 2))
console.log(lines.join('\n'))
process.exit(failing.length ? 1 : 0)
