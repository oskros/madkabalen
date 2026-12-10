import { placeOf, type Learned, type ShopItem } from './addSearch'
import type { ListItem, Row } from './shoppingLists'
import { itemName } from './text'

/** Lines from the madplan are named by the plan; a merged line shows another line's name until it is split. */
export const canRename = (row: Row) => !row.merged && row.parts.every((p) => p.plan_id === null && p.recipe_id === null)

/** The family placed the line by hand when its category is the one they chose for its key. */
export function handPlaced(row: Row, learned: Learned, isPrivate: boolean): boolean {
  const key = row.parts[0]?.key
  if (!key) return false
  return ((isPrivate ? learned.mine[key] : undefined) ?? learned.household[key]) === row.category
}

/** A hand-placed line keeps its place under a new name; otherwise the new name is placed as when it was added. */
export function renamePatch(row: Row, text: string, shop: ShopItem[], learned: Learned, isPrivate: boolean, history: { key: string; category: string }[]): Partial<ListItem> | null {
  const name = itemName(text.trim().replace(/\s+/g, ' '))
  if (!name || name === row.name || !canRename(row)) return null
  const placed = placeOf(name, undefined, shop, learned, isPrivate, history)
  const keep = handPlaced(row, learned, isPrivate) || placed.category === 'other'
  return { name, key: placed.key, category: keep ? row.category : placed.category, family: null }
}

export const unrenamePatch = (p: ListItem): Partial<ListItem> => ({ name: p.name, key: p.key, category: p.category, family: p.family })
