import type { Plan } from './api'
import { canAdjust, moveChoices } from './adjust'
import { daysBetween, shortDate } from './dates'
import { lastDate } from './plans'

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

export function within(boxes: Box[], x: number, y: number): boolean {
  if (!boxes.length) return false
  return x >= Math.min(...boxes.map((b) => b.left)) && x <= Math.max(...boxes.map((b) => b.right))
    && y >= Math.min(...boxes.map((b) => b.top)) && y <= Math.max(...boxes.map((b) => b.bottom))
}

export const scrolled = (boxes: Box[], dy: number): Box[] => boxes.map((b) => ({ ...b, top: b.top - dy, bottom: b.bottom - dy }))

/** How far each displaced card slides to stand on its new date; the dragged card follows the pointer instead. */
export function offsets(boxes: Box[], moves: [string, string][], from: string): Map<string, { x: number; y: number }> {
  const at = new Map(boxes.map((b) => [b.date, b]))
  const out = new Map<string, { x: number; y: number }>()
  for (const [a, b] of moves) {
    const p = at.get(a)
    const q = at.get(b)
    if (a !== from && p && q) out.set(a, { x: q.left - p.left, y: q.top - p.top })
  }
  return out
}

export function edgeScroll(y: number, height: number, edge = 72, max = 16): number {
  const near = (d: number) => Math.ceil(max * Math.min(1, d / edge))
  if (y < edge) return -near(edge - y)
  if (y > height - edge) return near(y - (height - edge))
  return 0
}

export const dropText = (to: string) => `Flyttet til ${shortDate(to)}`
