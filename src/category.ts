import type { Recipe } from './types'

export type Category = 'pork' | 'meat' | 'poultry' | 'fish' | 'vegetarian' | 'vegan' | 'other'

export const categoryLabel: Record<Category, string> = {
  pork: 'Gris',
  meat: 'Kød',
  poultry: 'Fjerkræ',
  fish: 'Fisk',
  vegetarian: 'Vegetar',
  vegan: 'Vegansk',
  other: 'Ret',
}

const rules: [Category, RegExp][] = [
  ['poultry', /kylling|kalkun|\band\b|andebryst|andelår|høne|perlehøne|fasan|due|gås/],
  ['pork', /gris|svin|bacon|skinke|kotelet|chorizo|pølse|flæsk|ribben|salami|pancetta|medister|mørbrad|nakkefilet|spareribs|guanciale|leverpostej/],
  ['fish', /laks|torsk|kuller|rødspætte|sej|reje|kulmule|tun|lange|fisk|skærising|muslin|hummer|krabbe|sild|makrel|ørred|hellefisk|helleflynder|blæksprutte|kammusling|rogn|ansjos|pighvar|havtaske|søtunge|skrubbe|multe|havbars|brasen|caviar|kaviar|østers|tigerrej/],
  ['meat', /okse|kalv|lam|vildt|hjort|krondyr|rådyr|dådyr|vildsvin|bøf|entrecote|culotte|tykkam|mørbrad|hakket|kød|steak|ribeye|tenderloin|gede|kanin|hare/],
]

const ignore = /bouillon|fond|sky\b|fedt$/

export function categoryOf(r: Recipe): Category {
  if (r.is_vegan) return 'vegan'
  if (r.is_vegetarian) return 'vegetarian'
  const counts = new Map<Category, number>()
  for (const p of r.proteins ?? []) {
    const name = p.toLowerCase()
    if (ignore.test(name)) continue
    const hit = rules.find(([, rx]) => rx.test(name))
    if (hit) counts.set(hit[0], (counts.get(hit[0]) ?? 0) + 1)
  }
  let best: Category = 'other'
  let n = 0
  for (const [cat] of rules) {
    const c = counts.get(cat) ?? 0
    if (c > n) {
      best = cat
      n = c
    }
  }
  return best
}
