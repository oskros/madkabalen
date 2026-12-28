import { describe, expect, it } from 'vitest'
import tokensCss from './tokens.css?raw'
import styles from './styles.css?raw'
import madplan from './madplan.css?raw'
import explore from './explore.css?raw'

type Theme = Record<string, string>

function tokens(block: string): Theme {
  const out: Theme = {}
  for (const m of block.matchAll(/--([\w-]+):\s*(#[0-9a-f]{3,6})\b/gi)) out[m[1]] = m[2]
  return out
}

function block(selector: string): string {
  const at = tokensCss.indexOf(`${selector} {`)
  if (at < 0) throw new Error(`no ${selector} block in tokens.css`)
  return tokensCss.slice(at, tokensCss.indexOf('\n}', at))
}

const DARK = ":root:where([data-theme='dark'])"

const BASE = tokens(block(':root'))
const BASE_DARK = tokens(block(DARK))
const THEMES: [string, 'light' | 'dark', Theme][] = [
  ['filt', 'light', BASE],
  ['filt', 'dark', { ...BASE, ...BASE_DARK }],
]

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

describe('Filt is the only colour setup', () => {
  it('has no alternative palettes', () => {
    expect(tokensCss).not.toMatch(/data-palette/)
  })
  it('dark overrides only colours light defines', () => {
    expect(Object.keys(BASE)).toEqual(expect.arrayContaining(Object.keys(BASE_DARK)))
  })
})

type Pair = readonly [string, string, string, number]

describe.each(THEMES)('%s %s', (_palette, theme, t) => {
  const e0Ink = theme === 'light' ? t.muted : mix(t.ink, t.e0, 0.7)
  const on = (label: string, fg: string, bgs: string[], min: number): Pair[] =>
    bgs.map((bg) => [`${label} on ${bg}`, t[fg], t[bg], min] as const)

  it.each([
    ...on('ink', 'ink', ['paper', 'raised', 'e0', 'e3', 'e4'], TEXT),
    ...on('Sous text', 'sous-text', ['chat-bg', 'chat-tint', 'sous-card', 'sous-field', 'sous-chip'], TEXT),
    ...on('Sous meta', 'sous-meta', ['chat-bg', 'chat-tint', 'sous-card'], TEXT),
    ...on('Sous placeholder', 'sous-placeholder', ['sous-field', 'chat-tint'], TEXT),
    ...on('muted', 'muted', ['paper', 'raised', 'e0', 'e3', 'e4'], TEXT),
    ...on('list note', 'muted-quiet', ['raised', 'e3', 'e4'], TEXT),
    ...on('placeholder', 'placeholder', ['field', 'raised', 'e3', 'chat-tint'], TEXT),
    ...on('link', 'link', ['paper', 'raised', 'e3'], TEXT),
    ...on('Fjern and Slet', 'danger', ['paper', 'raised', 'e3', 'e4'], TEXT),
    ...on('Gemt', 'on-tonal', ['tonal'], TEXT),
    ...on('strip text', 'ink', ['strip-bg'], TEXT),
    ...on('list section head', 'ink', ['list-head'], TEXT),
    ...on('list section count', 'muted', ['list-head'], TEXT),
    ...on('strip meta', 'muted', ['strip-bg'], TEXT),
    ...on('disabled date', 'disabled-date-ink', ['e3'], TEXT),
    ...on('I aften', 'now', ['now-soft', 'raised'], TEXT),
    ...on('unmet wish warning', 'danger', ['tonal', 'raised'], UI),
    ...on('focus ring', 'focus', ['paper', 'raised', 'e3', 'e4'], UI),
    ...on('checkbox ring', 'check-edge', ['raised', 'e3', 'e4'], UI),
    ['segment label on its track', t['seg-ink'], t.track, TEXT],
    ['selected segment label', t['on-selected'], t.selected, TEXT],
    ['primary label', t['on-beet'], t.beet, TEXT],
    ['primary label on hover', t['on-beet'], t['beet-hover'], TEXT],
    ['primary label pressed', t['on-beet'], t['beet-press'], TEXT],
    ['danger button label', t['on-danger'], t.danger, TEXT],
    ['Slet button label', t['on-danger-fill'], t['danger-fill'], TEXT],
    ['label on a time fill', t['on-now'], t.now, TEXT],
    ['selected chip label', t['on-selected'], t.selected, TEXT],
    ['label on kale', t['on-kale'], t.kale, TEXT],
    ['tab bar label on bar', t['bar-ink'], t.bar, TEXT],
    ['current tab label on bar', t['bar-active'], t.bar, TEXT],
    ['rail brand on bar', mix(t['bar-ink'], t.bar, 0.75), t.bar, TEXT],
    ['toast text', t['toast-ink'], t['toast-bg'], TEXT],
    ['toast Fortryd', t['toast-action'], t['toast-bg'], TEXT],
    ['excluded chip label', t['exclude-ink'], t['exclude-bg'], TEXT],
    ['Sous header', t['chat-head-ink'], t['chat-head-bg'], TEXT],
    ['your message bubble', t['on-bubble'], t.bubble, TEXT],
    ['info pop text', t['info-pop-ink'], t['info-pop-bg'], TEXT],
    ['past-day text on past card', e0Ink, t.e0, TEXT],
    ['disabled label', t['disabled-ink'], t['disabled-bg'], UI],
    ['tab bar focus ring on bar', t['bar-active'], t.bar, UI],
    ['Sous spark on header', t['chat-spark'], t['chat-head-bg'], UI],
    ['Sous button label', t['on-sous'], t.sous, TEXT],
    ['tonight card edge on the page', t['tonight-edge'], t.paper, UI],
    ['tonight row text', t.ink, t['now-soft'], TEXT],
    ['tonight row meta', t.muted, t['now-soft'], TEXT],
    ['login band text', t['hero-ink'], t.bar, TEXT],
    ['login band meta', t['hero-muted'], t.bar, TEXT],
    ['Sous button label on hover', t['on-sous'], t['sous-hover'], TEXT],
    ['Sous button on the page', t.sous, t.paper, UI],
    ['Sous name on the Sous panel', t['sous-ink'], t['chat-bg'], TEXT],
    ['Sous starter label', t['sous-chip-ink'], t['sous-chip'], TEXT],
    ['Sous mark on a dinner card', t['sous-ink'], t['sous-soft'], TEXT],
    ['Sous mark glyph', t['on-sous'], t.sous, UI],
    ['Sous action label on its tint', t['sous-ink'], t['sous-soft'], TEXT],
    ...on('disabled label', 'disabled-ink', ['raised', 'e3', 'e4'], UI),
    ...on('field edge', 'field-edge', theme === 'light' ? ['raised'] : ['raised', 'e3', 'e4', 'field'], UI),
    ['switch knob on its track', t['check-edge'], t['switch-track'], UI],
    ['selected edge on a sheet', t['selected-edge'], t.e3, UI],
    ['Sous send while disabled', t['sous-disabled-ink'], t['sous-disabled-bg'], UI],
    ['source meter step on a card', t['meter-on'], t.raised, UI],
    ['source meter step beside an empty step', t['meter-on'], t['meter-off'], UI],
    ['ink on a sheet card', t.ink, t['sheet-card'], TEXT],
    ['muted on a sheet card', t.muted, t['sheet-card'], TEXT],
    ['logo tile', t['icon-ink'], t['icon-tile'], UI],
    ...on('suggested group heading on its card', 'link', ['raised'], TEXT),
    ...on('Saml edge on the group card', 'field-edge', ['raised'], UI),
    ...on('keep-apart ✕ on the group card', 'ink', ['raised'], UI),
    ...on('suggested group card edge', 'suggest-edge', ['raised'], UI),
  ] as Pair[])('%s', (_, fg, bg, min) => {
    expect(ratio(fg, bg)).toBeGreaterThanOrEqual(min)
  })

  it('cards step off the page', () => {
    expect(ratio(t.raised, t.paper)).toBeGreaterThanOrEqual(theme === 'dark' ? 1.4 : 1.05)
    if (theme === 'light') expect(ratio(t.line, t.raised)).toBeGreaterThanOrEqual(1.3)
    if (theme === 'light') expect(ratio(t['card-edge'], t.paper)).toBeGreaterThanOrEqual(1.3)
  })

  it('the beet primary outranks a selected control on a sheet and on a card', () => {
    expect(ratio(t.beet, t.e3)).toBeGreaterThan(ratio(t.selected, t.e3))
    expect(ratio(t.beet, t.raised)).toBeGreaterThan(ratio(t.selected, t.raised))
  })

  it('the frame keeps its own green: selected steps off the bar', () => {
    if (theme === 'light') expect(t.selected).not.toBe(t.bar)
  })

  it('tonal fills keep their shape on the page and on a card', () => {
    expect(ratio(t.tonal, t.paper)).toBeGreaterThanOrEqual(1.15)
    expect(ratio(t.tonal, t.raised)).toBeGreaterThanOrEqual(1.15)
  })

  it('list section heads step off the page behind the list header', () => {
    expect(ratio(t['list-head'], t.paper)).toBeGreaterThanOrEqual(1.1)
  })

  it('the action strip lifts off the page', () => {
    expect(ratio(t['strip-bg'], t.paper)).toBeGreaterThanOrEqual(1.1)
    expect(ratio(t['strip-edge'], t.paper)).toBeGreaterThanOrEqual(1.25)
  })

  it('your bubble stays apart from the Sous header', () => {
    expect(ratio(t.bubble, t['chat-head-bg'])).toBeGreaterThanOrEqual(1.2)
  })

  it('destructive red stays apart from beet by more than hue', () => {
    if (theme === 'light') expect(ratio(t.danger, t.beet)).toBeGreaterThanOrEqual(1.3)
  })
})

describe('day cards step off the page', () => {
  it('cards sit on --raised inside a visible --card-edge', () => {
    expect(styles).toMatch(/\.day \{[^}]*background: var\(--raised\); border: 1px solid var\(--card-edge\)/)
    expect(tokensCss.slice(tokensCss.indexOf(`${DARK} {`))).not.toMatch(/--card-edge: transparent/)
  })
})

describe('rules the ratios above rely on', () => {
  it('toasts use the toast tokens', () => {
    expect(styles).toMatch(/\.toast \{[^}]*background: var\(--toast-bg\); color: var\(--toast-ink\)/)
    expect(styles).toMatch(/\.toast button \{[^}]*color: var\(--toast-action\)/)
    expect(styles).toMatch(/\.toast button:focus-visible \{ outline-color: var\(--toast-action\); \}/)
  })
  it('a chosen filter pill writes its value in the selected label colour', () => {
    expect(explore).toMatch(/\.pill\.on \{[^}]*background: var\(--selected\); color: var\(--on-selected\)/)
    expect(explore).toContain('.pill.on b, .pill.on input, .pill.on input::placeholder { color: inherit; }')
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

describe('grocery tones and dish categories', () => {
  const tones = (dark: boolean) =>
    [...tokensCss.matchAll(/^(:where\(\[data-theme='dark'\]\) )?\.tone-(\w+)\s*\{ --tone: (#\w+); --tone-soft: (#\w+); --tone-ink: (#\w+); \}/gm)]
      .filter((m) => !!m[1] === dark)
      .map((m) => [m[2], m[4], m[5]] as const)
  const cats = (dark: boolean) =>
    [...tokensCss.matchAll(/^(:where\(\[data-theme='dark'\]\) )?(?::is\()?\.cat-([\w, .-]+?)\)?\s*\{ --cat: (#\w+); --cat-ink: (#\w+); \}/gm)]
      .filter((m) => !!m[1] === dark)
      .map((m) => [m[2], m[3], m[4]] as const)

  it.each(THEMES)('%s %s section labels read on their tint and on cards', (_, theme, t) => {
    const found = tones(theme === 'dark')
    expect(found.map(([n]) => n)).toEqual(expect.arrayContaining(['house', 'drinks', 'bread', 'frost']))
    for (const [, soft, ink] of found) {
      for (const bg of [soft, t.raised, t.paper, t.e4]) expect(ratio(ink, bg)).toBeGreaterThanOrEqual(TEXT)
    }
  })
  it.each(THEMES)('%s %s category labels and icons read on their tile', (_, theme, t) => {
    const found = cats(theme === 'dark')
    expect(found).toHaveLength(6)
    expect(found.map(([n]) => n)).toEqual(expect.arrayContaining(['cheese', 'dessert']))
    for (const [, cat, ink] of found) {
      const soft = mix(cat, t.raised, theme === 'dark' ? 0.13 : 0.11)
      for (const bg of [soft, t.raised, t.paper, t.e4]) expect(ratio(ink, bg)).toBeGreaterThanOrEqual(TEXT)
      expect(ratio(cat, soft)).toBeGreaterThanOrEqual(UI)
    }
  })
})
