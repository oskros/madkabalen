import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { drawDinners, heldFor, MIN_SHOWN_MS, runStaged, STAGE_TEXT, STAGES, STEP_MS, type Report, type Stage } from './progress'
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
    expect(Object.values(STAGE_TEXT)).toEqual(['Henter opskrifter…', 'Vælger retter…', 'Finder tilbehør…', 'Gør forslaget klar…'])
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

describe('runStaged', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  const record = () => {
    const seen: { at: number; stage: Stage | null }[] = []
    const start = Date.now()
    return { seen, show: (stage: Stage | null) => seen.push({ at: Date.now() - start, stage }) }
  }
  const afterSlowPools = async (report: Report) => {
    await report('pools')
    await new Promise((r) => setTimeout(r, 1200))
    await report('dishes')
    await report('sides')
    await report('save')
  }

  it('shows every stage in order after a slow fetch, and closes only once the last stage has had its step', async () => {
    const { seen, show } = record()
    let closed = false
    runStaged(afterSlowPools, show).then(() => {
      closed = true
    })
    await vi.advanceTimersByTimeAsync(5000)
    expect(closed).toBe(true)
    expect(seen.map((s) => s.stage)).toEqual(['pools', 'dishes', 'sides', 'save', null])
    expect(seen.map((s) => s.at)).toEqual([0, 1200, 1200 + STEP_MS, 1200 + 2 * STEP_MS, 1200 + 3 * STEP_MS])
  })

  it('keeps the minimum time when every stage is quick', async () => {
    const { seen, show } = record()
    runStaged(async (report) => {
      for (const s of STAGES) await report(s)
    }, show)
    await vi.advanceTimersByTimeAsync(5000)
    expect(seen.map((s) => s.at)).toEqual([0, STEP_MS, 2 * STEP_MS, 3 * STEP_MS, Math.max(MIN_SHOWN_MS, 4 * STEP_MS)])
  })

  it('closes and passes the error on when the work throws', async () => {
    const { seen, show } = record()
    let failed: unknown = null
    runStaged(async (report) => {
      await report('pools')
      await report('dishes')
      throw new Error('offline')
    }, show).catch((e) => {
      failed = e
    })
    await vi.advanceTimersByTimeAsync(5000)
    expect((failed as Error).message).toBe('offline')
    expect(seen.map((s) => s.stage)).toEqual(['pools', 'dishes', null])
    expect(seen.at(-1)!.at).toBe(MIN_SHOWN_MS)
  })
})
