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
