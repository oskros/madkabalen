import { fewerMisses } from './plans'
import type { Draw } from './poolCache'
import type { Dinner, Pools } from './types'

export type Stage = 'pools' | 'dishes' | 'sides' | 'save'
export type Report = (stage: Stage) => void | Promise<void>

export const STAGE_TEXT: Record<Stage, string> = {
  pools: 'Henter opskrifter…',
  dishes: 'Vælger retter…',
  sides: 'Finder tilbehør…',
  save: 'Gemmer…',
}
export const REDO_TEXT = 'Finder en ny ret…'
export const MIN_SHOWN_MS = 800
export const STAGES: Stage[] = ['pools', 'dishes', 'sides', 'save']
export const STEP_MS = 150

export function stagePacer(show: (stage: Stage) => void, stepMs = STEP_MS) {
  let shown = -1
  let target = -1
  let changed = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  const step = () => {
    timer = undefined
    if (shown >= target) return
    const wait = changed + stepMs - Date.now()
    if (shown >= 0 && wait > 0) {
      timer = setTimeout(step, wait)
      return
    }
    shown++
    changed = Date.now()
    show(STAGES[shown])
    step()
  }
  return {
    to(stage: Stage) {
      target = STAGES.indexOf(stage)
      if (target < shown) {
        shown = target
        changed = Date.now()
        show(stage)
      }
      if (!timer) step()
    },
    stop: () => clearTimeout(timer),
  }
}

export async function heldFor<T>(work: Promise<T>, ms: () => number = () => MIN_SHOWN_MS): Promise<T> {
  const start = Date.now()
  try {
    return await work
  } finally {
    const left = start + ms() - Date.now()
    if (left > 0) await new Promise((r) => setTimeout(r, left))
  }
}

export const nextPaint = () => new Promise<void>((r) => {
  requestAnimationFrame(() => setTimeout(r))
  setTimeout(r, 50)
})

/** Draws dinners from the pools, and once more from fresh pools when the first draw leaves evenings without a dish. */
export async function drawDinners(
  pools: (draw: Draw) => Promise<Pools>,
  attempt: (p: Pools, prev?: Dinner[]) => Dinner[],
  misses: (dinners: Dinner[]) => number,
  redraw = false,
  report: Report = () => {},
) {
  await report('pools')
  const first = await pools(redraw ? 'redraw' : 'cached')
  await report('dishes')
  const tried = { pools: first, out: attempt(first) }
  if (!misses(tried.out)) return tried
  await report('pools')
  const fresh = await pools('fresh')
  await report('dishes')
  return fewerMisses(tried, { pools: fresh, out: attempt(fresh, tried.out) }, (t) => misses(t.out))
}
