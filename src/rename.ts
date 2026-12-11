import { placeOf, type Learned, type ShopItem } from './addSearch'
import { formatQty, parseNumber } from './grocery'
import { NOTE_MAX } from './limits'
import { totalOf, type ListItem, type Row } from './shoppingLists'
import { itemName } from './text'

/** Lines from the madplan are named, measured and noted by the plan; a merged line shows another line's name until it is split. */
export const canEdit = (row: Row) => !row.merged && row.parts.every((p) => p.plan_id === null && p.recipe_id === null)

/** The family placed the line by hand when its category is the one they chose for its key. */
export function handPlaced(row: Row, learned: Learned, isPrivate: boolean): boolean {
  const key = row.parts[0]?.key
  if (!key) return false
  return ((isPrivate ? learned.mine[key] : undefined) ?? learned.household[key]) === row.category
}

/** A hand-placed line keeps its place under a new name; otherwise the new name is placed as when it was added. */
export function renamePatch(row: Row, text: string, shop: ShopItem[], learned: Learned, isPrivate: boolean, history: { key: string; category: string }[]): Partial<ListItem> | null {
  const name = itemName(text.trim().replace(/\s+/g, ' '))
  if (!name || name === row.name || !canEdit(row)) return null
  const placed = placeOf(name, undefined, shop, learned, isPrivate, history)
  const keep = handPlaced(row, learned, isPrivate) || placed.category === 'other'
  return { name, key: placed.key, category: keep ? row.category : placed.category, family: null }
}

export const restorePatch = (p: ListItem): Partial<ListItem> => ({
  name: p.name, key: p.key, category: p.category, family: p.family, qty: p.qty, unit: p.unit, amount_text: p.amount_text, note: p.note,
})

/** Units a person picks for a line, as the list stores them; the amount decides singular or plural when shown. */
export const ITEM_UNITS = ['stk', 'g', 'kg', 'ml', 'dl', 'l', 'pakke', 'pose', 'dåse', 'flaske', 'glas', 'bakke', 'bundt', 'rulle', 'net', 'kasse']

const QTY_LIMIT = 100000

export type ItemDraft = { name: string; qty: string; unit: string; note: string }

const cleanNote = (text: string) => text.trim().replace(/\s+/g, ' ').slice(0, NOTE_MAX)

/** What the editor opens with. An amount that is not one number and unit, like "1 pose + 200 g", is shown apart and kept unless a new one is typed. */
export function draftOf(row: Row): ItemDraft & { fixedAmount: string | null } {
  const counted = row.parts.filter((p) => !p.amount_text && p.qty !== null)
  const units = new Set(counted.map((p) => p.unit ?? ''))
  const plain = row.parts.every((p) => !p.amount_text) && units.size <= 1
  return {
    name: row.name,
    qty: plain && counted.length ? formatQty(counted.reduce((n, p) => n + p.qty!, 0)) : '',
    unit: plain && counted.length ? [...units][0] : '',
    note: [...new Set(row.parts.map((p) => p.note).filter((n): n is string => Boolean(n)))].join(' · '),
    fixedAmount: plain ? null : totalOf(row.parts),
  }
}

/** The typed amount: a number, null for none, undefined when it is not a usable amount. */
export function readQty(text: string): number | null | undefined {
  if (!text.trim()) return null
  const n = parseNumber(text)
  return n !== null && n > 0 && n < QTY_LIMIT ? n : undefined
}

/** − from 1 or less leaves no amount; + from none starts at 1. */
export function stepQty(text: string, delta: 1 | -1): string {
  const n = readQty(text)
  if (n === undefined) return text
  if (n === null) return delta > 0 ? '1' : ''
  const next = n + delta
  return next <= 0 ? '' : formatQty(next)
}

/** Unit choices, keeping a unit the line already has even when it is not one of the usual ones. */
export const unitChoices = (current: string) => (current && !ITEM_UNITS.includes(current) ? [...ITEM_UNITS, current] : ITEM_UNITS)

/**
 * The writes that turn the line into the draft. The amount and note go on the first part and the line's other parts
 * lose theirs, so the line shows what was typed rather than a sum with older parts.
 */
export function editPatches(row: Row, draft: ItemDraft, before: ItemDraft, renamed: Partial<ListItem> | null): { id: string; patch: Partial<ListItem> }[] {
  if (!canEdit(row)) return []
  const qty = readQty(draft.qty)
  const amountChanged = qty !== undefined && (draft.qty.trim() !== before.qty || draft.unit !== before.unit)
  const note = cleanNote(draft.note)
  const noteChanged = note !== before.note
  return row.parts.map((p, i) => {
    const patch: Partial<ListItem> = { ...renamed }
    if (amountChanged) Object.assign(patch, i === 0 && qty !== null ? { qty, unit: draft.unit || null, amount_text: null } : { qty: null, unit: null, amount_text: null })
    if (noteChanged) patch.note = i === 0 && note ? note : null
    return { id: p.id, patch }
  }).filter((x) => Object.keys(x.patch).length > 0)
}
