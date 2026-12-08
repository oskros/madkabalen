import { CATEGORY_LABEL, proteinsOf } from './category'
import { MEAL_LABEL } from './exploreFilters'
import { Hourglass } from './icons'
import { displayName, host, minutes, prePrepText } from './recipeText'
import { Star } from './Stars'
import type { Recipe } from './types'

export function RecipeCard({ recipe: r, showType, onOpen }: { recipe: Recipe; showType: boolean; onOpen: (r: Recipe) => void }) {
  const prep = prePrepText(r.pre_prep_minutes)
  const proteins = proteinsOf(r)
  return (
    <button className={`recipe-card cat-${proteins[0]}`} onClick={() => onOpen(r)}>
      <span className="recipe-card-name">{displayName(r.name)}</span>
      <span className="recipe-card-meta">
        {showType && r.meal_type && <span>{MEAL_LABEL[r.meal_type] ?? r.meal_type}</span>}
        <span className="recipe-card-protein">
          {proteins.map((c, i) => <span key={c} className={`recipe-card-dot cat-${c}`} {...(i > 0 && { role: 'img', 'aria-label': `Også ${CATEGORY_LABEL[c].toLowerCase()}`, title: `Også ${CATEGORY_LABEL[c].toLowerCase()}` })} />)}
          {CATEGORY_LABEL[proteins[0]]}
        </span>
        <span className="recipe-card-time">
          {prep && <span className="recipe-card-prep" role="img" title={prep} aria-label={prep}><Hourglass /></span>}
          {minutes(r) ?? 'Tid ukendt'}
        </span>
        {host(r.source_url) && <span className="recipe-card-source">{host(r.source_url)}</span>}
        {r.rating != null && (
          <span className="recipe-card-rating" role="img" aria-label={`${r.rating} af 5 stjerner`}><Star on />{r.rating}</span>
        )}
      </span>
    </button>
  )
}
