import { Fragment, useEffect, useState, type ReactNode, type SyntheticEvent } from 'react'
import * as api from './api'
import type { Household, RecipeDetail } from './api'
import { CategoryBadge, CATEGORY_ICON } from './CategoryBadge'
import { categoryOf, proteinsOf } from './category'
import { splitSteps } from './steps'
import { fixSpelling } from './spelling'
import { ChefHat, Clock, External, Hourglass, Pin, Plate, Search, Shuffle, Sprout } from './icons'
import { useKeepScreenOn, wakeLockSupported } from './wakeLock'
import { askClaude, clearOpenRecipe, setOpenRecipe } from './chatBus'
import { ahead, displayName, safeUrl, timeText } from './recipeText'
import { listText } from './text'
import { RecipeReviews } from './RecipeReviews'
import { isMetaLine, isVariantRecipe, pickServingVariants, recipeServings, sentenceCase, splitAmount } from './grocery'
import { Sheet } from './Sheet'
import { fillsSharply, isPortrait, sizedImage } from './image'
import type { Recipe } from './types'
import { useChatOff } from './chatPref'

export function SheetTabs({ main, side, tab, onTab }: { main: Recipe; side: Recipe; tab: 'main' | 'side'; onTab: (t: 'main' | 'side') => void }) {
  return (
    <div className="dish-tabs" role="tablist" aria-label="Retter">
      {([['main', 'Ret', main], ['side', 'Tilbehør', side]] as const).map(([key, label, r]) => {
        const Icon = CATEGORY_ICON[categoryOf(r)]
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

export function usePrefetchImages(ids: string[]) {
  const key = [...ids].sort().join(',')
  useEffect(() => {
    if (key) api.prefetchImages(key.split(',')).catch(() => {})
  }, [key])
}

const portraits = new Map<string, boolean>()

function DishPhoto({ src, alt }: { src: string; alt: string }) {
  const [state, setState] = useState<'loading' | 'sharp' | 'small' | 'failed'>('loading')
  const [portrait, setPortrait] = useState(() => portraits.get(src) ?? false)
  if (state === 'failed' || !src.startsWith('https://')) return null
  const sized = sizedImage(src, 1600)
  const onLoad = (e: SyntheticEvent<HTMLImageElement>) => {
    const img = e.currentTarget
    const natural = { width: img.naturalWidth, height: img.naturalHeight }
    const box = img.parentElement!.getBoundingClientRect()
    portraits.set(src, isPortrait(natural))
    setPortrait(isPortrait(natural))
    setState(fillsSharply(natural, box, window.devicePixelRatio) ? 'sharp' : 'small')
  }
  return (
    <div className={`dish-photo ${state}${portrait ? ' portrait' : ''}`}>
      <div className="dish-photo-layers">
        {state === 'small' && <img className="dish-photo-fill" src={sized} alt="" aria-hidden="true" referrerPolicy="no-referrer" />}
        <img className="dish-photo-img" src={sized} alt={alt} decoding="async" referrerPolicy="no-referrer" onLoad={onLoad} onError={() => setState('failed')} />
      </div>
    </div>
  )
}

export function RecipeSheet(props: {
  recipe: Recipe
  household: Household
  thaw?: string[]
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
  dayActions?: ReactNode
}) {
  const { recipe } = props
  const [detail, setDetail] = useState<RecipeDetail | null>(null)
  useEffect(() => {
    setDetail(null)
    let live = true
    document.querySelector('.recipe-sheet .sheet-scroll')?.scrollTo({ top: 0 })
    api.recipeDetail(recipe.id).then((d) => live && setDetail(d)).catch(() => {})
    return () => {
      live = false
    }
  }, [recipe.id])
  useEffect(() => {
    setOpenRecipe({ id: recipe.id, name: recipe.name })
    return () => clearOpenRecipe(recipe.id)
  }, [recipe.id, recipe.name])
  const chatOff = useChatOff()
  const ask = props.household.llm_enabled && !chatOff
  const [awake, setAwake] = useKeepScreenOn()
  const wake = wakeLockSupported()
  const image = detail?.id === recipe.id ? detail.image_url : api.knownImage(recipe.id)
  const link = safeUrl(recipe.source_url)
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
      <div className="recipe-main">
        {image && <DishPhoto key={image} src={image} alt={displayName(recipe.name)} />}
        <div className="recipe-text">
          <div className="sheet-head">
            {props.header ? (
              proteinsOf(recipe).length > 1 && <div className="sheet-badges"><CategoryBadge recipe={recipe} extrasOnly /></div>
            ) : (
              <div className="sheet-badges"><CategoryBadge recipe={recipe} /></div>
            )}
            <h2>{displayName(recipe.name)}</h2>
            <div className="recipe-meta">
              {timeText(recipe) && <span><Clock />{timeText(recipe)}</span>}
              {detail?.id === recipe.id && detail.pre_prep_minutes ? <span className="prep-meta"><Hourglass />{ahead(detail.pre_prep_minutes)}</span> : null}
              {servings && <span><Plate />Til {servings} personer</span>}
              {link && (recipe.source_dead
                ? <span>{link.hostname.replace(/^www\./, '')}</span>
                : <a href={link.href} target="_blank" rel="noreferrer"><External />{link.hostname.replace(/^www\./, '')}</a>)}
              {recipe.season_hits?.length > 0 && <span className="season"><Sprout />{recipe.season_hits.join(', ')} i sæson</span>}
            </div>
            {props.notice}

            {(props.onUse || props.editable || ask || wake) && (
              <div className="recipe-actions">
                {props.onUse && <button className="btn small primary" onClick={props.onUse}>{props.useLabel}</button>}
                {props.editable && (
                  <>
                    <button className="btn small" onClick={props.onKeep} aria-pressed={props.kept}><Pin />{props.kept ? 'Behold ikke' : 'Behold'}</button>
                    <button className="btn small" onClick={props.onShuffle} disabled={props.kept}><Shuffle />{props.shuffleLabel}</button>
                    {props.onShuffleDay && <button className="btn small" onClick={props.onShuffleDay} disabled={props.kept}><Shuffle />Hele dagen</button>}
                    <button className="btn small" onClick={props.onSearch}><Search />Find selv</button>
                  </>
                )}
                {(ask || wake) && (
                  <div className="ask-group">
                    {ask && <button className="btn small ask-claude" onClick={askClaude}><ChefHat />Spørg Sous</button>}
                    {wake && (
                      <label className="wake-toggle">
                        <span>Hold skærmen tændt</span>
                        <input type="checkbox" role="switch" className="switch" checked={awake} onChange={(e) => setAwake(e.target.checked)} />
                      </label>
                    )}
                  </div>
                )}
              </div>
            )}
            {props.dayActions && <div className="recipe-actions day-moves">{props.dayActions}</div>}
          </div>

          {!detail && (
            <div className="recipe-skel" role="status" aria-label="Henter opskrift">
              {[62, 48, 70, 40, 56, 66, 44].map((w, i) => <span key={i} style={{ width: `${w}%` }} />)}
            </div>
          )}
          {detail && (
            <div className="recipe-body">
              {props.thaw?.length ? (
                <div className="pre-prep"><Hourglass /><div><strong>Natten over</strong><p>Tø {listText(props.thaw)} op i køleskabet.</p></div></div>
              ) : null}
              {detail.pre_prep_minutes && detail.pre_prep_note ? (
                <div className="pre-prep"><Hourglass /><div><strong>{ahead(detail.pre_prep_minutes)}</strong><p>{detail.pre_prep_note}</p></div></div>
              ) : null}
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
              {detail.instructions && detail.instructions.length > 0 && (
                <section className="method">
                  <h3>Fremgangsmåde</h3>
                  <ol className="steps">
                    {splitSteps((detail.instructions ?? []).map(fixSpelling)).map((step, n) => <li key={n}><span className="step-num">{n + 1}</span><p>{step}</p></li>)}
                  </ol>
                  {props.footer}
                </section>
              )}
              <RecipeReviews recipe={recipe} ready={props.ready} browse={props.browse} />
            </div>
          )}
        </div>
      </div>
    </Sheet>
  )
}
