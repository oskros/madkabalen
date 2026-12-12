import { describe, expect, it } from 'vitest'
import { FAB_SLOP, FAB_TOP, nextFab, type FabScroll } from './fabScroll'

const run = (ys: number[], start: FabScroll) => ys.map((y) => (start = nextFab(start, y)).collapsed)

describe('nextFab', () => {
  it('collapses once scrolled down past the slop', () => {
    expect(run([100, 100 + FAB_SLOP, 100 + FAB_SLOP + 1], { collapsed: false, anchor: 100 })).toEqual([false, false, true])
  })

  it('expands once scrolled up past the slop from the lowest point', () => {
    expect(run([400, 600, 600 - FAB_SLOP, 600 - FAB_SLOP - 1], { collapsed: true, anchor: 300 })).toEqual([true, true, true, false])
  })

  it('ignores small back-and-forth jitter', () => {
    expect(run([300, 305, 298, 306, 301], { collapsed: false, anchor: 300 })).toEqual([false, false, false, false, false])
    expect(run([300, 295, 302, 294, 299], { collapsed: true, anchor: 300 })).toEqual([true, true, true, true, true])
  })

  it('measures a down-scroll from the highest point reached while expanded', () => {
    expect(run([200, 150, 150 + FAB_SLOP + 1], { collapsed: false, anchor: 200 })).toEqual([false, false, true])
  })

  it('is always expanded at the top, including overscroll', () => {
    expect(nextFab({ collapsed: true, anchor: 500 }, FAB_TOP)).toEqual({ collapsed: false, anchor: FAB_TOP })
    expect(nextFab({ collapsed: true, anchor: 500 }, -40).collapsed).toBe(false)
  })
})
