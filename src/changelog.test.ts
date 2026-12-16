import real from '../CHANGELOG.md?raw'
import { describe, expect, it } from 'vitest'
import { boldParts, changeCount, compareVersions, newsNotice, parseChangelog } from './changelog'

const md = `# Ændringer

Intro.

## Næste version

### Nyt
- Not announced yet

## 0.7.0 - 2026-12-07

Kort om versionen.

### Højdepunkter
- Læs **nyheder** i appen

### Nyt
- **Nyheder** i appen
- Mere

### Rettet
- En fejl

## 0.6.0 - 2026-12-06

Første.
`

describe('changelog', () => {
  it('reads released versions and skips the next version', () => {
    const r = parseChangelog(md)
    expect(r.map((x) => x.version)).toEqual(['0.7.0', '0.6.0'])
    expect(r[0]).toEqual({
      version: '0.7.0', date: '2026-12-07', summary: 'Kort om versionen.', highlights: ['Læs **nyheder** i appen'],
      sections: [{ title: 'Nyt', items: ['**Nyheder** i appen', 'Mere'] }, { title: 'Rettet', items: ['En fejl'] }],
    })
  })
  it('keeps highlights out of the change groups and counts only the changes', () => {
    const [latest, first] = parseChangelog(md)
    expect(latest.sections.map((s) => s.title)).toEqual(['Nyt', 'Rettet'])
    expect(changeCount(latest)).toBe(3)
    expect(first).toMatchObject({ highlights: [], sections: [] })
    expect(changeCount(first)).toBe(0)
  })
  it('compares versions by number, not text', () => {
    expect(compareVersions('0.10.0', '0.9.1')).toBeGreaterThan(0)
    expect(compareVersions('1.0.0', '1.0.0')).toBe(0)
  })
  it('keeps the newest release under the bell, read once seen, until dismissed', () => {
    const r = parseChangelog(md)
    expect(newsNotice(r, '0.6.0', null)).toEqual({ release: r[0], unread: true })
    expect(newsNotice(r, '0.7.0', null)).toEqual({ release: r[0], unread: false })
    expect(newsNotice(r, '0.7.0', '0.7.0')).toBeNull()
    expect(newsNotice(r, '0.7.0', '0.6.0')).toEqual({ release: r[0], unread: false })
    expect(newsNotice([], null, null)).toBeNull()
  })
  it('splits bold text', () => {
    expect(boldParts('**Nyheder** i appen')).toEqual([{ text: 'Nyheder', bold: true }, { text: ' i appen', bold: false }])
  })
  it('every release in the real changelog has a summary, at most 3 highlights, and the newest has some', () => {
    const r = parseChangelog(real)
    expect(r.length).toBeGreaterThan(0)
    for (const x of r) {
      expect(x.summary, x.version).not.toBe('')
      expect(x.highlights.length, `${x.version} has at most 3 highlights`).toBeLessThanOrEqual(3)
    }
    expect(r[0].highlights.length, `${r[0].version} has highlights`).toBeGreaterThan(0)
    expect(r[0].version).toBe(__APP_VERSION__)
  })
})
