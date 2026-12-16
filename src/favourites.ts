import { useEffect, useState } from 'react'
import * as api from './api'

let version = 0
const lastSet = new Map<string, boolean>()

/** Changes whenever this device sets or clears a heart, so caches holding favourites refill. */
export const favouritesVersion = () => version

/** Whether this device last set or cleared the heart on a recipe, or undefined if it never touched it. */
export const heartSetHere = (recipeId: string) => lastSet.get(recipeId)

export async function setFavourite(recipeId: string, on: boolean) {
  await api.setFavourite(recipeId, on)
  lastSet.set(recipeId, on)
  version++
}

/** The household's favourite dinners while `on`, else null. */
export function useFavouriteIds(on: boolean): Set<string> | null {
  const [ids, setIds] = useState<Set<string> | null>(null)
  useEffect(() => {
    if (!on) return setIds(null)
    let live = true
    api.favouriteMains().then((list) => live && setIds(new Set(list))).catch(() => {})
    return () => {
      live = false
    }
  }, [on, version])
  return ids
}
