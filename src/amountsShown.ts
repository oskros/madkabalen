import { useState } from 'react'

export type AmountsShown = 'scaled' | 'original'

export const AMOUNTS_KEY = 'madplan-amounts'

function stored(): AmountsShown {
  try {
    return localStorage.getItem(AMOUNTS_KEY) === 'original' ? 'original' : 'scaled'
  } catch {
    return 'scaled'
  }
}

/** Baked goods open with the source's amounts, since a cake for 3 needs another tin; the choice on other recipes sticks on the device. */
export function useAmountsShown(recipeId: string, baked: boolean): [AmountsShown, (shown: AmountsShown) => void] {
  const [chosen, setChosen] = useState<{ id: string; shown: AmountsShown } | null>(null)
  const shown = chosen?.id === recipeId ? chosen.shown : baked ? 'original' : stored()
  const choose = (next: AmountsShown) => {
    setChosen({ id: recipeId, shown: next })
    if (baked) return
    try {
      if (next === 'original') localStorage.setItem(AMOUNTS_KEY, 'original')
      else localStorage.removeItem(AMOUNTS_KEY)
    } catch {
      return
    }
  }
  return [shown, choose]
}
