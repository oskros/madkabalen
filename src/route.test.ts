import { describe, expect, it } from 'vitest'
import { parseHash, tabHref } from './route'

describe('route', () => {
  it('sends old Indkøb links to the meal plan list', () => {
    expect(parseHash('#indkob')).toEqual({ tab: 'lister', list: 'indkob', replace: '#lister/indkob' })
  })

  it('reads an open list from the hash', () => {
    expect(parseHash('#lister/abc-123')).toEqual({ tab: 'lister', list: 'abc-123' })
    expect(parseHash('#lister/indkob')).toEqual({ tab: 'lister', list: 'indkob' })
    expect(parseHash('#lister/')).toEqual({ tab: 'lister' })
  })

  it('reads an open plan or the plan overview from the hash', () => {
    expect(parseHash('#madplan/abc-123')).toEqual({ tab: 'madplan', plan: 'abc-123' })
    expect(parseHash('#madplan/planer')).toEqual({ tab: 'madplan', plan: 'planer' })
    expect(parseHash('#madplan/')).toEqual({ tab: 'madplan' })
  })

  it('reads known tabs and falls back to Madplan', () => {
    expect(parseHash('#indstillinger')).toEqual({ tab: 'indstillinger' })
    expect(parseHash('#lister')).toEqual({ tab: 'lister' })
    expect(parseHash('#madplan')).toEqual({ tab: 'madplan' })
    expect(parseHash('')).toEqual({ tab: 'madplan' })
    expect(parseHash('#noget')).toEqual({ tab: 'madplan' })
  })

  it('opens a dinner from a reminder', () => {
    expect(parseHash('#madplan/2026-12-09')).toEqual({ tab: 'madplan', date: '2026-12-09', replace: '#madplan' })
  })

  it('sends old Uge and Familie links on', () => {
    expect(parseHash('#uge')).toEqual({ tab: 'madplan', replace: '#madplan' })
    expect(parseHash('#familie')).toEqual({ tab: 'indstillinger', replace: '#indstillinger' })
  })
})

describe('tab links', () => {
  it('lands on the page last viewed in Lister or Madplan', () => {
    expect(tabHref('lister', 'madplan', '#lister/abc')).toBe('#lister/abc')
    expect(tabHref('lister', 'madplan', '#lister')).toBe('#lister')
    expect(tabHref('madplan', 'lister', '#madplan/planer')).toBe('#madplan/planer')
    expect(tabHref('madplan', 'lister', '#madplan/abc')).toBe('#madplan/abc')
  })
  it('goes to the start of the tab already open', () => {
    expect(tabHref('lister', 'lister', '#lister/abc')).toBe('#lister')
  })
  it('falls back to the tab start without a usable last page', () => {
    expect(tabHref('lister', 'madplan', null)).toBe('#lister')
    expect(tabHref('lister', 'madplan', '#madplan/abc')).toBe('#lister')
    expect(tabHref('madplan', 'lister', '#madplan/2026-12-09')).toBe('#madplan')
    expect(tabHref('opskrifter', 'madplan', '#opskrifter')).toBe('#opskrifter')
  })
})
