import { Fragment, useEffect, useState, type ReactNode } from 'react'
import * as api from './api'
import type { Household, RecipeDetail } from './api'
import { CategoryBadge, categoryIcon } from './CategoryBadge'
import { categoryOf, proteinsOf } from './category'
import { splitSteps } from './steps'
import { fixSpelling } from './spelling'
import { Clock, External, Hourglass, Pin, Search, Shuffle } from './icons'
import { ahead, displayName, safeUrl, timeText } from './recipeText'
import { StarRating } from './Stars'
import { isMetaLine, isVariantRecipe, pickServingVariants, recipeServings, sentenceCase, splitAmount } from './grocery'
import { Sheet } from './Sheet'
import { sizedImage } from './image'
import type { Recipe } from './types'
import { isoWeek } from './week'

export function SheetTabs({ main, side, tab, onTab }: { main: Recipe; side: Recipe; tab: 'main' | 'side'; onTab: (t: 'main' | 'side') => void }) {
  return (
    <div className="dish-tabs" role="tablist" aria-label="Retter">
      {([['main', 'Ret', main], ['side', 'Tilbehør', side]] as const).map(([key, label, r]) => {
        const Icon = categoryIcon[categoryOf(r)]
        return (
          <button key={key} role="tab" aria-selected={tab === key} className={`dish-tab cat-${categoryOf(r)}`} onClick={() => onTab(key)}>
            <span className="dish-tab-label"><Icon />{label}</span>
            <span className="dish-tab-name">{displayName(r.name)}</span>
          </button>
        )
      })}
    </div>
  )
}

function DishPhoto({ src, alt }: { src: string; alt: string }) {
  const [state, setState] = useState<'loading' | 'loaded' | 'failed'>('loading')
  if (state === 'failed' || !src.startsWith('https://')) return null
  return (
    <div className={`dish-photo${state === 'loaded' ? ' loaded' : ''}`}>
      <img src={sizedImage(src)} alt={alt} loading="lazy" decoding="async" referrerPolicy="no-referrer" onLoad={() => setState('loaded')} onError={() => setState('failed')} />
    </div>
  )
}

