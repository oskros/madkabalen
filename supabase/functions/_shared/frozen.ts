import type { Facts } from './listKey.ts'

/** `sold_frozen`: fillet fish or peeled prawns Danish supermarkets sell frozen, so a frozen pack does the job of fresh. */
export type FishLine = { recipe_id: string; raw: string; name: string | null; sold_frozen?: boolean }

// Smoked, cured or tinned fish, whole fish, and fish the recipe wants fresh or with skin to crisp are bought chilled.
const BOUGHT_CHILLED = new RegExp(`røg|gravad|graved|gravet|gravlaks|rimmet|saltet|dåse|sushi|sashimi|med skind|${word('lage|glas|hele?|frisk(e|t|pillet|pillede|fanget|fangede)?')}`, 'i')
// A recipe that already offers frozen fish can take it.
const SAYS_FROZEN = /frost|frossen|frosne|frosset|optø/i

// Fish eaten raw has to be bought fresh.
const FISH_WORD = '(laks|torsk|tun|fisk|rej|kammusling|hellefisk|ørred|sej|kuller)'
const EATEN_RAW = new RegExp(
  `sushi|sashimi|ceviche|carpaccio|poke|poké|crudo|tiradito|gravad|graved|gravet|gravlaks|rimmet|råmarineret|${FISH_WORD}[a-zæøå-]*\\s*tar?tare?(?!sauce|sovs)|tar?tare? af ${FISH_WORD}`,
  'i',
)

function word(alternatives: string) {
  return `(?<![a-zæøå])(${alternatives})(?![a-zæøå])`
}

export const FROZEN_SUFFIX = ', frost'
export const isFrozenName = (name: string) => name.endsWith(FROZEN_SUFFIX)

export function frozenLine(line: Pick<FishLine, 'name' | 'raw' | 'sold_frozen'>, dish: string): boolean {
  return line.name !== null && Boolean(line.sold_frozen) && (SAYS_FROZEN.test(line.raw) || !BOUGHT_CHILLED.test(line.raw)) && !EATEN_RAW.test(dish)
}

/** Fish bought frozen this week: every recipe line asking for it can use a frozen pack. */
export function frozenKeys(lines: FishLine[], dishOf: (recipeId: string) => string): Set<string> {
  const ok = new Map<string, boolean>()
  for (const l of lines) {
    if (!l.name || !l.sold_frozen) continue
    ok.set(l.name, (ok.get(l.name) ?? true) && frozenLine(l, dishOf(l.recipe_id)))
  }
  return new Set([...ok].filter(([, v]) => v).map(([k]) => k))
}

/** Meat and fish a household may take from its own freezer instead of buying: raw meat and poultry it buys in bulk or
 * from a butcher and freezes itself, bacon and sausages although shops shelve them chilled, and fish, except what keeps
 * in the fridge or a tin or is bought live. */
export const isFreezable = (facts: Facts, category: string) => {
  const kind = facts?.kind ?? category
  return (kind === 'meat' || kind === 'fish') && !facts?.keeps_chilled
}

/** `thaw`: the recipe asks for the line's meat or fish frozen and thawed (recipe_line_thaw), whoever buys it. */
export type ThawSource = FishLine & { label?: string | null; thaw?: boolean }

/** What each recipe needs thawed, by its list label: what the recipe itself wants thawed, fish the household buys frozen, and meat and fish it takes from its own freezer. */
export function thawNames(lines: ThawSource[], dishOf: (recipeId: string) => string, fish: boolean, freezer: Set<string>): Map<string, string[]> {
  const fishKeys = fish ? frozenKeys(lines, dishOf) : new Set<string>()
  const out = new Map<string, string[]>()
  for (const l of lines) {
    if (!l.name || !(l.thaw || fishKeys.has(l.name) || freezer.has(l.name))) continue
    const label = (l.label ?? l.name).toLowerCase()
    const seen = out.get(l.recipe_id) ?? []
    if (!seen.includes(label)) out.set(l.recipe_id, [...seen, label])
  }
  return out
}
