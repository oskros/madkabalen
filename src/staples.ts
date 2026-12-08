// Basics nearly every kitchen keeps, so a new plan counts them as had; unticking puts one on the list.
export const PANTRY_STAPLES = new Set([
  'salt', 'flagesalt', 'groft salt', 'havsalt', 'peber', 'sort peber', 'hvid peber', 'peberkorn',
  'olie', 'olivenolie', 'rapsolie', 'neutral olie', 'solsikkeolie', 'vegetabilsk olie',
  'smør', 'mel', 'hvedemel', 'sukker', 'rørsukker', 'flormelis',
  'eddike', 'hvidvinseddike', 'rødvinseddike', 'æblecidereddike', 'husholdningseddike', 'balsamico', 'balsamicoeddike',
  'bagepulver', 'natron', 'vand',
])

export function isStaple(item: { key: string }) {
  return PANTRY_STAPLES.has(item.key)
}
