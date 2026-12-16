let pending: string | null = null

/** Opens Opskrifter filtered on one ingredient, from another tab. */
export function showInExplore(ingredient: string) {
  pending = ingredient
  location.hash = '#opskrifter'
}

export const pendingIngredient = () => pending

export function clearPendingIngredient() {
  pending = null
}

export const RECIPES_TABS = ['alle', 'forslag', 'favoritter', 'egne'] as const
export type RecipesTab = (typeof RECIPES_TABS)[number]
export const RECIPES_TAB_KEY = 'madplan-recipes-tab'

/** Opskrifter opens on Alle, or on the tab it was left on. */
export function lastRecipesTab(storage: Pick<Storage, 'getItem'>): RecipesTab {
  try {
    const t = storage.getItem(RECIPES_TAB_KEY)
    return RECIPES_TABS.find((x) => x === t) ?? 'alle'
  } catch {
    return 'alle'
  }
}

export function keepRecipesTab(storage: Pick<Storage, 'setItem'>, tab: RecipesTab) {
  try {
    storage.setItem(RECIPES_TAB_KEY, tab)
  } catch {
    return
  }
}
