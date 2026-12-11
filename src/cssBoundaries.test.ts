import { describe, expect, it } from 'vitest'

const SHEETS = import.meta.glob<string>('./*.css', { query: '?raw', import: 'default', eager: true })
const CODE = import.meta.glob<string>(['./**/*.{ts,tsx}', '!./**/*.test.{ts,tsx}', '../index.html'], { query: '?raw', import: 'default', eager: true })

/** Shared components and the stylesheet that owns their look. Add a shared component here when it gets its own sheet. */
const OWNED: [RegExp, string[]][] = [
  [/^bell$/, ['bell.css']],
  [/^page-(head|head-row|title|sub|back|lead)$/, ['pageHeader.css']],
  [/^(btn|icon-btn|chip|link-btn|seg)$/, ['primitives.css']],
  [/^sheet(-scroll|-grip|-head)?$/, ['sheet.css', 'styles.css']],
  [/^add-(row|hit|mark|name|tag|flag|turn)$/, ['addSheet.css']],
  [/^star(-rating|-effect)?$/, ['stars.css']],
]

/** The module that imports each owned sheet, and is the only one that does. */
const IMPORTER: Record<string, string> = { 'bell.css': 'Notifications.tsx', 'pageHeader.css': 'PageHeader.tsx', 'sheet.css': 'Sheet.tsx', 'stars.css': 'Stars.tsx', 'primitives.css': 'main.tsx' }

const LAYOUT = /^(position|z-index|margin(-[a-z-]+)?|flex(-[a-z]+)?|order|grid-(area|column|row)(-[a-z]+)?|align-self|justify-self|max-width|min-width)$/

/** Sheets that lay out the whole app and may key on what it shows. */
const APP_LAYOUT = new Set(['styles.css', 'bell.css'])

/** Classes the code builds from a prefix and a value. */
const DYNAMIC = /^(cat|tone|level|sync|accent|slide)-/

