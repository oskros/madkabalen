import { buildList, recipeServings } from './grocery'
import { menuLines, type MenuLine } from './shoppingLists'
import type { LeadWords } from '../supabase/functions/_shared/leadWords'
import type { MenuGroceryLine } from './festApi'
import type { CourseCounts, Menu, PortionRule } from './festModel'
import type { Placed } from './festPicker'
import { portionOf } from './festPortions'

export const CHEESE_BOARD_KEY = 'ostebord'

/** The menu's shopping lines: each dish scaled to its portion, fresh lines bought on the day, the cheese board as one line. */
export function menuShopping(menu: Pick<Menu, 'id' | 'date' | 'people'>, counts: CourseCounts, placed: Placed[], lines: MenuGroceryLine[], rules: PortionRule[], leads: LeadWords): MenuLine[] {
  const dishes = placed.filter((p) => p.recipe)
  const ownServings = (id: string) => recipeServings(lines.find((l) => l.recipe_id === id)?.recipe_servings ?? null)
  const servingsOf = new Map(dishes.map((p) => {
    const portion = portionOf(p.recipe!, p.course, counts, menu.people, rules)
    return [p.recipe!.id, portion.batch ? portion.servings * ownServings(p.recipe!.id) : portion.servings]
  }))
  const dayOf = new Map(dishes.map((p) => [p.recipe!.id, 1]))
  const items = buildList(lines, menu.people, dayOf, undefined, leads, servingsOf)
  const fresh = new Set(lines.filter((l) => l.fresh && l.name).map((l) => l.name!))
  const dishOf = new Map(dishes.map((p) => [p.recipe!.id, p.recipe!.name]))
  const out = menuLines(menu.id, menu.date, items, dishOf, fresh)
  if ((counts.ost ?? 0) > 0) {
    out.push({ plan_id: null, plan_date: null, menu_id: menu.id, recipe_id: null, key: CHEESE_BOARD_KEY, name: 'Oste til ostebordet', category: 'cheese', qty: null, unit: null, amount_text: null, note: null, buy_on: null })
  }
  return out
}
