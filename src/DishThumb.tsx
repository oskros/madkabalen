import { useEffect, useState } from 'react'
import * as api from './api'
import { CATEGORY_ICON } from './CategoryBadge'
import { categoryOf } from './category'
import { sizedImage } from './image'
import type { Recipe } from './types'
import './dishThumb.css'

/** A dish's photo as a small square, or its category icon when it has none. */
export function DishThumb({ recipe }: { recipe: Recipe }) {
  const [src, setSrc] = useState(() => api.knownImage(recipe.id))
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    setSrc(api.knownImage(recipe.id))
    setFailed(false)
    if (api.knownImage(recipe.id) !== undefined) return
    let live = true
    api.prefetchImages([recipe.id]).then(() => live && setSrc(api.knownImage(recipe.id) ?? null)).catch(() => {})
    return () => {
      live = false
    }
  }, [recipe.id])
  const Icon = CATEGORY_ICON[categoryOf(recipe)]
  return (
    <span className={`dish-thumb cat-${categoryOf(recipe)}`} aria-hidden="true">
      {src?.startsWith('https://') && !failed
        ? <img src={sizedImage(src, 240)} alt="" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
        : <Icon />}
    </span>
  )
}
