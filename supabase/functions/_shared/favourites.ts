export type FavouriteHeart = { recipe_id: string; meal_type: string | null; created_at: string }

type HasMain = { main?: { id: string } | null }

/** The dishes of this meal type the household hearted, the newest first. Stars never make a favourite. */
export function favouriteIds(hearts: readonly FavouriteHeart[], mealType: string | null = 'main'): string[] {
  return hearts
    .filter((h) => mealType === null || h.meal_type === mealType)
    .sort((a, b) => b.created_at.localeCompare(a.created_at) || a.recipe_id.localeCompare(b.recipe_id))
    .map((h) => h.recipe_id)
}

/** How many of the dinners have a favourite as their main. */
export const favouriteCount = (dinners: readonly HasMain[], favourites: ReadonlySet<string>) =>
  dinners.filter((d) => d.main && favourites.has(d.main.id)).length

/** How many more favourite dinners the plan needs to reach its Favoritdage. */
export const favouritesShort = (dinners: readonly HasMain[], favourites: ReadonlySet<string>, favDays: number) =>
  Math.max(0, favDays - favouriteCount(dinners, favourites))

/** Swapping an evening's main from `from` to `to` leaves the plan short of its Favoritdage. */
export function dropsFavouriteDay(dinners: readonly HasMain[], from: { id: string } | null | undefined, to: { id: string }, favourites: ReadonlySet<string>, favDays: number): boolean {
  if (!from || !favourites.has(from.id) || favourites.has(to.id)) return false
  return favouriteCount(dinners, favourites) - 1 < favDays
}