export function RecipeSheet(props: {
  recipe: Recipe
  household: Household
  thaw?: boolean
  browse?: boolean
  ready?: boolean
  editable?: boolean
  kept?: boolean
  onClose: () => void
  onShuffle?: () => void
  shuffleLabel?: string
  onShuffleDay?: () => void
  onKeep?: () => void
  onSearch?: () => void
  onUse?: () => void
  useLabel?: string
  header?: ReactNode
  footer?: ReactNode
  notice?: ReactNode
}) {
  const { recipe } = props
  const [detail, setDetail] = useState<RecipeDetail | null>(null)
  const [rating, setRating] = useState(recipe.rating)
  const [hadIt, setHadIt] = useState(false)
  useEffect(() => {
    setDetail(null)
    setRating(recipe.rating)
    setHadIt(false)
    let live = true
    document.querySelector('.recipe-sheet .sheet-scroll')?.scrollTo({ top: 0 })
    api.recipeDetail(recipe.id).then((d) => live && setDetail(d)).catch(() => {})
    if (props.browse && recipe.rating == null) api.hadInPlan(recipe.id, isoWeek()).then((had) => live && setHadIt(had)).catch(() => {})
    return () => {
      live = false
    }
  }, [recipe.id, recipe.rating])
  const link = safeUrl(recipe.source_url)
  const saveRating = (n: number | null) => {
    setRating(n)
    api.rate(props.household.id, recipe.id, n, null).catch(() => setRating(recipe.rating))
  }
  const lines = detail?.ingredients ? pickServingVariants(detail.ingredients.map((i) => ({ raw: fixSpelling(i.item), group: i.group })), props.household.servings).filter((l) => !isMetaLine(l.raw)) : []
  const isHeading = (raw: string) => /:\s*$/.test(raw) && !/^\d/.test(raw)
  const startsGroup = (n: number) => !!lines[n].group && lines[n].group !== lines[n - 1]?.group
  const headingAt = lines.flatMap((l, n) => (isHeading(l.raw) || startsGroup(n) ? [n] : []))
  const showHeadings = !(headingAt.length === 1 && headingAt[0] === 0)
  const hasAmounts = lines.some((l) => !isHeading(l.raw) && splitAmount(l.raw).amount)
  const servings = detail ? (detail.ingredients && isVariantRecipe(detail.ingredients.map((i) => ({ raw: i.item }))) ? Math.ceil(props.household.servings) : recipeServings(detail.servings)) : null
  return (
    <Sheet onClose={props.onClose} label={recipe.name} className="recipe-sheet">
      {props.header}
      <div className="sheet-head">
        {detail?.id === recipe.id && detail.image_url && <DishPhoto key={detail.image_url} src={detail.image_url} alt={displayName(recipe.name)} />}
        <div className="sheet-head-text">
          {props.header ? (
            proteinsOf(recipe).length > 1 && <div className="sheet-badges"><CategoryBadge recipe={recipe} extrasOnly /></div>
          ) : (
            <div className="sheet-badges"><CategoryBadge recipe={recipe} /></div>
          )}
          <h2>{displayName(recipe.name)}</h2>
          <div className="recipe-meta">
            {timeText(recipe) && <span><Clock />{timeText(recipe)}</span>}
            {detail?.id === recipe.id && detail.pre_prep_minutes ? <span className="prep-meta"><Hourglass />{ahead(detail.pre_prep_minutes)}</span> : null}
            {servings && <span>Til {servings} personer</span>}
            {link && <a href={link.href} target="_blank" rel="noreferrer"><External />{link.hostname.replace(/^www\./, '')}</a>}
            {recipe.season_hits?.length > 0 && <span className="season">{recipe.season_hits.join(', ')} i sæson</span>}
          </div>
          {props.notice}

          {(props.onUse || props.editable) && (
            <div className="recipe-actions">
              {props.onUse && <button className="btn small primary" onClick={props.onUse}>{props.useLabel}</button>}
              {props.editable && (
                <>
                  <button className="btn small" onClick={props.onKeep} aria-pressed={props.kept}><Pin />{props.kept ? 'Behold ikke' : 'Behold'}</button>
                  <button className="btn small" onClick={props.onShuffle} disabled={props.kept}><Shuffle />{props.shuffleLabel ?? 'Nyt forslag'}</button>
                  {props.onShuffleDay && <button className="btn small" onClick={props.onShuffleDay} disabled={props.kept}><Shuffle />Hele dagen</button>}
                  <button className="btn small" onClick={props.onSearch}><Search />Find selv</button>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {(props.ready || (props.browse && (recipe.rating != null || hadIt))) && (
        <div className="recipe-rating">
          <span className="field-label">Hvad syntes I?</span>
          <StarRating value={rating} onChange={saveRating} label="Hvad syntes I?" />
        </div>
      )}

      {!detail && <p className="hint">Henter opskrift…</p>}
      {detail && (
        <div className="recipe-body">
          {lines.length > 0 && (
            <section className="ing">
              <h3>Ingredienser</h3>
              <table className={hasAmounts ? undefined : 'no-amounts'}>
                <tbody>
                  {lines.map((l, n) => {
                    const heading = (text: string) => <tr className="ing-group"><th colSpan={hasAmounts ? 2 : 1}>{text}</th></tr>
                    if (isHeading(l.raw)) return showHeadings ? <Fragment key={n}>{heading(sentenceCase(l.raw.replace(/:\s*$/, '')))}</Fragment> : null
                    const { amount, item } = splitAmount(l.raw)
                    return (
                      <Fragment key={n}>
                        {showHeadings && startsGroup(n) && heading(sentenceCase(l.group!))}
                        {hasAmounts
                          ? <tr><td className="amt">{amount}</td><td className="item">{item}</td></tr>
                          : <tr><td className="item">{l.raw.trim()}</td></tr>}
                      </Fragment>
                    )
                  })}
                </tbody>
              </table>
            </section>
          )}
          {((detail.instructions && detail.instructions.length > 0) || detail.pre_prep_note || props.thaw) && (
            <section className="method">
              <h3>Sådan gør du</h3>
              {props.thaw && (
                <div className="pre-prep"><Hourglass /><div><strong>Natten over</strong><p>Læg fisken i køleskabet til optøning.</p></div></div>
              )}
              {detail.pre_prep_minutes && detail.pre_prep_note ? (
                <div className="pre-prep"><Hourglass /><div><strong>{ahead(detail.pre_prep_minutes)}</strong><p>{detail.pre_prep_note}</p></div></div>
              ) : null}
              <ol className="steps">
                {splitSteps((detail.instructions ?? []).map(fixSpelling)).map((step, n) => <li key={n}><span className="step-num">{n + 1}</span><p>{step}</p></li>)}
              </ol>
              {props.footer}
            </section>
          )}
        </div>
      )}
    </Sheet>
  )
}
