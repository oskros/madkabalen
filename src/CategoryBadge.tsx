import type { ComponentType } from 'react'
import { CATEGORY_LABEL, proteinsOf, type Category } from './category'
import { Drumstick, Fish, Leaf, Pig, Plate, Sprout, Steak } from './icons'

export const CATEGORY_ICON: Record<Category, ComponentType> = {
  pork: Pig, meat: Steak, poultry: Drumstick, fish: Fish, vegetarian: Sprout, vegan: Leaf, other: Plate,
}

export function CategoryTile({ cat, className = '' }: { cat: Category; className?: string }) {
  const Icon = CATEGORY_ICON[cat]
  return <span className={`cat-tile cat-${cat}${className ? ` ${className}` : ''}`} aria-hidden="true"><Icon /></span>
}

/** `cats` overrides the recipe's own categories, as for a whole plate. */
export function CategoryBadge({ recipe, cats, extrasOnly = false }: { recipe: Parameters<typeof proteinsOf>[0]; cats?: Category[]; extrasOnly?: boolean }) {
  const [c, ...others] = cats ?? proteinsOf(recipe)
  const Icon = CATEGORY_ICON[c]
  if (extrasOnly && others.length === 0) return null
  return (
    <span className="cat-badges">
      {!extrasOnly && <span className={`cat-badge cat-${c}`}><Icon />{CATEGORY_LABEL[c]}</span>}
      {others.map((o) => {
        const Other = CATEGORY_ICON[o]
        const label = `Også ${CATEGORY_LABEL[o].toLowerCase()}`
        return <span key={o} className={`cat-badge cat-extra cat-${o}`} title={label} aria-label={label} role="img"><Other /></span>
      })}
    </span>
  )
}

/** A badge for a kind of dish that is not about protein, as a course on a festmenu. */
export function KindBadge({ kind, icon: Icon, label }: { kind: 'cheese' | 'dessert'; icon: ComponentType; label: string }) {
  return <span className="cat-badges"><span className={`cat-badge cat-kind cat-${kind}`} role="img" aria-label={label} title={label}><Icon /></span></span>
}
