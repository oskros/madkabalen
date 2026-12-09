import { describe, expect, it } from 'vitest'
import indexHtml from '../index.html?raw'
import { forgetLists } from './listSync'
import { applyTheme, effectiveTheme, readTheme, THEME_COLORS, THEME_KEY, writeTheme, type ThemeChoice } from './theme'

function memoryStorage(init: Record<string, string> = {}) {
  const data = new Map(Object.entries(init))
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  }
}

const blocked = {
  getItem: () => { throw new Error('blocked') },
  setItem: () => { throw new Error('blocked') },
  removeItem: () => { throw new Error('blocked') },
}

function fakeDoc() {
  const metas = [
    { media: '(prefers-color-scheme: light)', content: THEME_COLORS.light },
    { media: '(prefers-color-scheme: dark)', content: THEME_COLORS.dark },
  ].map((m) => ({
    attrs: { ...m } as Record<string, string>,
    getAttribute(name: string) { return this.attrs[name] ?? null },
    setAttribute(name: string, v: string) { this.attrs[name] = v },
  }))
  const doc = {
    documentElement: { dataset: {} as Record<string, string> },
    querySelectorAll: () => metas,
  }
  return { doc, metas: () => metas.map((m) => m.attrs.content) }
}

const CHOICES: ThemeChoice[] = ['auto', 'light', 'dark']

describe('stored theme choice', () => {
  it('defaults to auto', () => {
    expect(readTheme(memoryStorage())).toBe('auto')
  })
  it('reads light and dark, and ignores anything else', () => {
    expect(readTheme(memoryStorage({ [THEME_KEY]: 'light' }))).toBe('light')
    expect(readTheme(memoryStorage({ [THEME_KEY]: 'dark' }))).toBe('dark')
    expect(readTheme(memoryStorage({ [THEME_KEY]: 'sepia' }))).toBe('auto')
  })
  it('round-trips every choice, and auto leaves nothing behind', () => {
    for (const c of CHOICES) {
      const s = memoryStorage({ [THEME_KEY]: 'dark' })
      writeTheme(s, c)
      expect(readTheme(s)).toBe(c)
      expect(s.data.has(THEME_KEY)).toBe(c !== 'auto')
    }
  })
  it('falls back to auto when storage is blocked', () => {
    expect(readTheme(blocked)).toBe('auto')
    expect(() => writeTheme(blocked, 'dark')).not.toThrow()
  })
  it('survives sign-out', () => {
    const s = memoryStorage({ [THEME_KEY]: 'dark', 'madplan-lists:h1': '[]' })
    forgetLists({ ...s, get length() { return s.data.size }, key: (i: number) => [...s.data.keys()][i] ?? null })
    expect([...s.data.keys()]).toEqual([THEME_KEY])
  })
})

describe('effective theme', () => {
  it.each([
    ['auto', false, 'light'],
    ['auto', true, 'dark'],
    ['light', false, 'light'],
    ['light', true, 'light'],
    ['dark', false, 'dark'],
    ['dark', true, 'dark'],
  ] as const)('%s on a dark OS = %s gives %s', (choice, os, want) => {
    expect(effectiveTheme(choice, os)).toBe(want)
  })

  it.each(CHOICES.flatMap((c) => [false, true].map((os) => [c, os] as const)))('%s, OS dark %s: root and theme-color follow', (choice, os) => {
    const { doc, metas } = fakeDoc()
    applyTheme(choice, doc as unknown as Document, os)
    expect(doc.documentElement.dataset.theme).toBe(effectiveTheme(choice, os))
    expect(metas()).toEqual(choice === 'auto' ? [THEME_COLORS.light, THEME_COLORS.dark] : [THEME_COLORS[choice], THEME_COLORS[choice]])
  })
})

describe('boot script in index.html', () => {
  const scripts = [...indexHtml.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1])

  it('is one inline script in head', () => {
    expect(scripts).toHaveLength(1)
    expect(indexHtml.indexOf('<script>')).toBeLessThan(indexHtml.indexOf('</head>'))
    expect(scripts[0]).toContain(`'${THEME_KEY}'`)
  })

  it.each(CHOICES.flatMap((c) => [false, true].map((os) => [c, os] as const)))('%s, OS dark %s: matches applyTheme', (choice, os) => {
    const booted = fakeDoc()
    const storage = memoryStorage()
    writeTheme(storage, choice)
    new Function('document', 'localStorage', 'matchMedia', scripts[0])(booted.doc, storage, (q: string) => ({ matches: q === '(prefers-color-scheme: dark)' && os }))
    const applied = fakeDoc()
    applyTheme(choice, applied.doc as unknown as Document, os)
    expect(booted.doc.documentElement.dataset.theme).toBe(applied.doc.documentElement.dataset.theme)
    expect(booted.metas()).toEqual(applied.metas())
  })
})
