import { useEffect, useState } from 'react'
import * as api from './api'
import { CATEGORY_ICON } from './CategoryBadge'
import { proteinsOf } from './category'
import { sizedImage } from './image'
import type { Recipe } from './types'
import './dishThumb.css'

type Part = Pick<Recipe, 'is_vegan' | 'is_vegetarian'> & Partial<Pick<Recipe, 'protein_groups' | 'main_protein'>>

/** A dish's photo as a small square, or its category icon when it has none; an ingredient without a recipe (`recipe` null) shows `part`'s icon. */
export function DishThumb({ recipe, part }: { recipe: Recipe | null; part?: Part }) {
  const id = recipe?.id ?? null
  const [src, setSrc] = useState(() => (id ? api.knownImage(id) : null))
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    setFailed(false)
    if (!id) return setSrc(null)
    setSrc(api.knownImage(id))
    if (api.knownImage(id) !== undefined) return
    let live = true
    api.prefetchImages([id]).then(() => live && setSrc(api.knownImage(id) ?? null)).catch(() => {})
    return () => {
      live = false
    }
  }, [id])
  const who = recipe ?? part
  const cat = who ? proteinsOf({ main_protein: null, ...who })[0] : 'other'
  const Icon = CATEGORY_ICON[cat]
  return (
    <span className={`dish-thumb cat-${cat}`} aria-hidden="true">
      {src?.startsWith('https://') && !failed
        ? <img src={sizedImage(src, 240)} alt="" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
        : <Icon />}
    </span>
  )
}
