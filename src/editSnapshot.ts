import type { Plan } from './api'
import { readJson } from './listSync'

/** A saved plan as it was when Redigér madplanen opened it, so Annuller and Kassér can put it back. */
export const editKey = (planId: string) => `madplan-plans:edit:${planId}`

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem' | 'removeItem'>

export function readSnapshot(planId: string, storage: Storage = localStorage): Plan | null {
  const snap = readJson<Plan | null>(storage, editKey(planId), null)
  return snap && snap.id === planId && Array.isArray(snap.dinners) ? snap : null
}

export function writeSnapshot(plan: Plan, storage: Storage = localStorage) {
  if (plan.id) storage.setItem(editKey(plan.id), JSON.stringify(plan))
}

export function dropSnapshot(planId: string, storage: Storage = localStorage) {
  storage.removeItem(editKey(planId))
}

const canonical = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(canonical)
    : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).sort(([a], [b]) => a.localeCompare(b)).map(([k, x]) => [k, canonical(x)]))
    : v

const shape = (p: Plan) => {
  const { days: _days, ...settings } = p.settings
  return JSON.stringify([
    canonical(settings),
    [...p.dinners].sort((a, b) => a.date.localeCompare(b.date)).map((s) => [s.date, s.main?.id ?? null, s.side?.id ?? null, s.staple?.id ?? null, s.topping?.id ?? null, s.addonId ?? null, Boolean(s.addonAdded), s.sauceId ?? null, Boolean(s.sauceAdded), Boolean(s.sauceAdded && s.sauceBought)]),
    [...(p.freezer ?? [])].sort(),
  ])
}

export const planChanged = (now: Plan, saved: Plan) => shape(now) !== shape(saved)
