import { seasonMonth } from '../supabase/functions/_shared/planning'
import { today } from './dates'
import type { PlanSettings, Pools } from './types'

export type Draw = 'cached' | 'redraw' | 'fresh'

type Load = (settings: PlanSettings, exclude: string[], month: number, dates: string[]) => Promise<Pools>

/** `redraw` keeps every filter and weight but draws a new random order; `fresh` also leaves out the dishes seen. */
export function poolCache(load: Load) {
  let cached: { key: string; pools: Pools } | null = null
  return async (settings: PlanSettings, dates: string[], keyParts: string[], draw: Draw, seen: Iterable<string>): Promise<Pools> => {
    const month = seasonMonth(dates.length ? dates : [today()])
    const span = [...dates].sort()
    const key = JSON.stringify([settings, month, span[0], span[span.length - 1], ...keyParts])
    if (draw === 'cached' && cached?.key === key) return cached.pools
    const pools = await load(settings, draw === 'fresh' ? [...seen] : [], month, dates)
    cached = { key, pools }
    return pools
  }
}
