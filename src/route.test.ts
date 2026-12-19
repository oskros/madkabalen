import { afterEach, describe, expect, it, vi } from 'vitest'
import { forgetSettingsFrom, isRecalled, leaveSettings, markRecalled, markSettingsFrom, parseHash, settingsReturn, settleRecall, tabHref } from './route'

describe('route', () => {
  it('reads an open list from the hash', () => {
    expect(parseHash('#lister/abc-123')).toEqual({ tab: 'lister', list: 'abc-123' })
    expect(parseHash('#lister/indkob')).toEqual({ tab: 'lister', list: 'indkob' })
    expect(parseHash('#opskrifter/u-0123456789ab')).toEqual({ tab: 'opskrifter', recipe: 'u-0123456789ab' })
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

  it('reads a settings section from the hash', () => {
    expect(parseHash('#indstillinger/paamindelser')).toEqual({ tab: 'indstillinger', section: 'paamindelser' })
    expect(parseHash('#indstillinger/familie')).toEqual({ tab: 'indstillinger', section: 'familie' })
    expect(parseHash('#indstillinger/noget')).toEqual({ tab: 'indstillinger' })
    expect(parseHash('#indstillinger/admin')).toEqual({ tab: 'indstillinger', admin: true })
    expect(parseHash('#indstillinger/')).toEqual({ tab: 'indstillinger' })
  })

  it('opens a dinner from a reminder', () => {
    expect(parseHash('#madplan/2026-12-09')).toEqual({ tab: 'madplan', day: { date: '2026-12-09' } })
  })
})

describe('tab links', () => {
  it('lands on the page last viewed in Lister or Madplan', () => {
    expect(tabHref('lister', 'madplan', '#lister/abc')).toBe('#lister/abc')
    expect(tabHref('lister', 'madplan', '#lister')).toBe('#lister')
    expect(tabHref('madplan', 'lister', '#madplan/planer')).toBe('#madplan/planer')
    expect(tabHref('madplan', 'lister', '#madplan/abc')).toBe('#madplan/abc')
  })
  it('goes to the overview of the tab already open', () => {
    expect(tabHref('madplan', 'madplan', '#madplan/abc')).toBe('#madplan/planer')
    expect(tabHref('madplan', 'madplan', '#madplan/planer')).toBe('#madplan/planer')
    expect(tabHref('lister', 'lister', '#lister/abc')).toBe('#lister/alle')
    expect(tabHref('lister', 'lister', '#lister')).toBe('#lister/alle')
    expect(tabHref('indstillinger', 'indstillinger', null)).toBe('#indstillinger')
    expect(tabHref('opskrifter', 'opskrifter', null)).toBe('#opskrifter')
  })
  it('opens the overview a tapped tab links to', () => {
    expect(parseHash(tabHref('madplan', 'madplan', '#madplan/abc'))).toEqual({ tab: 'madplan', plan: 'planer' })
    expect(parseHash(tabHref('lister', 'lister', '#lister/abc'))).toEqual({ tab: 'lister', list: 'alle' })
    expect(parseHash(tabHref('indstillinger', 'indstillinger', null))).toEqual({ tab: 'indstillinger' })
  })
  it('falls back to the tab start without a usable last page', () => {
    expect(tabHref('lister', 'madplan', null)).toBe('#lister')
    expect(tabHref('lister', 'madplan', '#madplan/abc')).toBe('#lister')
    expect(tabHref('madplan', 'lister', '#madplan/2026-12-09')).toBe('#madplan')
    expect(tabHref('madplan', 'lister', '#madplan/dag/2026-12-09/bedoem')).toBe('#madplan')
    expect(tabHref('opskrifter', 'madplan', '#opskrifter')).toBe('#opskrifter')
  })
})

describe('hostile hashes', () => {
  it('ignores ids outside the id alphabet', () => {
    expect(parseHash('#lister/%E0%A4%A')).toEqual({ tab: 'madplan' })
    expect(parseHash('#madplan/<img>')).toEqual({ tab: 'madplan' })
  })
  it('only returns a stored page that is a hash', () => {
    expect(tabHref('lister', 'madplan', 'javascript:alert(1)')).toBe('#lister')
  })

  it('knows a page reached by its tab from memory, so a gone one can fall back to the start', () => {
    markRecalled('#lister/gone', '#lister/gone')
    settleRecall('#lister/gone')
    expect(isRecalled('#lister/gone')).toBe(true)
    settleRecall('#opskrifter')
    expect(isRecalled('#lister/gone')).toBe(false)
  })

  it('treats a page opened from a link or a tab without memory as asked for', () => {
    markRecalled('#lister', null)
    expect(isRecalled('#lister')).toBe(false)
    markRecalled('#lister/alle', '#lister/gone')
    expect(isRecalled('#lister/gone')).toBe(false)
    expect(isRecalled('#madplan/gone')).toBe(false)
  })
})

describe('leaving Indstillinger', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    forgetSettingsFrom()
  })

  const stub = () => {
    const back = vi.fn()
    const replace = vi.fn()
    vi.stubGlobal('history', { back })
    vi.stubGlobal('location', { replace })
    return { back, replace }
  }

  it('goes back to the tab it was opened from', () => {
    const { back, replace } = stub()
    markSettingsFrom('lister')
    expect(settingsReturn()).toBe('lister')
    leaveSettings()
    expect(back).toHaveBeenCalledOnce()
    expect(replace).not.toHaveBeenCalled()
    expect(settingsReturn()).toBe('madplan')
  })

  it('opened from a deep link, goes to Madplan', () => {
    const { back, replace } = stub()
    expect(settingsReturn()).toBe('madplan')
    leaveSettings()
    expect(back).not.toHaveBeenCalled()
    expect(replace).toHaveBeenCalledWith('#madplan')
  })

  it('keeps the first tab when opened again from Indstillinger itself', () => {
    markSettingsFrom('opskrifter')
    markSettingsFrom('indstillinger')
    expect(settingsReturn()).toBe('opskrifter')
  })
})
