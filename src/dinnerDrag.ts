import type { Plan } from './api'
import { canAdjust, moveChoices } from './adjust'
import { daysBetween, shortDate } from './dates'
import { lastDate } from './plans'
import { displayName } from './recipeText'

export type Box = { date: string; left: number; top: number; right: number; bottom: number }

/** The dates shown in the plan that a dinner can be dropped on, by the same rules as Flyt. */
export function dropDates(plans: Plan[], plan: Plan, from: string, today: string): Set<string> {
  const days = daysBetween(today, lastDate(plan)) + 1
  if (days <= 0 || !canAdjust(plan, from, today)) return new Set()
  return new Set(moveChoices(plans, plan, from, today, days).filter((c) => c.ok).map((c) => c.date))
}

export function dateAt(boxes: Box[], x: number, y: number, pad = 4): string | null {
  const hit = boxes.find((b) => x >= b.left - pad && x <= b.right + pad && y >= b.top - pad && y <= b.bottom + pad)
  return hit?.date ?? null
}

export function edgeScroll(y: number, height: number, edge = 72, max = 16): number {
  const near = (d: number) => Math.ceil(max * Math.min(1, d / edge))
  if (y < edge) return -near(edge - y)
  if (y > height - edge) return near(y - (height - edge))
  return 0
}

export function dropText(plan: Plan, to: string): string {
  const other = plan.slots.find((s) => s.date === to)
  if (other?.main) return `Byttet med ${displayName(other.main.name)}`
  return `Flyttet til ${shortDate(to)}`
}
