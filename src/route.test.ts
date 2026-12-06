import { describe, expect, it } from 'vitest'
import { parseHash, storedWeek } from './route'

describe('route', () => {
  it('sends old Indkøb links to Lister', () => {
    expect(parseHash('#indkob')).toEqual({ tab: 'lister', replace: '#lister' })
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
    expect(storedWeek('2026-W49', '2026-W50')).toBe('2026-W49')
    expect(storedWeek(null, '2026-W50')).toBe('2026-W50')
    expect(storedWeek('rubbish', '2026-W50')).toBe('2026-W50')
  })
})
