import { describe, expect, it } from 'vitest'
import { parseHash, storedWeek } from './route'

describe('route', () => {
  it('sends old Indkøb links to the meal plan list', () => {
    expect(parseHash('#indkob')).toEqual({ tab: 'lister', list: 'indkob', replace: '#lister/indkob' })
  })

  it('reads an open list from the hash', () => {
    expect(parseHash('#lister/abc-123')).toEqual({ tab: 'lister', list: 'abc-123' })
    expect(parseHash('#lister/indkob')).toEqual({ tab: 'lister', list: 'indkob' })
    expect(parseHash('#lister/')).toEqual({ tab: 'lister' })
  })

  it('reads known tabs and falls back to Uge', () => {
    expect(parseHash('#indstillinger')).toEqual({ tab: 'indstillinger' })
    expect(parseHash('#lister')).toEqual({ tab: 'lister' })
    expect(parseHash('')).toEqual({ tab: 'uge' })
    expect(parseHash('#noget')).toEqual({ tab: 'uge' })
  })

  it('sends old Familie links to Indstillinger', () => {
    expect(parseHash('#familie')).toEqual({ tab: 'indstillinger', replace: '#indstillinger' })
  })

  it('keeps the week from before a reload and starts on this week otherwise', () => {
    expect(storedWeek('2026-W49', null, '2026-W50')).toBe('2026-W49')
    expect(storedWeek(null, null, '2026-W50')).toBe('2026-W50')
    expect(storedWeek('rubbish', null, '2026-W50')).toBe('2026-W50')
  })

  it('reopens on the upcoming week last viewed, but never on a week that has passed', () => {
    expect(storedWeek(null, '2026-W50', '2026-W49')).toBe('2026-W50')
    expect(storedWeek(null, '2026-W50', '2026-W50')).toBe('2026-W50')
    expect(storedWeek(null, '2026-W48', '2026-W49')).toBe('2026-W49')
    expect(storedWeek(null, '2027-W01', '2026-W52')).toBe('2027-W01')
  })
})
