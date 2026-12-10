import type { Recipe } from './types'
import type { Diet } from '../supabase/functions/_shared/diet'

export type Category = 'pork' | 'meat' | 'poultry' | 'fish' | 'vegetarian' | 'vegan' | 'other'

export const CATEGORY_LABEL: Record<Category, string> = {
  pork: 'Gris',
  meat: 'Kød',
  poultry: 'Fjerkræ',
  fish: 'Fisk',
  vegetarian: 'Vegetar',
  vegan: 'Vegansk',
  other: 'Ret',
}

const RULES: [Category, RegExp][] = [
  ['fish', /laks|torsk|kuller|rødspætte|sej|reje|kulmule|tun|lange|fisk|skærising|muslin|hummer|krabbe|sild|makrel|ørred|hellefisk|helleflynder|blæksprutte|kammusling|rogn|ansjos|pighvar|havtaske|søtunge|skrubbe|multe|havbars|brasen|caviar|kaviar|østers/],
  ['poultry', /kylling|kalkun|\band\b|andebryst|andelår|andesteg|høne|perlehøne|fasan|due|gås/],
  ['pork', /gris|svin|bacon|skinke|kotelet|chorizo|pølse|flæsk|ribben|salami|pancetta|medister|mørbrad|nakkefilet|spareribs|guanciale/],
  ['meat', /okse|kalv|lam|vildt|hjort|krondyr|rådyr|dådyr|vildsvin|bøf|entrecote|culotte|tykkam|hakket|kød|steak|ribeye|gede|kanin|hare/],
]

// Cured pork and sausage usually flavour a dish rather than carry it.
const ACCENT = /bacon|pancetta|guanciale|chorizo|skinke|salami|ansjos/

const IGNORE = /bouillon|fond|sky\b|fedt$/

const MAIN_CATEGORY: Record<NonNullable<Recipe['main_protein']>, Category | undefined> = {
  pork: 'pork',
  red_meat: 'meat',
  poultry: 'poultry',
  fish: 'fish',
  plant: undefined,
  none: undefined,
}

function categoryOfName(name: string): Category | null {
  return RULES.find(([, rx]) => rx.test(name))?.[0] ?? null
}

function proteinScores(r: Recipe): Map<Category, number> {
  const title = r.name.toLowerCase()
  const heroes = new Set((r.heroes ?? []).map((h) => h.toLowerCase()))
  const score = new Map<Category, number>()
  for (const p of r.proteins ?? []) {
    const name = p.toLowerCase()
    if (IGNORE.test(name)) continue
    const cat = categoryOfName(name)
    if (!cat) continue
    let s = ACCENT.test(name) ? 0.5 : 1
    if (heroes.has(name)) s *= 2
    if (title.includes(name)) s *= 4
    score.set(cat, (score.get(cat) ?? 0) + s)
  }
  return score
}

export function proteinsOf(r: Recipe): Category[] {
  if (r.is_vegan) return ['vegan']
  if (r.is_vegetarian) return ['vegetarian']
  const score = proteinScores(r)
  const main = r.main_protein ? MAIN_CATEGORY[r.main_protein] : undefined
  const order = RULES.map(([cat]) => cat)
  const ranked = [...score.keys()].sort((x, y) => score.get(y)! - score.get(x)! || order.indexOf(x) - order.indexOf(y))
  if (main) return [main, ...ranked.filter((c) => c !== main)]
  if (ranked.length === 0) return [categoryOfName(r.name.toLowerCase()) ?? 'other']
  return ranked
}

export function categoryOf(r: Recipe): Category {
  return proteinsOf(r)[0]
}

const DIET_CATEGORIES: Record<Diet, Category[]> = { veg: ['vegetarian', 'vegan'], vegan: ['vegan'], pesc: ['fish'] }

export function dietDiffers(diet: Diet | undefined, category: Category): boolean {
  return diet !== undefined && !DIET_CATEGORIES[diet].includes(category)
}
