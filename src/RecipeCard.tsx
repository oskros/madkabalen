import { categoryLabel, proteinsOf } from './category'
import { mealLabel } from './exploreFilters'
import { Hourglass } from './icons'
import { displayName, host, minutesText, prePrepText } from './recipeText'
import { Star } from './Stars'
import type { Recipe } from './types'

export function RecipeCard({ recipe: r, showType, onOpen }: { recipe: Recipe; showType: boolean; onOpen: (r: Recipe) => void }) {
  const prep = prePrepText(r.pre_prep_minutes)
  const proteins = proteinsOf(r)
  return (
    <button className={`rcard cat-${proteins[0]}`} onClick={() => onOpen(r)}>
      <span className="rcard-name">{displayName(r.name)}</span>
      <span className="rcard-meta">
        {showType && r.meal_type && <span>{mealLabel[r.meal_type] ?? r.meal_type}</span>}
        <span className="rcard-protein">
          {proteins.map((c, i) => <span key={c} className={`rcard-dot cat-${c}`} {...(i > 0 && { role: 'img', 'aria-label': `Også ${categoryLabel[c].toLowerCase()}`, title: `Også ${categoryLabel[c].toLowerCase()}` })} />)}
          {categoryLabel[proteins[0]]}
        </span>
        <span className="rcard-time">
          {prep && <span className="rcard-prep" role="img" title={prep} aria-label={prep}><Hourglass /></span>}
          {minutesText(r.active_minutes) ?? 'Tid ukendt'}
        </span>
        {host(r.source_url) && <span className="rcard-source">{host(r.source_url)}</span>}
        {r.rating != null && (
          <span className="rcard-rating" role="img" aria-label={`${r.rating} af 5 stjerner`}><Star on />{r.rating}</span>
        )}
      </span>
    </button>
  )
}
