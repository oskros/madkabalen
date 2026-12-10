import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { drawDinners, heldFor, MIN_SHOWN_MS, STAGE_TEXT, stagePacer, STEP_MS } from './progress'
import type { Dinner, Pools } from './types'

const POOLS = {} as Pools
const dinner = (day: number, main: boolean) => ({ day, main: main ? { id: `r${day}` } : null }) as Dinner

describe('drawDinners', () => {
  it('reports each stage as it starts', async () => {
    const stages: string[] = []
    const pools = vi.fn(async () => {
      stages.push('loaded')
      return POOLS
    })
    await drawDinners(pools, () => [dinner(1, true)], () => 0, false, (s) => {
      stages.push(s)
    })
    expect(stages).toEqual(['pools', 'loaded', 'dishes'])
    expect(pools).toHaveBeenCalledWith('cached')
  })

  it('reports loading again when evenings are left without a dish and it retries with fresh pools', async () => {
    const stages: string[] = []
    const draws: string[] = []
    const out = await drawDinners(
      async (draw) => {
        draws.push(draw)
        return POOLS
      },
      (_p, prev) => (prev ? [dinner(1, true)] : [dinner(1, false)]),
      (d) => d.filter((s) => !s.main).length,
      true,
      (s) => {
        stages.push(s)
      },
    )
    expect(stages).toEqual(['pools', 'dishes', 'pools', 'dishes'])
    expect(draws).toEqual(['redraw', 'fresh'])
    expect(out.out[0].main).not.toBeNull()
  })

  it('waits for an async report before the next step', async () => {
    const order: string[] = []
    await drawDinners(
      async () => {
        order.push('load')
        return POOLS
      },
      () => {
        order.push('fill')
        return []
      },
      () => 0,
      false,
      async (s) => {
        await Promise.resolve()
        order.push(s)
      },
    )
    expect(order).toEqual(['pools', 'load', 'dishes', 'fill'])
  })

  it('has Danish text for every stage', () => {
    expect(Object.values(STAGE_TEXT)).toEqual(['Henter opskrifter…', 'Vælger retter…', 'Finder tilbehør…', 'Gemmer…'])
  })
})

describe('heldFor', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('holds fast work until the minimum time has passed', async () => {
    let done = false
    const held = heldFor(Promise.resolve('plan')).then((v) => {
      done = true
      return v
    })
    await vi.advanceTimersByTimeAsync(MIN_SHOWN_MS - 1)
    expect(done).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(done).toBe(true)
    expect(await held).toBe('plan')
  })

  it('adds no wait to work slower than the minimum', async () => {
    let done = false
    const work = new Promise((r) => setTimeout(() => r('plan'), 2000))
    heldFor(work).then(() => {
      done = true
    })
    await vi.advanceTimersByTimeAsync(1999)
    expect(done).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(done).toBe(true)
  })

  it('holds nothing when nothing was shown', async () => {
    let done = false
    heldFor(Promise.resolve(), () => 0).then(() => {
      done = true
    })
    await vi.advanceTimersByTimeAsync(0)
    expect(done).toBe(true)
  })

  it('holds a failure too, then passes it on', async () => {
    let failed: unknown = null
    heldFor(Promise.reject(new Error('offline'))).catch((e) => {
      failed = e
    })
    await vi.advanceTimersByTimeAsync(MIN_SHOWN_MS - 1)
    expect(failed).toBeNull()
    await vi.advanceTimersByTimeAsync(1)
    expect((failed as Error).message).toBe('offline')
  })
})

describe('stagePacer', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('shows the first stage at once', () => {
    const shown: string[] = []
    stagePacer((s) => shown.push(s)).to('pools')
    expect(shown).toEqual(['pools'])
  })

  it('walks through near-instant stages one step at a time instead of jumping', async () => {
    const shown: string[] = []
    const pacer = stagePacer((s) => shown.push(s))
    pacer.to('pools')
    await vi.advanceTimersByTimeAsync(400)
    pacer.to('dishes')
    pacer.to('sides')
    pacer.to('save')
    expect(shown).toEqual(['pools', 'dishes'])
    await vi.advanceTimersByTimeAsync(STEP_MS - 1)
    expect(shown).toEqual(['pools', 'dishes'])
    await vi.advanceTimersByTimeAsync(1)
    expect(shown).toEqual(['pools', 'dishes', 'sides'])
    await vi.advanceTimersByTimeAsync(STEP_MS)
    expect(shown).toEqual(['pools', 'dishes', 'sides', 'save'])
  })

  it('keeps the first stage up for a step when the next one comes at once', async () => {
    const shown: string[] = []
    const pacer = stagePacer((s) => shown.push(s))
    pacer.to('pools')
    pacer.to('dishes')
    expect(shown).toEqual(['pools'])
    await vi.advanceTimersByTimeAsync(STEP_MS)
    expect(shown).toEqual(['pools', 'dishes'])
  })

  it('goes back at once when fresh pools are fetched again', async () => {
    const shown: string[] = []
    const pacer = stagePacer((s) => shown.push(s))
    pacer.to('pools')
    await vi.advanceTimersByTimeAsync(STEP_MS)
    pacer.to('dishes')
    pacer.to('pools')
    expect(shown).toEqual(['pools', 'dishes', 'pools'])
  })

  it('stops stepping once stopped', async () => {
    const shown: string[] = []
    const pacer = stagePacer((s) => shown.push(s))
    pacer.to('pools')
    pacer.to('save')
    pacer.stop()
    await vi.advanceTimersByTimeAsync(STEP_MS * 4)
    expect(shown).toEqual(['pools'])
  })
})