/** Today's violations. The list only shrinks: fix one, delete its line. */
const BASELINE: string[] = [
  'addSheet.css  .add-x.icon-btn  styles .icon-btn (width, height, color)',
  'addSheet.css  .app:has(.add-fab)  keys on app-level :has()',
  'explore.css  .active-filters .link-btn  styles .link-btn (min-height, padding, font-size, font-weight, color, text-decoration)',
  'explore.css  .active-filters .link-btn:hover  styles .link-btn (color, text-decoration)',
  'explore.css  .filter-sheet .sheet-scroll  styles .sheet-scroll (padding-bottom)',
  'explore.css  .retry .chip  styles .chip (color)',
  'explore.css  .shelf-nav .icon-btn:not(:disabled):hover  styles .icon-btn (border-color)',
  'household.css  .chip-grid .chip  styles .chip (padding-inline, white-space, line-height, text-align, hyphens)',
  'household.css  .chip-grid .chip.on  styles .chip (padding-inline, white-space, line-height, text-align, hyphens)',
  'household.css  .group .row > .seg  styles .seg (grid-auto-columns)',
  'household.css  .name-field .btn  styles .btn (width)',
  'household.css  .row-buttons  !important',
  'household.css  .row-confirm  !important',
  'household.css  .zone-head .link-btn[hidden]  styles .link-btn (display, visibility)',
  'ingredientSearch.css  .isearch .add-hit  styles .add-hit (padding)',
  'ingredientSearch.css  .isearch .add-hit:disabled  styles .add-hit (opacity)',
  'ingredientSearch.css  .isearch .add-row.fresh .add-mark  reaches inside .add-row',
  'ingredientSearch.css  .isearch .add-row.fresh .add-mark  styles .add-mark (animation)',
  'ingredientSearch.css  .isearch .add-row.hl .add-mark  reaches inside .add-row',
  'ingredientSearch.css  .isearch .add-row.hl .add-mark  styles .add-mark (border-color)',
  'ingredientSearch.css  .sheet .isearch .add-drop  reaches inside .sheet',
  'ingredientSearch.css  .sheet .isearch .add-field  reaches inside .sheet',
  'lists.css  .bought-head .link-btn  styles .link-btn (min-height, padding, border-radius, text-decoration, font-weight)',
  'lists.css  .bought-head .link-btn  styles .link-btn (min-height, padding, font-size, font-weight, color)',
  'lists.css  .bought-head .link-btn:active  styles .link-btn (background)',
  'lists.css  .family-head .link-btn  styles .link-btn (padding, font-size, font-weight, letter-spacing, text-transform, color)',
  'lists.css  .list-cards .icon-btn.list-card-more  styles .icon-btn (border-color, background, box-shadow)',
  'lists.css  .list-cards .icon-btn.list-card-more:active  styles .icon-btn (background)',
  'lists.css  .qty-step .icon-btn  styles .icon-btn (font-size)',
  'madplan.css  .day-menu .sheet-grip  styles .sheet-grip (display)',
  'madplan.css  .day-menu .sheet-scroll  styles .sheet-scroll (padding)',
  'madplan.css  .sheet.pop.day-menu  styles .sheet (--pop-w, max-height)',
  'news.css  .sheet.news-sheet  styles .sheet (width)',
  'rateSheet.css  .rate-sheet .star  styles .star (width, height, border-radius)',
  'rateSheet.css  .rate-sheet .star svg  reaches inside .star',
  'rateSheet.css  .rate-sheet .star-effect  styles .star-effect (display)',
  'rateSheet.css  .rate-sheet .star.on svg  reaches inside .star',
  'rateSheet.css  .rate-sheet .star:nth-child(2).on svg  reaches inside .star',
  'rateSheet.css  .rate-sheet .star:nth-child(3).on svg  reaches inside .star',
  'rateSheet.css  .rate-sheet .star:nth-child(4).on svg  reaches inside .star',
  'rateSheet.css  .rate-sheet .star:nth-child(5).on svg  reaches inside .star',
  'rateSheet.css  .sheet.rate-sheet  styles .sheet (width)',
  'reviews.css  .composer .star-effect  styles .star-effect (display)',
  'reviews.css  .composer-actions .btn.small  styles .btn (min-height, padding, font-size)',
  'reviews.css  .post-actions .link-btn  styles .link-btn (padding, font-size)',
  'reviews.css  .post-confirm .btn.small  styles .btn (min-height, padding, font-size)',
  'sheet.css  .sheet.sheet  doubled class',
  'stars.css  .rating-hidden .link-btn  styles .link-btn (padding, font-size, color, font-weight, text-decoration)',
  'styles.css  .chat-starters .chip  styles .chip (--chip-x, padding-block)',
  'styles.css  .day-actions .icon-btn  styles .icon-btn (width, height)',
  'styles.css  .day-actions .icon-btn svg  reaches inside .icon-btn',
  'styles.css  .pairs-with .link-btn  styles .link-btn (padding, color, font-size, font-weight, text-align, overflow-wrap)',
  'styles.css  .pairs-with .link-btn:hover  styles .link-btn (color)',
  'styles.css  .plan-settings > .btn  styles .btn (display)',
  'styles.css  .rate-status .link-btn  styles .link-btn (padding, font-size)',
  'styles.css  .retired-note .link-btn  styles .link-btn (padding, color, font-size, font-weight)',
  'styles.css  .season-title .icon-btn  styles .icon-btn (border-color)',
  'styles.css  .sheet .notif-remove.icon-btn  styles .icon-btn (border-color, background, box-shadow, color)',
  'styles.css  .sheet .rate-day-head .notif-remove.icon-btn  styles .icon-btn (width, height)',
]

/** Classes no code uses. The list only shrinks. */
const DEAD_BASELINE: string[] = [
  'lists.css  .list-card-kind',
  'lists.css  .pantry-actions',
  'lists.css  .pantry-step',
  'lists.css  .pantry-title',
  'madplan.css  .day-moves',
  'styles.css  .pantry-actions',
]

/** Sheets more than one module imports. The list only shrinks. */
const SHARED_IMPORT_BASELINE: string[] = [
  'addSheet.css  AddSheet.tsx, IngredientSearch.tsx',
  'setup.css  Setup.tsx, Start.tsx',
]

type Rule = { file: string; selector: string; decls: string[]; reducedMotion: boolean }

function selectorList(prelude: string): string[] {
  const out = ['']
  let depth = 0
  for (const c of prelude) {
    if (c === '(') depth++
    if (c === ')') depth--
    if (c === ',' && depth === 0) out.push('')
    else out[out.length - 1] += c
  }
  return out.map((s) => s.trim()).filter(Boolean)
}

function rules(file: string, css: string): Rule[] {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '')
  const out: Rule[] = []
  const stack: string[] = []
  let buf = ''
  for (const c of text) {
    if (c === '{') {
      stack.push(buf.trim())
      buf = ''
    } else if (c === '}') {
      const prelude = stack.pop() ?? ''
      if (!prelude.startsWith('@') && !/^(from|to|\d+%)/.test(prelude)) {
        const decls = buf.split(';').map((d) => d.trim()).filter(Boolean)
        const reducedMotion = stack.some((s) => s.includes('prefers-reduced-motion'))
        for (const selector of selectorList(prelude)) out.push({ file, selector, decls, reducedMotion })
      }
      buf = ''
    } else buf += c
  }
  return out
}

