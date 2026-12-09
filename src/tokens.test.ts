import { describe, expect, it } from 'vitest'

const SHEETS = import.meta.glob<string>('./*.css', { query: '?raw', import: 'default', eager: true })
const TOKENS = SHEETS['./tokens.css']
const OTHERS = Object.entries(SHEETS).filter(([path]) => path !== './tokens.css')

const ALERT_RED = /#e0322b|--alert\b/i

type Decl = { file: string; prop: string; value: string }

function declarations(file: string, css: string): Decl[] {
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, '')
  return [...plain.matchAll(/([\w-]+)\s*:\s*([^;{}]+)/g)].map((m) => ({ file, prop: m[1], value: m[2].trim() }))
}

const ALL = OTHERS.flatMap(([file, css]) => declarations(file, css))
const show = (ds: Decl[]) => ds.map((d) => `${d.file}  ${d.prop}: ${d.value}`)

function stripFunctions(value: string): string {
  let out = value
  while (/[\w-]+\([^()]*\)/.test(out)) out = out.replace(/[\w-]+\([^()]*\)/g, '')
  return out
}

const defined = new Set([...TOKENS.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]))

function selectorList(prelude: string): string[] {
  const out = ['']
  let depth = 0
  for (const c of prelude) {
    if (c === '(') depth++
    if (c === ')') depth--
    if (c === ',' && depth === 0) out.push('')
    else out[out.length - 1] += c
  }
  return out.map((s) => s.trim())
}

const DARK_SCOPED = /^(:root:where\(\[data-theme='dark'\]\)|:where\(\[data-theme='dark'\]\) \S)/

describe('dark mode', () => {
  const themed = Object.entries(SHEETS).flatMap(([file, css]) =>
    [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{};]+)\{/g)]
      .map((m) => m[1].trim())
      .filter((prelude) => prelude.includes('data-theme'))
      .flatMap((prelude) => selectorList(prelude).map((selector) => ({ file, selector }))))

  it('no sheet follows the OS directly, so Lys and Mørk override it', () => {
    expect(Object.entries(SHEETS).filter(([, css]) => css.includes('prefers-color-scheme')).map(([path]) => path)).toEqual([])
  })

  it('every dark rule is reachable through the root data-theme=dark, at its old specificity', () => {
    expect(themed.length).toBeGreaterThan(30)
    expect(themed.filter((t) => !DARK_SCOPED.test(t.selector)).map((t) => `${t.file}  ${t.selector}`)).toEqual([])
  })

  it('native controls follow the theme', () => {
    expect(TOKENS).toMatch(/:root \{[^}]*color-scheme: light;/)
    expect(TOKENS).toMatch(/:root:where\(\[data-theme='dark'\]\) \{\s*color-scheme: dark;/)
  })
})

describe('design tokens', () => {
  it('font sizes come from the type scale', () => {
    const bad = ALL.filter((d) => d.prop === 'font-size' && !/^(var\(--fs-[\w-]+\)|inherit)$/.test(d.value))
    const shorthand = ALL.filter((d) => d.prop === 'font' && d.value !== 'inherit')
    expect(show([...bad, ...shorthand])).toEqual([])
  })

  it('radii come from the shape scale', () => {
    const bad = ALL.filter((d) => /^border(-[a-z]+)*-radius$/.test(d.prop))
      .filter((d) => !d.value.split(/\s+/).every((t) => /^(var\(--radius-[\w-]+\)|0|50%|inherit)$/.test(t)))
    expect(show(bad)).toEqual([])
  })

  it('shadows come from the elevation tokens', () => {
    const bad = ALL.filter((d) => d.prop === 'box-shadow' && /\d/.test(stripFunctions(d.value)))
    const local = ALL.filter((d) => /^--[\w-]*(shadow|rim|drop|lift|bevel)/.test(d.prop))
    expect(show([...bad, ...local])).toEqual([])
  })

  it('alert red is gone', () => {
    expect(Object.entries(SHEETS).filter(([, css]) => ALERT_RED.test(css)).map(([path]) => path)).toEqual([])
  })

  it('every scale token used is defined', () => {
    const used = OTHERS.flatMap(([, css]) => [...css.matchAll(/var\((--(?:fs|fw|radius|shadow|ring|t)-?[\w-]*)/g)].map((m) => m[1]))
    expect([...new Set(used)].filter((t) => !defined.has(t))).toEqual([])
  })
})
