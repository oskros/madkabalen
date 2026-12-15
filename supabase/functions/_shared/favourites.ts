/** One member's stars that make a dish the household's favourite, as a heart does. */
export const FAVOURITE_STARS = 5

export type FavouriteRating = { recipe_id: string; meal_type: string | null; rating: number; updated_at: string }
export type FavouriteHeart = { recipe_id: string; meal_type: string | null; created_at: string }

/** The household's favourites of this meal type: every dish it hearted and every dish a member gave five stars, the newest first. */
export function favouriteIds(ratings: readonly FavouriteRating[], hearts: readonly FavouriteHeart[], mealType: string | null = 'main'): string[] {
  const latest = new Map<string, string>()
  const add = (id: string, at: string, type: string | null) => {
    if (mealType !== null && type !== mealType) return
    const was = latest.get(id)
    if (was === undefined || at > was) latest.set(id, at)
  }
  for (const h of hearts) add(h.recipe_id, h.created_at, h.meal_type)
  for (const r of ratings) if (r.rating >= FAVOURITE_STARS) add(r.recipe_id, r.updated_at, r.meal_type)
  return [...latest].sort((a, b) => b[1].localeCompare(a[1]) || a[0].localeCompare(b[0])).map(([id]) => id)
}

/** How many of the dinners have a favourite as their main; Favoritdage asks for at least this many. */
export const favouriteCount = (dinners: readonly { main?: { id: string } | null }[], favourites: ReadonlySet<string>) =>
  dinners.filter((d) => d.main && favourites.has(d.main.id)).length
