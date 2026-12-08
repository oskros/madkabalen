export type FishLine = { recipe_id: string; raw: string; name: string | null }

// Fillet fish and peeled prawns that Danish supermarkets sell frozen, so a frozen pack does the job of fresh.
const SOLD_FROZEN = new Set([
  'laks', 'torsk', 'torskefilet', 'torskeloins', 'torskehale', 'sej', 'mørksej', 'lyssej', 'alaskasej', 'kuller', 'kullerfilet',
  'rødspætte', 'skrubbefilet', 'pangasius', 'hvilling', 'kulmule', 'kulmulefilet', 'hellefisk', 'rødfisk', 'nilaborre',
  'fiskefilet', 'hvid fisk', 'reje', 'tigerreje', 'tigreje', 'kæmpereje', 'vannameireje', 'kinareje', 'argentinske rejer',
  'skalrejer', 'gambas', 'kammusling',
])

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

export function frozenLine(line: Pick<FishLine, 'name' | 'raw'>, dish: string): boolean {
  return line.name !== null && SOLD_FROZEN.has(line.name) && (SAYS_FROZEN.test(line.raw) || !BOUGHT_CHILLED.test(line.raw)) && !EATEN_RAW.test(dish)
}

/** Fish bought frozen this week: every recipe line asking for it can use a frozen pack. */
export function frozenKeys(lines: FishLine[], dishOf: (recipeId: string) => string): Set<string> {
  const ok = new Map<string, boolean>()
  for (const l of lines) {
    if (!l.name || !SOLD_FROZEN.has(l.name)) continue
    ok.set(l.name, (ok.get(l.name) ?? true) && frozenLine(l, dishOf(l.recipe_id)))
  }
  return new Set([...ok].filter(([, v]) => v).map(([k]) => k))
}

// Raw meat and poultry a household buys in bulk or from a butcher and freezes itself. Cured, smoked and dried meat,
// cold cuts keep for weeks in the fridge, so nobody plans a dinner around thawing them. Bacon is often bought in bulk and frozen.
const KEEPS_CHILLED = /skinke$|salami|pepperoni|chorizo|pancetta|guanciale|bresaola|prosciutto|parma|serrano|mortadella|nduja|ventricina|ventrèche|pastirma|pastrami|roastbeef|rullepølse|spegepølse|pålæg|postej|røget|spæk|sylte|saltkød|hamburgerryg|kassler|lardo|coppa|krydderi|suppe|fedt/

// Smoked, pickled, tinned and dried fish, roe and fish sauces keep or come from a tin, and mussels and oysters are bought live.
const FISH_KEEPS_AS_IS = /røget|karrysild|kryddersild|matjes|saltsild|spegesild|kaviar|caviar|rogn|l[øo][gj]rom|ansjos|dashi|bouillabaisse|paste|tørrede|sardiner|^tun|kippers|pebermakrel|surimi|krabbestang|fiskeboller|fumé|muslinger|vongole|østers/

/** Meat and fish a household may take from its own freezer instead of buying. */
export const isFreezable = (name: string, category: string) =>
  (category === 'meat' && !KEEPS_CHILLED.test(name)) || (category === 'fish' && !FISH_KEEPS_AS_IS.test(name))

export type ThawSource = FishLine & { label?: string | null }

/** What each recipe needs thawed, by its list label: fish the household buys frozen, and meat and fish it takes from its own freezer. */
export function thawNames(lines: ThawSource[], dishOf: (recipeId: string) => string, fish: boolean, freezer: Set<string>): Map<string, string[]> {
  const fishKeys = fish ? frozenKeys(lines, dishOf) : new Set<string>()
  const out = new Map<string, string[]>()
  for (const l of lines) {
    if (!l.name || !(fishKeys.has(l.name) || freezer.has(l.name))) continue
    const label = (l.label ?? l.name).toLowerCase()
    const seen = out.get(l.recipe_id) ?? []
    if (!seen.includes(label)) out.set(l.recipe_id, [...seen, label])
  }
  return out
}