const ALL = Object.entries(SHEETS).flatMap(([path, css]) => rules(path.slice(2), css))

const owner = (cls: string) => OWNED.find(([rx]) => rx.test(cls))?.[1]

function compounds(selector: string): string[] {
  const out = ['']
  let depth = 0
  for (const c of selector) {
    if (c === '(') depth++
    if (c === ')') depth--
    if (depth === 0 && /[\s>+~]/.test(c)) {
      if (out[out.length - 1]) out.push('')
    } else out[out.length - 1] += c
  }
  return out.filter(Boolean)
}

const classesIn = (s: string) => [...s.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)].map((m) => m[1])
const ownCompound = (compound: string) => compound.replace(/:(has|not|is|where)\((?:[^()]|\([^()]*\))*\)/g, '')

function violations(r: Rule): string[] {
  const out: string[] = []
  const parts = compounds(r.selector)
  parts.forEach((part, i) => {
    for (const cls of classesIn(ownCompound(part))) {
      const homes = owner(cls)
      if (!homes || homes.includes(r.file)) continue
      if (i < parts.length - 1) out.push(`reaches inside .${cls}`)
      else {
        const paint = r.decls.map((d) => d.split(':')[0].trim()).filter((p) => !LAYOUT.test(p))
        if (paint.length) out.push(`styles .${cls} (${paint.join(', ')})`)
      }
    }
    const own = classesIn(ownCompound(part))
    if (new Set(own).size < own.length) out.push('doubled class')
  })
  if (parts.length > 1 && parts[0].includes(':root') && r.file !== 'tokens.css') out.push(':root bump')
  if (r.decls.some((d) => d.includes('!important')) && !r.reducedMotion) out.push('!important')
  if (/(?<![\w.-])(\.app|body|html):has\(/.test(r.selector) && !APP_LAYOUT.has(r.file)) out.push('keys on app-level :has()')
  return out.map((v) => `${r.file}  ${r.selector}  ${v}`)
}

function ratchet(found: string[], baseline: string[]) {
  const now = new Set(found)
  return {
    added: [...now].filter((v) => !baseline.includes(v)).sort(),
    gone: baseline.filter((v) => !now.has(v)),
  }
}

describe('stylesheets keep to component boundaries', () => {
  it('a page only places a shared component, and no sheet bumps specificity', () => {
    const found = [...new Set(ALL.flatMap(violations))]
    const { added, gone } = ratchet(found, BASELINE)
    expect(added, 'new violations').toEqual([])
    expect(gone, 'fixed: delete these from BASELINE').toEqual([])
  })

  it('every class a sheet styles is used in the code', () => {
    const code = Object.values(CODE).join('\n')
    const used = (cls: string) => DYNAMIC.test(cls) || new RegExp(`(?<![\\w-])${cls}(?![\\w-])`).test(code)
    const dead = [...new Set(ALL.flatMap((r) => classesIn(r.selector).filter((cls) => !used(cls)).map((cls) => `${r.file}  .${cls}`)))]
    const { added, gone } = ratchet(dead, DEAD_BASELINE)
    expect(added, 'unused classes').toEqual([])
    expect(gone, 'now used or removed: delete these from DEAD_BASELINE').toEqual([])
  })

  it('each sheet is imported by one module, and an owned sheet by its component', () => {
    const importers = new Map<string, string[]>()
    for (const [path, src] of Object.entries(CODE)) {
      for (const m of src.matchAll(/import\s+'\.\/([\w.]+\.css)'/g)) importers.set(m[1], [...(importers.get(m[1]) ?? []), path.replace(/^.*\//, '')])
    }
    const shared = [...importers].filter(([, by]) => by.length > 1).map(([sheet, by]) => `${sheet}  ${by.sort().join(', ')}`)
    const { added, gone } = ratchet(shared, SHARED_IMPORT_BASELINE)
    expect(added, 'sheets imported by more than one module').toEqual([])
    expect(gone, 'fixed: delete these from SHARED_IMPORT_BASELINE').toEqual([])
    expect(Object.entries(IMPORTER).filter(([sheet, by]) => importers.get(sheet)?.join() !== by).map(([sheet]) => sheet)).toEqual([])
  })
})
