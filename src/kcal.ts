import { useSyncExternalStore } from 'react'
import * as api from './api'
import { useLoaded } from './useLoaded'
import type { KcalRow, KcalTable } from '../supabase/functions/_shared/kcal'

let showKcal = false
let changes = 0
let loaded: Promise<void> | null = null
let saving: Promise<unknown> = Promise.resolve()
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

const recipeKcal = new Map<string, KcalRow | null>()
let stapleKcal: Promise<KcalTable> | null = null

export function loadKcalPref() {
  const at = changes
  loaded ??= new Promise<boolean>((resolve) => resolve(api.kcalPref())).then((on) => {
    if (changes !== at) return
    showKcal = on
    emit()
  }, () => {
    loaded = null
  })
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  loadKcalPref()
  return () => listeners.delete(l)
}

export const showKcalNow = () => showKcal
export const useShowKcal = () => useSyncExternalStore(subscribe, showKcalNow)

export async function setShowKcal(on: boolean) {
  const before = showKcal
  const mine = ++changes
  const save = api.saveKcalPref(on)
  saving = save
  showKcal = on
  emit()
  try {
    await save
  } catch (e) {
    if (mine === changes) {
      showKcal = before
      emit()
    }
    throw e
  }
}

export function resetKcalPref() {
  changes++
  showKcal = false
  loaded = null
  recipeKcal.clear()
  stapleKcal = null
  emit()
}

/** A recipe that makes jars has no kcal per person, so a dinner it is part of has no total. */
const known = (): KcalTable => new Map([...recipeKcal].flatMap(([id, row]) => row?.kcal != null && row.yield_unit !== 'glas' ? [[id, row.kcal] as const] : []))
const knownRows = (): ReadonlyMap<string, KcalRow> => new Map([...recipeKcal].flatMap(([id, row]) => row ? [[id, row] as const] : []))

async function loadRecipeKcal(ids: string[]): Promise<void> {
  const missing = ids.filter((id) => !recipeKcal.has(id))
  if (missing.length) {
    const found = await api.recipeKcal(missing)
    for (const id of missing) recipeKcal.set(id, found.get(id) ?? null)
  }
}

function loadStapleKcal(): Promise<KcalTable> {
  if (!stapleKcal) {
    stapleKcal = api.stapleKcal()
    stapleKcal.catch(() => {
      stapleKcal = null
    })
  }
  return stapleKcal
}

/** recipes holds kcal per person for adding up a dinner; rows holds each recipe's whole estimate for its own label. */
export type Kcal = { recipes: KcalTable; staples: KcalTable; rows: ReadonlyMap<string, KcalRow> }
const NONE: Kcal = { recipes: new Map(), staples: new Map(), rows: new Map() }

/** The estimates for `ids`, and for every staple when `staples`; null while the person has the estimate switched off. */
export function useKcal(ids: (string | null | undefined)[], staples = false): Kcal | null {
  const on = useShowKcal()
  const key = [...new Set(ids.filter((id): id is string => Boolean(id)))].sort().join(',')
  const kcal = useLoaded<Kcal>(() => {
    if (!on) return null
    return saving.catch(() => {}).then(() => Promise.all([
      key ? loadRecipeKcal(key.split(',')) : undefined,
      staples ? loadStapleKcal() : new Map<string, number>(),
    ])).then(([, staple]) => ({ recipes: known(), staples: staple, rows: knownRows() }))
  }, [on, key, staples], NONE)
  return on ? kcal : null
}
