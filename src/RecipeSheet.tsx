import { Fragment, useEffect, useRef, useState, type CSSProperties, type ReactNode, type SyntheticEvent } from 'react'
import * as api from './api'
import type { Household, RecipeDetail } from './api'
import { CategoryBadge, CATEGORY_ICON } from './CategoryBadge'
import { categoryOf, proteinsOf } from './category'
import { splitSteps } from './steps'
import { fixSpelling } from './spelling'
import { ChefHat, Clock, External, Hourglass, Phone, Pin, Plate, Search, Shuffle, Sprout } from './icons'
import { useKeepScreenOn, wakeLockSupported } from './wakeLock'
import { askClaude, clearOpenRecipe, setOpenRecipe } from './chatBus'
import { ahead, displayName, prePrepText, safeUrl, timeText } from './recipeText'
import { PrepChip } from './PrepChip'
import { listText } from './text'
import { RecipeReviews } from './RecipeReviews'
import { isMetaLine, isVariantRecipe, pickServingVariants, recipeServings, sentenceCase, splitAmount } from './grocery'
import { Sheet } from './Sheet'
import { fillsSharply, isPortrait, photoFrame, sizedImage } from './image'
import { WIDE_QUERY } from './media'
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

type Natural = { width: number; height: number }
type PhotoShape = { natural: Natural; portrait: boolean; frame: number | null; cover: boolean }

const shapes = new Map<string, PhotoShape>()
const PHOTO_VH = 0.55

function photoShape(natural: Natural, frame: HTMLElement): PhotoShape {
  const dpr = window.devicePixelRatio
  const box = frame.getBoundingClientRect()
  if (window.matchMedia(WIDE_QUERY).matches) return { natural, portrait: isPortrait(natural), frame: null, cover: fillsSharply(natural, box, dpr) }
  const maxHeight = window.innerHeight * PHOTO_VH
  const { ratio, cover } = photoFrame(natural, box.width, maxHeight)
  const shown = { width: box.width, height: Math.min(box.width / ratio, maxHeight) }
  return { natural, portrait: false, frame: ratio, cover: cover && fillsSharply(natural, shown, dpr) }
}

function DishPhoto({ src, alt, credit }: { src: string; alt: string; credit: { host: string; href: string | null } | null }) {
  const [shape, setShape] = useState<PhotoShape | null>(null)
  const [failed, setFailed] = useState(false)
  const frame = useRef<HTMLDivElement>(null)
  if (failed || !src.startsWith('https://')) return null
  const sized = sizedImage(src, 1600)
  const onLoad = (e: SyntheticEvent<HTMLImageElement>) => {
    const img = e.currentTarget
    const s = photoShape({ width: img.naturalWidth, height: img.naturalHeight }, frame.current!)
    shapes.set(src, s)
    setShape(s)
  }
  const known = shape ?? shapes.get(src)
  const style = known
    ? ({
        '--photo-ratio': known.natural.width / known.natural.height,
        '--photo-w': `${known.natural.width / Math.min(Math.max(window.devicePixelRatio, 1), 2)}px`,
        ...(known.frame && { '--frame-ratio': known.frame }),
      } as CSSProperties)
    : undefined
  const fit = shape ? (shape.cover ? ' cover' : ' contain') : ''
  return (
    <div ref={frame} className={`dish-photo${fit}${known?.portrait ? ' portrait' : ''}`} style={style}>
      {shape && !shape.cover && !shape.portrait && <img className="dish-photo-fill" src={sized} alt="" aria-hidden="true" referrerPolicy="no-referrer" />}
      <div className="dish-photo-fit">
        <img className="dish-photo-img" src={sized} alt={alt} decoding="async" referrerPolicy="no-referrer" onLoad={onLoad} onError={() => setFailed(true)} />
        {credit && (credit.href
          ? <a className="photo-credit" href={credit.href} target="_blank" rel="noreferrer">Foto: {credit.host}</a>
          : <span className="photo-credit">Foto: {credit.host}</span>)}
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
  const host = link?.hostname.replace(/^www\./, '') ?? ''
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
        {image && <DishPhoto key={image} src={image} alt={displayName(recipe.name)} credit={link && { host, href: recipe.source_dead ? null : link.href }} />}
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
              {detail?.id === recipe.id && detail.pre_prep_minutes ? <PrepChip prep={{ label: ahead(detail.pre_prep_minutes), text: prePrepText(detail.pre_prep_minutes)! }} /> : null}
              {servings && <span><Plate />Til {servings} personer</span>}
              {link && (recipe.source_dead
                ? <span>{host}</span>
                : <a href={link.href} target="_blank" rel="noreferrer"><External />{host}</a>)}
              {recipe.season_hits?.length > 0 && <span className="season"><Sprout />{recipe.season_hits.join(', ')} i sæson</span>}
            </div>
            {props.notice}

            {(props.onUse || props.editable || ask) && (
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
                {ask && <button className="btn small ask-claude" onClick={askClaude}><ChefHat />Spørg Sous</button>}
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
                  <div className="method-head">
                    <h3>Fremgangsmåde</h3>
                    {wake && (
                      <label className="wake-toggle" title="Hold skærmen tændt">
                        <Phone />
                        <input type="checkbox" role="switch" className="switch" aria-label="Hold skærmen tændt" checked={awake} onChange={(e) => setAwake(e.target.checked)} />
                      </label>
                    )}
                  </div>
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
