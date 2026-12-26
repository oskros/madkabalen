import { useEffect, useState, useSyncExternalStore } from 'react'
import * as api from './api'

let version = 0
const lastSet = new Map<string, boolean>()
const listeners = new Set<() => void>()

/** Changes whenever the household's hearts may have changed, here or on another device, so caches holding favourites refill. */
export const favouritesVersion = () => version

/** Re-renders on every change of `favouritesVersion`. */
export const useFavouritesVersion = () =>
  useSyncExternalStore((on) => {
    listeners.add(on)
    return () => listeners.delete(on)
  }, favouritesVersion)

/** The hearts may have changed elsewhere: another member set or cleared one, or the app was away and may have missed it. */
export function heartsChanged() {
  version++
  listeners.forEach((on) => on())
}

/** Whether this device last set or cleared the heart on a recipe, or undefined if it never touched it. */
export const heartSetHere = (recipeId: string) => lastSet.get(recipeId)

export async function setFavourite(recipeId: string, on: boolean) {
  await api.setFavourite(recipeId, on)
  lastSet.set(recipeId, on)
  heartsChanged()
}

/** The household's favourite dinners while `on`, else null. */
export function useFavouriteIds(on: boolean): Set<string> | null {
  const [ids, setIds] = useState<Set<string> | null>(null)
  const v = useFavouritesVersion()
  useEffect(() => {
    if (!on) return setIds(null)
    let live = true
    api.favouriteMains().then((list) => live && setIds(new Set(list))).catch(() => {})
    return () => {
      live = false
    }
  }, [on, v])
  return ids
}
