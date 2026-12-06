import type { ComponentType } from 'react'
import { categoryLabel, proteinsOf, type Category } from './category'
import { Drumstick, Fish, Leaf, Pig, Plate, Sprout, Steak } from './icons'
import type { Recipe } from './types'

export const categoryIcon: Record<Category, ComponentType> = {
  pork: Pig, meat: Steak, poultry: Drumstick, fish: Fish, vegetarian: Sprout, vegan: Leaf, other: Plate,
}

export function CategoryBadge({ recipe, extrasOnly = false }: { recipe: Recipe; extrasOnly?: boolean }) {
  const [c, ...others] = proteinsOf(recipe)
  const Icon = categoryIcon[c]
  if (extrasOnly && others.length === 0) return null
  return (
    <span className="cat-badges">
      {!extrasOnly && <span className={`cat-badge cat-${c}`}><Icon />{categoryLabel[c]}</span>}
      {others.map((o) => {
        const Other = categoryIcon[o]
        const label = `Også ${categoryLabel[o].toLowerCase()}`
        return <span key={o} className={`cat-badge cat-extra cat-${o}`} title={label} aria-label={label} role="img"><Other /></span>
      })}
    </span>
  )
}
