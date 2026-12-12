import { fewerMisses } from './plans'
import type { Draw } from './poolCache'
import type { Dinner, Pools } from './types'

export type Stage = 'pools' | 'dishes' | 'sides' | 'save'
export type Report = (stage: Stage) => void | Promise<void>

export const STAGE_TEXT: Record<Stage, string> = {
  pools: 'Henter opskrifter…',
  dishes: 'Vælger retter…',
  sides: 'Finder tilbehør…',
  save: 'Gør forslaget klar…',
}
export const REDO_TEXT = 'Finder en ny ret…'
export const MIN_SHOWN_MS = 800
export const STAGES: Stage[] = ['pools', 'dishes', 'sides', 'save']
export const STEP_MS = 200

export function pacedStages(show: (stage: Stage) => void, stepMs = STEP_MS) {
  let since: number | null = null
  const rest = () => {
    const left = since === null ? 0 : since + stepMs - Date.now()
    return left > 0 ? new Promise<void>((r) => setTimeout(r, left)) : Promise.resolve()
  }
  return {
    async report(stage: Stage) {
      await rest()
      show(stage)
      since = Date.now()
    },
    settle: rest,
  }
}

export async function runStaged(work: (report: Report) => Promise<void>, show: (stage: Stage | null) => void, paint: () => Promise<void> = async () => {}) {
  const paced = pacedStages(show)
  const report = async (stage: Stage) => {
    await paced.report(stage)
    await paint()
  }
  try {
    await heldFor(work(report).finally(paced.settle))
  } finally {
    show(null)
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
