// Builds labelled contact sheets and index.md from a capture folder: node sheets.mjs <outdir>
import { chromium } from '@playwright/test'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { pathToFileURL } from 'node:url'

const OUT = process.argv[2]
if (!OUT) throw new Error('usage: node sheets.mjs <outdir>')

const PROJECTS = ['phone-light', 'phone-dark', 'desktop-light', 'desktop-dark']
const FLOW_PROJECTS = ['phone-light', 'phone-dark']
const KIND = { start: 'starting screen', target: 'tap target ringed in pink, before the tap', 'just-after': 'about 60 ms after the tap, animations running', settled: 'after the app went idle' }

const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'))
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const rel = (file) => relative(OUT, file)

const catalog = readJson(join(OUT, 'screens', 'catalog.json'))
const flowCatalog = existsSync(join(OUT, 'flows', 'catalog.json')) ? readJson(join(OUT, 'flows', 'catalog.json')) : []
const meta = existsSync(join(OUT, 'meta.json')) ? readJson(join(OUT, 'meta.json')) : {}

const shotsOf = (project) => {
  const dir = join(OUT, 'screens', project)
  if (!existsSync(dir)) return new Map()
  return new Map(readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => {
    const m = readJson(join(dir, f))
    return [m.name, m]
  }))
}

function page(title, cards, width) {
  return `<!doctype html><meta charset="utf-8"><style>
    body { margin: 0; padding: 24px; background: #f2f2f0; font: 14px/1.35 system-ui, sans-serif; color: #1b1b1b; }
    h1 { margin: 0 0 16px; font-size: 22px; }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, ${width}px); gap: 18px; }
    figure { margin: 0; background: #fff; border: 1px solid #d6d6d2; border-radius: 8px; overflow: hidden; }
    img { display: block; width: 100%; border-bottom: 1px solid #e3e3df; }
    figcaption { padding: 8px 10px; }
    b { display: block; font-size: 13px; }
    small { color: #555; font-size: 12px; }
    .missing { padding: 40px 10px; text-align: center; color: #a33; }
  </style><h1>${esc(title)}</h1><div class="grid">${cards.join('')}</div>`
}

const card = (img, label, note) => img
  ? `<figure><img src="${pathToFileURL(img).href}"><figcaption><b>${esc(label)}</b><small>${esc(note)}</small></figcaption></figure>`
  : `<figure><div class="missing">not captured</div><figcaption><b>${esc(label)}</b><small>${esc(note)}</small></figcaption></figure>`

const browser = await chromium.launch()
const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 })
const tmp = join(OUT, 'sheets', '.html')
mkdirSync(tmp, { recursive: true })

async function render(name, html, viewportWidth) {
  const htmlFile = join(tmp, `${name}.html`)
  writeFileSync(htmlFile, html)
  const p = await ctx.newPage()
  await p.setViewportSize({ width: viewportWidth, height: 900 })
  await p.goto(pathToFileURL(htmlFile).href)
  await p.waitForLoadState('load')
  const file = join(OUT, 'sheets', `${name}.png`)
  await p.screenshot({ path: file, fullPage: true })
  await p.close()
  return file
}

const index = []
const sheetLines = []
const missing = []
const shots = Object.fromEntries(PROJECTS.map((p) => [p, shotsOf(p)]))

for (const [tab, label] of Object.entries(catalog.tabs)) {
  const screens = catalog.screens.filter((s) => s.tab === tab)
  if (!screens.length) continue
  index.push(`\n### ${label}\n`)
  for (const s of screens) {
    for (const project of PROJECTS) {
      const m = shots[project].get(s.name)
      if (!m) {
        missing.push(`${project} ${s.name}`)
        continue
      }
      m.files.forEach((f, i) => index.push(`- \`${f}\`: ${s.about}${i ? ` (scrolled, part ${i + 1})` : ''}`))
    }
  }
  for (const project of PROJECTS) {
    const desktop = project.startsWith('desktop')
    const cards = screens.flatMap((s) => {
      const m = shots[project].get(s.name)
      if (!m) return [card(null, s.name, s.about)]
      return m.files.map((f, i) => card(join(OUT, f), `${s.name}${i ? ` @${i + 1}` : ''}`, s.about))
    })
    const file = await render(`${tab}-${project}`, page(`${label}: ${project}`, cards, desktop ? 460 : 240), desktop ? 1520 : 1600)
    sheetLines.push(`- \`${rel(file)}\`: contact sheet of ${label}, ${project}`)
  }
}

const flowIndex = []
for (const f of flowCatalog) {
  flowIndex.push(`\n### ${f.title} (\`${f.name}\`)\n\n${f.about}\n`)
  for (const project of FLOW_PROJECTS) {
    const framesFile = join(OUT, 'flows', f.name, project, 'frames.json')
    if (!existsSync(framesFile)) {
      missing.push(`${project} flow ${f.name}`)
      continue
    }
    const { frames, complete } = readJson(framesFile)
    if (!complete) missing.push(`${project} flow ${f.name} (stopped after frame ${frames.length})`)
    frames.forEach((fr, i) => flowIndex.push(`- \`${fr.file}\`: ${String(i + 1).padStart(2, '0')} ${fr.caption}; ${KIND[fr.kind]}`))
    const cards = frames.map((fr, i) => card(join(OUT, fr.file), `${String(i + 1).padStart(2, '0')} ${fr.caption}`, KIND[fr.kind]))
    const file = await render(`flow-${f.name}-${project}`, page(`${f.title}: ${project}`, cards, 240), 1600)
    sheetLines.push(`- \`${rel(file)}\`: frames of the flow "${f.title}", ${project}${complete ? '' : ' (incomplete)'}`)
  }
}

await browser.close()
rmSync(tmp, { recursive: true, force: true })

const count = PROJECTS.reduce((n, p) => n + shots[p].size, 0)
const files = PROJECTS.reduce((n, p) => n + [...shots[p].values()].reduce((k, m) => k + m.files.length, 0), 0)
const frames = flowCatalog.reduce((n, f) => n + FLOW_PROJECTS.reduce((k, p) => {
  const ff = join(OUT, 'flows', f.name, p, 'frames.json')
  return k + (existsSync(ff) ? readJson(ff).frames.length : 0)
}, 0), 0)

const md = `# Madkabalen design capture

${meta.commit ? `Captured from \`${meta.branch}\` at \`${meta.commit}\` (${meta.subject}) on ${meta.date}.` : ''}
Mocked Supabase only (e2e/visual world), clock fixed at Wednesday 9 December 2026, 16:00 Copenhagen. Phone is 390x844 at 2x, desktop 1440x900 at 1x.

- Screens: ${catalog.screens.length} screens x ${PROJECTS.length} projects = ${count} captured, ${files} PNG files (long pages are shot once per viewport height, \`@2\`, \`@3\`...).
- Flows: ${flowCatalog.length} flows x ${FLOW_PROJECTS.length} projects, ${frames} frames. Each tap has three frames: the target ringed in pink, about 60 ms after the tap, and settled.
- Missing: ${missing.length ? missing.join(', ') : 'none'}.

Each screen's \`.json\` beside its PNG lists mock calls nobody answered and page errors, if any. Each flow folder has \`frames.json\` (captions) and \`log.json\`.

## Contact sheets

${sheetLines.join('\n')}

## Screens
${index.join('\n')}

## Flows
${flowIndex.join('\n')}
`
writeFileSync(join(OUT, 'index.md'), md)
console.log(`index: ${join(OUT, 'index.md')} (${count} screens, ${files} screen files, ${frames} flow frames, ${missing.length} missing)`)
