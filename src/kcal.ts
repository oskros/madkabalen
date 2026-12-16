import { useSyncExternalStore } from 'react'
import * as api from './api'
import { useLoaded } from './useLoaded'
import type { KcalTable } from '../supabase/functions/_shared/kcal'

let showKcal = false
let changes = 0
let loaded: Promise<void> | null = null
let saving: Promise<unknown> = Promise.resolve()
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

const recipeKcal = new Map<string, number | null>()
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

const known = (): KcalTable => new Map([...recipeKcal].filter((e): e is [string, number] => e[1] != null))

async function loadRecipeKcal(ids: string[]): Promise<KcalTable> {
  const missing = ids.filter((id) => !recipeKcal.has(id))
  if (missing.length) {
    const found = await api.recipeKcal(missing)
    for (const id of missing) recipeKcal.set(id, found.get(id) ?? null)
  }
  return known()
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

export type Kcal = { recipes: KcalTable; staples: KcalTable }
const NONE: Kcal = { recipes: new Map(), staples: new Map() }

/** The estimates for `ids`, and for every staple when `staples`; null while the person has the estimate switched off. */
export function useKcal(ids: (string | null | undefined)[], staples = false): Kcal | null {
  const on = useShowKcal()
  const key = [...new Set(ids.filter((id): id is string => Boolean(id)))].sort().join(',')
  const kcal = useLoaded<Kcal>(() => {
    if (!on) return null
    return saving.catch(() => {}).then(() => Promise.all([
      key ? loadRecipeKcal(key.split(',')) : known(),
      staples ? loadStapleKcal() : new Map<string, number>(),
    ])).then(([recipes, staple]) => ({ recipes, staples: staple }))
  }, [on, key, staples], NONE)
  return on ? kcal : null
}
