export type FishLine = { recipe_id: string; raw: string; name: string | null }

// Fillet fish and peeled prawns that Danish supermarkets sell frozen, so a frozen pack does the job of fresh.
const soldFrozen = new Set([
  'laks', 'torsk', 'torskefilet', 'torskeloins', 'torskehale', 'sej', 'mørksej', 'lyssej', 'alaskasej', 'kuller', 'kullerfilet',
  'rødspætte', 'skrubbefilet', 'pangasius', 'hvilling', 'kulmule', 'kulmulefilet', 'hellefisk', 'rødfisk', 'nilaborre',
  'fiskefilet', 'hvid fisk', 'reje', 'tigerreje', 'tigreje', 'kæmpereje', 'vannameireje', 'kinareje', 'argentinske rejer',
  'skalrejer', 'gambas', 'kammusling',
])

// Smoked, cured or tinned fish, whole fish, and fish the recipe wants fresh or with skin to crisp are bought chilled.
const boughtChilled = new RegExp(`røg|gravad|graved|gravet|gravlaks|rimmet|saltet|dåse|sushi|sashimi|med skind|${word('lage|glas|hele?|frisk(e|t|pillet|pillede|fanget|fangede)?')}`, 'i')
// A recipe that already offers frozen fish can take it.
const saysFrozen = /frost|frossen|frosne|frosset|optø/i

// Fish eaten raw has to be bought fresh.
const fishWord = '(laks|torsk|tun|fisk|rej|kammusling|hellefisk|ørred|sej|kuller)'
const eatenRaw = new RegExp(
  `sushi|sashimi|ceviche|carpaccio|poke|poké|crudo|tiradito|gravad|graved|gravet|gravlaks|rimmet|råmarineret|${fishWord}[a-zæøå-]*\\s*tar?tare?(?!sauce|sovs)|tar?tare? af ${fishWord}`,
  'i',
)

function word(alternatives: string) {
  return `(?<![a-zæøå])(${alternatives})(?![a-zæøå])`
}

export const frozenSuffix = ', frost'
export const isFrozenName = (name: string) => name.endsWith(frozenSuffix)

export function frozenLine(line: Pick<FishLine, 'name' | 'raw'>, dish: string): boolean {
  return line.name !== null && soldFrozen.has(line.name) && (saysFrozen.test(line.raw) || !boughtChilled.test(line.raw)) && !eatenRaw.test(dish)
}

/** Fish bought frozen this week: every recipe line asking for it can use a frozen pack. */
export function frozenKeys(lines: FishLine[], dishOf: (recipeId: string) => string): Set<string> {
  const ok = new Map<string, boolean>()
  for (const l of lines) {
    if (!l.name || !soldFrozen.has(l.name)) continue
    ok.set(l.name, (ok.get(l.name) ?? true) && frozenLine(l, dishOf(l.recipe_id)))
  }
  return new Set([...ok].filter(([, v]) => v).map(([k]) => k))
}

export function thawRecipes(lines: FishLine[], keys: Set<string>): Set<string> {
  return new Set(lines.filter((l) => l.name && keys.has(l.name)).map((l) => l.recipe_id))
}
