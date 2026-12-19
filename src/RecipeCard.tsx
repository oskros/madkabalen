import { CategoryTile } from './CategoryBadge'
import { CATEGORY_LABEL, proteinsOf } from './category'
import { MEAL_LABEL } from './exploreFilters'
import { PrepChip } from './PrepChip'
import { ahead, displayName, host, leadOf, minutes, prePrepText, totalMinutes } from './recipeText'
import { Star } from './Stars'
import type { Recipe } from './types'

/** `status` names where a household's own recipe stands; `draft` gives it the dashed edge of something not yet done. */
export function RecipeCard({ recipe: r, showType, onOpen, status, draft = false }: { recipe: Recipe; showType: boolean; onOpen: (r: Recipe) => void; status?: { label: string } | null; draft?: boolean }) {
  const lead = leadOf({ ...r, cook: r.active_minutes ? totalMinutes(r) : 0 })
  const prep = lead && { kind: lead.made ? 'made' as const : 'prep' as const, label: ahead(lead.wait, lead.cook, lead.made), text: prePrepText(lead)! }
  const proteins = proteinsOf(r)
  const source = host(r.source_url)
  return (
    <button className={`recipe-card cat-${proteins[0]}${draft ? ' draft' : ''}`} onClick={() => onOpen(r)}>
      <span className="recipe-card-top">
        <CategoryTile cat={proteins[0]} />
        {status && <span className="recipe-card-status">{status.label}</span>}
        {prep && <PrepChip prep={prep} />}
        {r.rating != null && (
          <span className="recipe-card-rating" role="img" aria-label={`${r.rating} af 5 stjerner`}><Star on />{r.rating}</span>
        )}
      </span>
      <span className="recipe-card-name">{displayName(r.name)}</span>
      <span className="recipe-card-meta">
        <span className="recipe-card-facts">
          {showType && r.meal_type && <span>{MEAL_LABEL[r.meal_type] ?? r.meal_type}</span>}
          <span className="recipe-card-protein">
            {CATEGORY_LABEL[proteins[0]]}
            {proteins.slice(1).map((c) => <span key={c} className={`recipe-card-dot cat-${c}`} role="img" aria-label={`Også ${CATEGORY_LABEL[c].toLowerCase()}`} title={`Også ${CATEGORY_LABEL[c].toLowerCase()}`} />)}
          </span>
          <span className="recipe-card-time">{minutes(r) ?? 'Tid ukendt'}</span>
        </span>
        {source && <span className="recipe-card-source">{source}</span>}
      </span>
    </button>
  )
}
