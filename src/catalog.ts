import { useSyncExternalStore } from 'react'
import * as api from './api'
import type { Entry } from './addSearch'
import { readJson } from './listSync'

const STORE_KEY = 'madplan-catalog:v2'
type Stored = { version: string; rows: [string, number, string | null][] }

const toEntries = (s: Stored): Entry[] => s.rows.map(([name, recipes, family]) => ({ name, recipes, family }))

let stored: Stored | null = readJson<Stored | null>(localStorage, STORE_KEY, null)
let entries: Entry[] = stored ? toEntries(stored) : []
let checking: Promise<void> | null = null
const listeners = new Set<() => void>()

async function refresh() {
  const version = await api.ingredientCatalogVersion()
  if (stored?.version === version) return
  const rows = await api.ingredientCatalog()
  stored = { version, rows: rows.map((r) => [r.name, r.recipes, r.family]) }
  entries = toEntries(stored)
  listeners.forEach((l) => l())
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(stored))
  } catch {
    return
  }
}

export function checkCatalog() {
  checking ??= refresh().catch(() => {}).finally(() => {
    checking = null
  })
  return checking
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

export function useCatalog(): Entry[] {
  return useSyncExternalStore(subscribe, () => entries)
}
