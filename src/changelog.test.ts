import real from '../CHANGELOG.md?raw'
import { describe, expect, it } from 'vitest'
import { changeCount, compareVersions, headlines, newsNotice, parseChangelog, plainText, richParts } from './changelog'

const MINOR = 'Mindre justeringer'

const md = `# Ændringer

Intro.

## Næste version

### Nyt
- Not announced yet

## 0.7.0 - 2026-12-07

### Højdepunkter
- **Nyheder i appen:** Klokken viser **nye** versioner.
- Uden overskrift

### Nyt
- **Nyheder** i appen
- Mere

### Rettet
- En fejl

## 0.6.0 - 2026-12-06

### Højdepunkter
- **Første version:** Madplan og indkøbsliste.
`

describe('changelog', () => {
  it('reads released versions and skips the next version', () => {
    const r = parseChangelog(md)
    expect(r.map((x) => x.version)).toEqual(['0.7.0', '0.6.0'])
    expect(r[0]).toEqual({
      version: '0.7.0', date: '2026-12-07', highlights: [{ title: 'Nyheder i appen', text: 'Klokken viser **nye** versioner.' }, { title: '', text: 'Uden overskrift' }],
      sections: [{ title: 'Nyt', items: ['**Nyheder** i appen', 'Mere'] }, { title: 'Rettet', items: ['En fejl'] }],
    })
  })
  it('keeps highlights out of the change groups and counts only the changes', () => {
    const [latest, first] = parseChangelog(md)
    expect(latest.sections.map((s) => s.title)).toEqual(['Nyt', 'Rettet'])
    expect(changeCount(latest)).toBe(3)
    expect(first).toMatchObject({ highlights: [{ title: 'Første version', text: 'Madplan og indkøbsliste.' }], sections: [] })
    expect(headlines(latest)).toBe('Nyheder i appen')
    expect(headlines({ ...latest, highlights: [{ title: 'A b', text: 'x' }, { title: 'C d', text: 'y' }] })).toBe('A b · C d')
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
    expect(richParts('**Nyheder** i appen')).toEqual([{ text: 'Nyheder', bold: true }, { text: ' i appen' }])
  })
  it('reads an on-screen label in brackets, and a path to it split on ›', () => {
    expect(richParts('Tilføj med [+ Tilbehør].')).toEqual([{ text: 'Tilføj med ' }, { text: '+ Tilbehør', ui: ['+ Tilbehør'] }, { text: '.' }])
    expect(richParts('Slå [Indstillinger › Appen › Vis kalorier] til')).toEqual([
      { text: 'Slå ' }, { text: 'Indstillinger › Appen › Vis kalorier', ui: ['Indstillinger', 'Appen', 'Vis kalorier'] }, { text: ' til' },
    ])
    expect(richParts('[Byt alle] og [Gem]').map((p) => p.ui)).toEqual([['Byt alle'], undefined, ['Gem']])
    expect(richParts('Tom [] og en [ uden slut')).toEqual([{ text: 'Tom [] og en [ uden slut' }])
  })
  it('shows labels without brackets or stars where the text is plain', () => {
    expect(plainText('Slå [Indstillinger › Appen › Vis kalorier] til med **ét** tryk.')).toBe('Slå Indstillinger › Appen › Vis kalorier til med ét tryk.')
    const [latest] = parseChangelog(md)
    expect(headlines({ ...latest, highlights: [{ title: '[Byt alle] igen', text: 'x' }, { title: 'C d', text: 'y' }] })).toBe('Byt alle igen · C d')
  })
  it('the real changelog closes every label it opens, and paths have a label on each side of ›', () => {
    for (const line of real.split('\n').filter((l) => l.startsWith('- '))) {
      const rest = line.replace(/\[[^\[\]]+\]/g, '')
      expect(rest, line).not.toMatch(/[[\]]/)
      for (const p of richParts(line).filter((x) => x.ui)) expect(p.ui!.every((label) => label.trim() === label && label.length > 0), line).toBe(true)
    }
  })
  it('every release in the real changelog has 1-3 highlights, each a short headline and a subtitle', () => {
    const r = parseChangelog(real)
    expect(r.length).toBeGreaterThan(0)
    for (const x of r) {
      expect(x.highlights.length, `${x.version} has 1-3 highlights`).toBeGreaterThanOrEqual(1)
      expect(x.highlights.length, `${x.version} has 1-3 highlights`).toBeLessThanOrEqual(3)
      for (const h of x.highlights) {
        expect(h.title.split(' ').length, `${x.version} "${h.text}" has a 2-4 word headline`).toBeGreaterThanOrEqual(2)
        expect(h.title.split(' ').length, `${x.version} "${h.title}" has a 2-4 word headline`).toBeLessThanOrEqual(4)
        expect(h.text, `${x.version} ${h.title} has a subtitle`).toMatch(/\S/)
      }
      expect(x.highlights.filter((h) => h.title === MINOR).length, `${x.version} has at most one ${MINOR}`).toBeLessThanOrEqual(1)
    }
    expect(r[0].version).toBe(__APP_VERSION__)
  })
})
