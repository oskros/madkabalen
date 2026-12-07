import real from '../CHANGELOG.md?raw'
import { describe, expect, it } from 'vitest'
import { boldParts, compareVersions, newsNotice, parseChangelog, unseen } from './changelog'

const md = `# Ændringer

Intro.

## Næste version

### Nyt
- Not announced yet

## 0.7.0 - 2026-12-07

Kort om versionen.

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
      version: '0.7.0', date: '2026-12-07', summary: 'Kort om versionen.',
      sections: [{ title: 'Nyt', items: ['**Nyheder** i appen', 'Mere'] }, { title: 'Rettet', items: ['En fejl'] }],
    })
  })
  it('compares versions by number, not text', () => {
    expect(compareVersions('0.10.0', '0.9.1')).toBeGreaterThan(0)
    expect(compareVersions('1.0.0', '1.0.0')).toBe(0)
  })
  it('shows only releases newer than the one last seen', () => {
    const r = parseChangelog(md)
    expect(unseen(r, '0.6.0').map((x) => x.version)).toEqual(['0.7.0'])
    expect(unseen(r, '0.7.0')).toEqual([])
    expect(unseen(r, null)).toHaveLength(2)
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
  it('every release in the real changelog has a date and a summary', () => {
    const r = parseChangelog(real)
    expect(r.length).toBeGreaterThan(0)
    for (const x of r) expect(x.summary, x.version).not.toBe('')
    expect(r[0].version).toBe(__APP_VERSION__)
  })
})
