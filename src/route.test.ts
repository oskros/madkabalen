import { describe, expect, it } from 'vitest'
import { parseHash, storedView, storedWeek } from './route'

describe('route', () => {
  it('sends old Indkøb links to the list view in Uge', () => {
    expect(parseHash('#indkob')).toEqual({ tab: 'uge', view: 'liste', replace: '#uge' })
  })

  it('reads known tabs and falls back to Uge', () => {
    expect(parseHash('#indstillinger')).toEqual({ tab: 'indstillinger' })
    expect(parseHash('')).toEqual({ tab: 'uge' })
    expect(parseHash('#noget')).toEqual({ tab: 'uge' })
  })

  it('sends old Familie links to Indstillinger', () => {
    expect(parseHash('#familie')).toEqual({ tab: 'indstillinger', replace: '#indstillinger' })
  })

  it('defaults the week view to the plan', () => {
    expect(storedView(null)).toBe('plan')
    expect(storedView('liste')).toBe('liste')
    expect(storedView('x')).toBe('plan')
  })

  it('keeps the week from before a reload and starts on this week otherwise', () => {
    expect(storedWeek('2026-W49', '2026-W50')).toBe('2026-W49')
    expect(storedWeek(null, '2026-W50')).toBe('2026-W50')
    expect(storedWeek('rubbish', '2026-W50')).toBe('2026-W50')
  })
})
