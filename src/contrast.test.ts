import { describe, expect, it } from 'vitest'
import tokensCss from './tokens.css?raw'
import styles from './styles.css?raw'
import madplan from './madplan.css?raw'

type Theme = Record<string, string>

function tokens(block: string): Theme {
  const out: Theme = {}
  for (const m of block.matchAll(/--([\w-]+):\s*(#[0-9a-f]{3,6})\b/gi)) out[m[1]] = m[2]
  return out
}

const DARK_AT = tokensCss.indexOf(":root:where([data-theme='dark']) {")
const LIGHT = tokens(tokensCss.slice(0, DARK_AT))
const DARK = { ...LIGHT, ...tokens(tokensCss.slice(DARK_AT, tokensCss.indexOf('\n}', DARK_AT))) }

const rgb = (hex: string) => {
  const h = hex.length === 4 ? [...hex.slice(1)].map((c) => c + c).join('') : hex.slice(1)
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16))
}
const mix = (a: string, b: string, p: number) =>
  '#' + rgb(a).map((v, i) => Math.round(v * p + rgb(b)[i] * (1 - p)).toString(16).padStart(2, '0')).join('')
const lum = (hex: string) => {
  const [r, g, b] = rgb(hex).map((v) => {
    const c = v / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const ratio = (a: string, b: string) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

const TEXT = 4.5
const UI = 3

describe.each([['light', LIGHT], ['dark', DARK]] as const)('%s theme', (name, t) => {
  const pastBg = t.e0
  const pastInk = name === 'light' ? t.muted : mix(t.ink, t.e0, 0.7)

  it.each([
    ['toast Fortryd on toast', t['toast-action'] ?? t['bar-active'], t.ink, TEXT],
    ['Sous chip text on chip', t.saffron, t['saffron-soft'], TEXT],
    ['past-day text on past card', pastInk, pastBg, TEXT],
    ['focus ring on page', t.beet, t.paper, UI],
    ['focus ring on card', t.beet, t.raised, UI],
    ['back button ring on page', t.ink, t.paper, UI],
    ['tab bar focus ring on bar', t['bar-active'], t.bar, UI],
    ['Spørg Sous focus ring on page', t.saffron, t.paper, UI],
    ['badge count on badge', t['on-beet'], t.beet, TEXT],
    ['tab bar label on bar', t['bar-ink'], t.bar, TEXT],
    ['rail brand on bar', mix(t['bar-ink'], t.bar, 0.75), t.bar, TEXT],
    ['Spørg Sous label on its button', t['on-saffron'], t['fab-now'] ?? t.saffron, TEXT],
    ['Tilføj label on its button', t['on-beet'], t['fab-action'] ?? t.beet, TEXT],
  ])('%s', (_, fg, bg, min) => {
    expect(ratio(fg, bg)).toBeGreaterThanOrEqual(min)
  })
})

describe('day cards step off the page', () => {
  it.each([['light', LIGHT, 1.25], ['dark', DARK, 1.4]] as const)('%s card surface on page', (_, t, min) => {
    expect(ratio(t.raised, t.paper)).toBeGreaterThanOrEqual(min)
  })
  it('cards sit on --raised inside a visible --card-edge', () => {
    expect(styles).toMatch(/\.day \{[^}]*background: var\(--raised\); border: 1px solid var\(--card-edge\)/)
    expect(tokensCss.slice(DARK_AT)).not.toMatch(/--card-edge: transparent/)
  })
})

describe('rules the ratios above rely on', () => {
  it('toast actions and their focus ring use --toast-action', () => {
    expect(styles).toMatch(/\.toast button \{[^}]*color: var\(--toast-action\)/)
    expect(styles).toMatch(/\.toast button:focus-visible \{ outline-color: var\(--toast-action\); \}/)
  })
  it('the tab bar focus ring uses --bar-active', () => {
    expect(styles).toContain('.bar :focus-visible { outline-color: var(--bar-active); }')
  })
  it('the rail brand ink is the 75% bar-ink mix', () => {
    expect(styles).toContain('--brand-ink: color-mix(in srgb, var(--bar-ink) 75%, var(--bar));')
    expect(styles).toMatch(/\.bar-brand \{[^}]*color: var\(--brand-ink\)/)
  })
  it('focus rings are never see-through mixes', () => {
    expect(styles).not.toMatch(/outline: \d+px solid color-mix\([^)]*transparent\)/)
  })
  it('past days keep their text opaque', () => {
    expect(madplan).not.toMatch(/\.past-(days|day|list)[^{]*\{[^}]*opacity/)
  })
  it('past days sit on the e0 surface with e0 ink', () => {
    expect(madplan).toMatch(/\.past-days \{[^}]*background: var\(--e0\)/)
    expect(madplan).toMatch(/\.past-days-head \{[^}]*color: var\(--e0-ink\)/)
    expect(madplan).toMatch(/\.past-day-when \{[^}]*color: var\(--e0-ink\)/)
    expect(tokensCss).toMatch(/--e0-ink: color-mix\(in srgb, var\(--ink\) 70%, var\(--e0\)\)/)
  })
})

describe('grocery tones', () => {
  const tones = (dark: boolean) =>
    [...tokensCss.matchAll(/^(:where\(\[data-theme='dark'\]\) )?\.tone-(\w+)\s*\{ --tone: (#\w+); --tone-soft: (#\w+); --tone-ink: (#\w+); \}/gm)]
      .filter((m) => !!m[1] === dark)
      .map((m) => [m[2], m[4], m[5]] as const)

  it.each([['light', false, LIGHT], ['dark', true, DARK]] as const)('%s section labels read on their tint and on cards', (_, dark, t) => {
    const found = tones(dark)
    expect(found.map(([n]) => n)).toEqual(expect.arrayContaining(['house', 'drinks', 'bread', 'frost']))
    for (const [, soft, ink] of found) {
      expect(ratio(ink, soft)).toBeGreaterThanOrEqual(TEXT)
      expect(ratio(ink, t.raised)).toBeGreaterThanOrEqual(TEXT)
      expect(ratio(ink, t.paper)).toBeGreaterThanOrEqual(TEXT)
    }
  })
})
