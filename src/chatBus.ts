import { useSyncExternalStore } from 'react'

export type OpenRecipe = { id: string; name: string } | null

let recipe: OpenRecipe = null
let sousOpen = false
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

export function setOpenRecipe(next: OpenRecipe) {
  if (next?.id === recipe?.id) return
  recipe = next
  emit()
}

export function clearOpenRecipe(id: string) {
  if (recipe?.id !== id) return
  recipe = null
  emit()
}

export function askClaude() {
  if (sousOpen) return
  sousOpen = true
  emit()
}

export function closeSous() {
  if (!sousOpen) return
  sousOpen = false
  emit()
}

export const useOpenRecipe = () => useSyncExternalStore(subscribe, () => recipe)
export const useSousOpen = () => useSyncExternalStore(subscribe, () => sousOpen)
