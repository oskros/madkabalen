import { describe, expect, it } from 'vitest'
import { nextFab } from './fabScroll'

const shown = { hidden: false, anchor: 100 }
const hidden = { hidden: true, anchor: 300 }

describe('nextFab', () => {
  it('hides when scrolling down past the threshold', () => {
    expect(nextFab(shown, 120, false)).toEqual({ hidden: true, anchor: 120 })
  })

  it('shows when scrolling up past the threshold', () => {
    expect(nextFab(hidden, 280, false)).toEqual({ hidden: false, anchor: 280 })
  })

  it('ignores jitter below the threshold', () => {
    expect(nextFab(shown, 107, false)).toBe(shown)
    expect(nextFab(hidden, 293, false)).toBe(hidden)
  })

  it('adds up small steps from the anchor', () => {
    const a = nextFab(shown, 104, false)
    expect(nextFab(a, 109, false)).toEqual({ hidden: true, anchor: 109 })
  })

  it('shows at the bottom, at the top and when idle', () => {
    expect(nextFab(hidden, 900, true)).toEqual({ hidden: false, anchor: 900 })
    expect(nextFab(hidden, 0, false)).toEqual({ hidden: false, anchor: 0 })
    expect(nextFab(hidden, 300, false, true)).toEqual({ hidden: false, anchor: 300 })
  })

  it('hides again on the next scroll down after showing at rest', () => {
    const rest = nextFab(hidden, 300, false, true)
    expect(nextFab(rest, 320, false).hidden).toBe(true)
  })
})
