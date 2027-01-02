import { Fragment, useEffect, useRef, useState, type CSSProperties, type ReactNode, type SyntheticEvent } from 'react'
import * as api from './api'
import type { Household, RecipeDetail } from './api'
import { CategoryBadge } from './CategoryBadge'
import { stepSections } from './steps'
import { fixSpelling } from './spelling'
import { Bulb, Clock, External, Heart, Info, Phone, Plate, Right, Search, Shuffle, Calendar } from './icons'
import { setFavourite, useFavouritesVersion } from './favourites'
import { useKeepScreenOn, wakeLockSupported } from './wakeLock'
import { clearOpenRecipe, setOpenRecipe } from './chatBus'
import { displayName, safeUrl, timeText } from './recipeText'
import { PrepIcon, type Prep } from './PrepChip'
import { prepRows, type PrepRow } from './prepTime'
import { RecipeReviews } from './RecipeReviews'
import { isMetaLine, pickServingVariants, recipeServings, scaleAmount, sentenceCase, variantCount, sheetAmount, splitAmount, type Line as ShopLine } from './grocery'
import { componentShare, componentShareLabel } from '../supabase/functions/chat/context'
import { useAmountsShown } from './amountsShown'
import { ServingsControl } from './ServingsControl'
import { useLeadWords } from './leadWords'
import { Sheet } from './Sheet'
import { fillsSharply, isPortrait, photoFrame, sizedImage } from './image'
import { WIDE_QUERY } from './media'
import type { Recipe } from './types'
import { MenuItem, MoreMenu } from './MoreMenu'
import { ingredientName, useIngredientNames } from './ingredientNames'
import { InfoButton } from './InfoTitle'
import { useOwnPhotoUrl } from './OwnPhoto'
import { capitalise, withKnownName } from './text'
import { useKcal, useShowKcal } from './kcal'
import { KcalNote } from './KcalNote'
import { isSchemaMismatch, timeLimit } from './errors'
import { checkNewVersion, hasNewVersion } from './swReload'
import { driedText, soakNote, type SoakLine } from '../supabase/functions/_shared/soak'
import { ToList } from './ToList'
import { piecesAmount } from './staples'
import { stapleKcalAt, type Staple } from '../supabase/functions/_shared/staples'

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

type Credit = { text: string; href: string | null; licence?: { name: string; href: string } | null }

function PhotoCredit({ credit }: { credit: Credit }) {
  const by = `Foto: ${credit.text}`
  if (credit.licence) {
    return (
      <span className="photo-credit">
        {credit.href ? <a href={credit.href} target="_blank" rel="noreferrer">{by}</a> : by}
        {', '}<a href={credit.licence.href} target="_blank" rel="noreferrer">{credit.licence.name}</a>
      </span>
    )
  }
  return credit.href
    ? <a className="photo-credit" href={credit.href} target="_blank" rel="noreferrer">{by}</a>
    : <span className="photo-credit">{by}</span>
}

function appAsset(file: string): string {
  return new URL(`${import.meta.env.BASE_URL}${file}`, location.origin).href
}

function DishPhoto({ src, alt, credit }: { src: string; alt: string; credit: Credit | null }) {
  const [shape, setShape] = useState<PhotoShape | null>(null)
  const [failed, setFailed] = useState(false)
  const frame = useRef<HTMLDivElement>(null)
  if (failed || !(src.startsWith('https://') || src.startsWith(`${location.origin}/`))) return null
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
        {credit && <PhotoCredit credit={credit} />}
      </div>
    </div>
  )
}

function PrepBanner({ rows }: { rows: PrepRow[] }) {
  if (!rows.length) return null
  return (
    <div className="pre-prep">
      {rows.map((r) => (
        <div key={r.kind} className={`pre-prep-row ${r.kind}${r.late ? ' late' : ''}`}><PrepIcon kind={r.kind} /><div><strong>{r.heading}</strong><p>{r.note}</p></div></div>
      ))}
    </div>
  )
}

/** One heart per household: any member sets or clears it. */
function FavouriteToggle({ recipeId }: { recipeId: string }) {
  const [heart, setHeart] = useState({ recipeId, on: false })
  const on = heart.recipeId === recipeId && heart.on
  const setOn = (v: boolean) => setHeart({ recipeId, on: v })
  const version = useFavouritesVersion()
  useEffect(() => {
    let live = true
    api.isFavourite(recipeId).then((v) => live && setHeart({ recipeId, on: v })).catch(() => {})
    return () => {
      live = false
    }
  }, [recipeId, version])
  const toggle = () => {
    const next = !on
    setOn(next)
    setFavourite(recipeId, next).catch(() => setOn(!next))
  }
  return <button type="button" className="btn tiny" aria-pressed={on} onClick={toggle}><Heart on={on} />Favorit</button>
}

type SheetHousehold = Pick<Household, 'servings'> & Partial<Pick<Household, 'adults' | 'child_ages'>>

/** A dinner in the plan or a festmenu course scales to who eats it; a recipe met anywhere else shows the source's amounts. */
export function sheetServings({ household, servings, pieces }: { household: SheetHousehold; servings?: number; pieces?: boolean }): { want: number | null; people?: number } {
  const forHousehold = servings !== undefined && servings === household.servings && !pieces
  return {
    want: servings ?? null,
    people: forHousehold && household.adults !== undefined ? household.adults + (household.child_ages?.length ?? 0) : undefined,
  }
}

/** Browsing a recipe with one line per head count shows the line for the source's own count, the nearest one it has, or the first when it states none. */
export function browseVariant(stated: string | null, variants: number): number {
  return Math.min(statesServings(stated) ? recipeServings(stated) : 1, variants)
}

export function RecipeSheet(props: {
  recipe: Recipe
  household: SheetHousehold
  /** How many the recipe is made for here, in its own unit. Amounts scale to it only when given; left out, the sheet shows the source's amounts. */
  servings?: number
  /** `servings` counts pieces, such as snacks for a festmenu. */
  pieces?: boolean
  /** Each of `servings` is this share of one of the recipe's own portions, such as a soup served as a forret. */
  share?: number
  load?: (id: string) => Promise<RecipeDetail>
  readOnly?: boolean
  thaw?: string[]
  preps?: Prep[]
  browse?: boolean
  ready?: boolean
  editable?: boolean
  onClose: () => void
  onShuffle?: () => void
  shuffleLabel?: string
  onSearch?: () => void
  onUse?: () => void
  useLabel?: string
  bar?: ReactNode
  /** A button beside Tilføj varer under the ingredients, as Byt til sprøde ovnfritter on a staple. */
  ingredientAction?: ReactNode
  footer?: ReactNode
  status?: ReactNode
  notice?: ReactNode
  actions?: ReactNode
  extras?: ReactNode
  dayActions?: ReactNode
  kcalNoSide?: boolean
  /** The dinner's staple this recipe writes out: its vegetables and potatoes are shown and bought in pieces. */
  staple?: Pick<Staple, 'parts'> | null
}) {
  useIngredientNames()
  const { recipe, readOnly } = props
  const load = props.load ?? api.recipeDetail
  const [detail, setDetail] = useState<RecipeDetail | null>(null)
  const [shop, setShop] = useState<Map<number, ShopLine>>(() => new Map())
  const [failed, setFailed] = useState<DetailFailure | null>(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    setDetail(null)
    setFailed(null)
    let live = true
    document.querySelector('.recipe-sheet .sheet-scroll')?.scrollTo({ top: 0 })
    const shopLines = readOnly ? Promise.resolve(null) : api.recipeShopLines(recipe.id).catch(() => null)
    timeLimit(Promise.all([load(recipe.id), shopLines]), DETAIL_TIME_LIMIT_MS).then(([d, s]) => {
      if (!live) return
      setShop(s ? new Map(s.filter((l) => !l.extra && !l.staple).map((l) => [l.ingredient_index, l])) : new Map())
      setDetail(d)
    }, (e: unknown) => {
      if (!live) return
      setFailed(hasNewVersion() ? 'update' : 'retry')
      if (isSchemaMismatch(e)) void checkNewVersion().then((newer) => live && newer && setFailed('update'))
    })
    return () => {
      live = false
    }
  }, [recipe.id, attempt])
  const [soak, setSoak] = useState<{ id: string; lines: SoakLine[] } | null>(null)
  useEffect(() => {
    let live = true
    api.recipeSoakLines(recipe.id).then((lines) => live && setSoak({ id: recipe.id, lines }), () => {})
    return () => {
      live = false
    }
  }, [recipe.id])
  const [componentSteps, setComponentSteps] = useState<Map<string, RecipeDetail>>(() => new Map())
  useEffect(() => {
    setComponentSteps(new Map())
    const ids = [...new Set((detail?.components ?? []).map((c) => c.id))]
    if (!ids.length) return
    let live = true
    Promise.all(ids.map((id) => load(id).catch(() => null))).then((rows) => {
      if (live) setComponentSteps(new Map(rows.flatMap((r) => (r ? [[r.id, r] as const] : []))))
    })
    return () => {
      live = false
    }
  }, [detail])
  const [sourceOpen, setSourceOpen] = useState<string | null>(null)
  useEffect(() => setSourceOpen(null), [recipe.id])
  const [original, setOriginal] = useState(false)
  useEffect(() => setOriginal(false), [recipe.id])
  const [swaps, setSwaps] = useState<Map<number, api.LineSubstitute[]>>(() => new Map())
  const [swapOpen, setSwapOpen] = useState<number | null>(null)
  useEffect(() => {
    setSwaps(new Map())
    setSwapOpen(null)
    if (readOnly) return
    let live = true
    api.recipeSubstitutes(recipe.id).then((rows) => {
      if (!live) return
      const byLine = new Map<number, api.LineSubstitute[]>()
      for (const r of rows) byLine.set(r.idx, [...(byLine.get(r.idx) ?? []), r])
      setSwaps(byLine)
    }, () => {})
    return () => {
      live = false
    }
  }, [recipe.id, readOnly])
  useEffect(() => {
    if (readOnly) return
    setOpenRecipe({ id: recipe.id, name: recipe.name })
    return () => clearOpenRecipe(recipe.id)
  }, [recipe.id, recipe.name, readOnly])
  const [awake, setAwake] = useKeepScreenOn()
  const leads = useLeadWords()
  const wake = wakeLockSupported()
  const ownImage = useOwnPhotoUrl(recipe.id, !recipe.source_url && !recipe.house)
  const housePhoto = detail?.id === recipe.id ? detail.photo ?? null : null
  const image = ownImage ?? (housePhoto ? appAsset(housePhoto.file) : detail?.id === recipe.id ? detail.image_url : api.knownImage(recipe.id))
  const link = safeUrl(recipe.source_url)
  const creditLink = detail?.id === recipe.id ? safeUrl(detail.credit_url ?? null) : null
  const host = link?.hostname.replace(/^www\./, '') ?? ''
  const { want, people } = sheetServings(props)
  const variants = detail?.ingredients ? variantCount(detail.ingredients.map((i) => ({ raw: i.item })), leads) : 0
  const variant = variants > 0
  const pick = want ?? (detail && variant ? browseVariant(detail.servings, variants) : 1)
  const corrections = detail?.corrections ?? []
  const fixes = corrections.filter((c) => c.kind !== 'translation' && c.target !== 'name')
  const translation = corrections.filter((c) => c.kind === 'translation')
  const sourceText = (target: 'name' | 'line' | 'step', idx: number | null) => (original && translation.find((c) => c.target === target && c.idx === idx)?.source) || null
  const lines = detail?.ingredients ? pickServingVariants(detail.ingredients.map((i, idx) => {
    const source = sourceText('line', idx)
    return { raw: source ?? fixSpelling(withKnownName(i.item, i.name_note)), group: i.group, idx, source: source !== null }
  }), pick, leads).filter((l) => !isMetaLine(l.raw)) : []
  const isHeading = (raw: string) => /:\s*$/.test(raw) && !/^\d/.test(raw)
  const startsGroup = (n: number) => !!lines[n].group && lines[n].group !== lines[n - 1]?.group
  const headingAt = lines.flatMap((l, n) => (isHeading(l.raw) || startsGroup(n) ? [n] : []))
  const showHeadings = !(headingAt.length === 1 && headingAt[0] === 0)
  const components = new Map((detail?.components ?? []).map((c) => [c.idx, { ...c, lines: c.ingredients.map((i, j) => ({ raw: fixSpelling(i.item), j })).filter((i) => !isMetaLine(i.raw) && !isHeading(i.raw)) }]))
  const hasAmounts = lines.some((l) => !isHeading(l.raw) && splitAmount(l.raw).amount) || [...components.values()].some((c) => c.lines.some((l) => splitAmount(l.raw).amount))
  const own = detail ? (variant ? Math.ceil(pick) : recipeServings(detail.servings)) : null
  const share = props.share ?? 1
  const ownCount = own === null ? null : Math.max(1, Math.round(own / share))
  const scalable = !!detail && !variant && hasAmounts && statesServings(detail.servings) && want !== null && want * share !== own
  const baked = (detail?.meal_type ?? recipe.meal_type) === 'baking'
  const [amounts, setAmounts] = useAmountsShown(recipe.id, baked)
  const [count, setCount] = useState<{ id: string; n: number } | null>(null)
  const servingsNow = scalable ? (count?.id === recipe.id ? count.n : amounts === 'original' ? ownCount! : want!) : pick
  const chooseServings = (n: number) => {
    setCount({ id: recipe.id, n })
    setAmounts(n === ownCount ? 'original' : 'scaled')
  }
  const made = servingsNow * share
  const scaled = scalable && made !== own
  const soakLines = soak?.id === recipe.id ? soak.lines : []
  const soakFactor = scaled ? made / own! : 1
  const soakNoteNow = soakNote(soakLines, soakFactor)
  const peopleNow = servingsNow === want ? people : undefined
  const sources = new Map(fixes.map((c) => c.target === 'add_line'
    ? [`line:${c.idx}`, { added: true, note: c.cited ?? 'Tilføjet af os.' }]
    : [c.target === 'servings' ? c.target : `${c.target}:${c.idx}`, { added: false, note: `Kilden: ${c.source ?? 'intet antal'}` }]))
  const sourceMark = (key: string) => sources.has(key) && (
    <SourceMark open={sourceOpen === key} added={sources.get(key)!.added} onToggle={() => setSourceOpen(sourceOpen === key ? null : key)} />
  )
  const sourceNote = (key: string) => sourceOpen === key && sources.get(key)?.note
  const stepsCorrected = new Set(fixes.flatMap((c) => (c.target === 'step' && c.idx !== null ? [c.idx] : [])))
  const servingsCorrected = own !== null && !variant
  const badge = <CategoryBadge recipe={recipe} />
  const shuffle = !props.onUse && props.editable
  const kcal = useKcal(readOnly ? [] : [recipe.id])
  const kcalOn = kcal && !readOnly
  const pieceParts = (props.staple?.parts ?? []).filter((p) => p.piece)
  const pieceOf = (idx: number) => pieceParts.find((p) => p.ingredient === shop.get(idx)?.name)
  const stapleKcal = props.staple ? stapleKcalAt(props.staple, made) : null
  const seasonal = recipe.season_hits?.length > 0
  return (
    <Sheet onClose={props.onClose} label={recipe.name} className="recipe-sheet" size="xl" bar={props.bar} footer={props.onUse && (
      <button className="btn primary" onClick={props.onUse}>{props.useLabel}</button>
    )}>
      <div className="recipe-main">
        {image && <DishPhoto key={image} src={image} alt={displayName(recipe.name)} credit={housePhoto
          ? { text: `${housePhoto.photographer} / ${housePhoto.site}`, href: housePhoto.page_url, licence: housePhoto.licence && housePhoto.licence_url ? { name: housePhoto.licence, href: housePhoto.licence_url } : null }
          : link && { text: host, href: recipe.source_dead ? null : link.href }} />}
        <div className="recipe-text">
          <div className="sheet-head">
            {(badge || props.status || seasonal) && (
              <div className="sheet-badges">
                {badge}
                {props.status}
                {seasonal && <span className="season-badge"><Calendar />I sæson: {recipe.season_hits.map(ingredientName).join(', ')}</span>}
              </div>
            )}
            <h2>{displayName(sourceText('name', null) ?? recipe.name)}</h2>
            <div className="recipe-meta">
              {timeText(recipe) && <span><Clock />{timeText(recipe)}</span>}
              {own !== null && !scalable && <span><Plate />{props.pieces ? `${own} stk.` : `Til ${own} ${own === 1 ? 'person' : 'personer'}`}{servingsCorrected && sourceMark('servings')}</span>}
              {kcalOn && <KcalNote kcal={stapleKcal ?? kcal.recipes.get(recipe.id) ?? null} noSide={props.kcalNoSide ?? false} mealType={recipe.meal_type} row={kcal.rows.get(recipe.id)} />}
              {link && (recipe.source_dead
                ? <span>{host}</span>
                : <a href={link.href} target="_blank" rel="noreferrer"><External />{host}</a>)}
              {!link && creditLink && <a href={creditLink.href} target="_blank" rel="noreferrer"><External />{creditLink.hostname.replace(/^www\./, '')}</a>}
              {!link && !creditLink && (recipe.house || detail?.house) && <span>Madkabalen</span>}
            </div>
            {servingsCorrected && !scalable && sourceNote('servings') && <p className="source-note">{sourceNote('servings')}</p>}
            {translation.length > 0 && (
              <p className="retired-note sheet-note">
                <span>Oversat fra engelsk.</span>
                <button type="button" className="link-btn" aria-pressed={original} onClick={() => setOriginal(!original)}>{original ? 'Vis oversættelse' : 'Vis original'}</button>
              </p>
            )}
            {props.notice}
            {(!readOnly || shuffle || props.actions) && (
              <div className="recipe-actions">
                {!readOnly && <FavouriteToggle recipeId={recipe.id} />}
                {shuffle && (
                  <>
                    {props.onShuffle && <button className="btn tiny" onClick={props.onShuffle}><Shuffle />{props.shuffleLabel}</button>}
                    <MoreMenu>
                      {props.onSearch && <MenuItem icon={<Search />} onClick={props.onSearch}>Vælg selv</MenuItem>}
                      {props.dayActions}
                    </MoreMenu>
                  </>
                )}
                {props.actions}
              </div>
            )}
            {props.extras}
          </div>

          {!detail && failed && <DetailFailed failure={failed} onRetry={() => setAttempt((n) => n + 1)} onUpdate={() => location.reload()} />}
          {!detail && !failed && (
            <div className="recipe-skel" role="status" aria-label="Henter opskrift">
              {[62, 48, 70, 40, 56, 66, 44].map((w, i) => <span key={i} style={{ width: `${w}%` }} />)}
            </div>
          )}
          {detail && (
            <div className="recipe-body">
              <PrepBanner rows={prepRows(soakNoteNow ? { ...detail, pre_prep_note: soakNoteNow } : detail, props.thaw, props.preps)} />
              {lines.length > 0 && (
                <section className="ing">
                  {scalable
                    ? <ServingsControl heading={<h3>Ingredienser{servingsCorrected && sourceMark('servings')}</h3>} value={servingsNow} own={ownCount!} home={want!} pieces={props.pieces} house={Boolean(recipe.house || detail?.house)} onChange={chooseServings} />
                    : <div className="ing-head"><h3>Ingredienser</h3></div>}
                  {scalable && servingsCorrected && sourceNote('servings') && <p className="source-note">{sourceNote('servings')}</p>}
                  {scalable && share < 1 && <p className="retired-note sheet-note"><span>Små portioner: {Math.round(share * 100)} % af opskriftens.</span></p>}
                  {recipe.amounts_missing && <p className="retired-note sheet-note"><span>Mangler mængder.</span></p>}
                  <table className={hasAmounts ? undefined : 'no-amounts'}>
                    <tbody>
                      {lines.map((l, n) => {
                        const heading = (text: string) => <tr className="ing-group"><th colSpan={hasAmounts ? 2 : 1}>{text}</th></tr>
                        if (isHeading(l.raw)) return showHeadings ? <Fragment key={n}>{heading(sentenceCase(l.raw.replace(/:\s*$/, '')))}</Fragment> : null
                        const part = components.get(l.idx)
                        if (part) {
                          const share = componentShare(part.factor)
                          return (
                            <Fragment key={n}>
                              <tr className="ing-group ing-part"><th colSpan={hasAmounts ? 2 : 1}>{displayName(part.name)}<span className="ing-share">{componentShareLabel(scaled ? part.factor * made / own! : part.factor)}</span></th></tr>
                              {part.lines.map((c) => {
                                const { amount, item } = (scaled
                                  ? sheetAmount(c.raw, shop.get(COMPONENT_LINE_BASE + part.idx * 100 + c.j), made, own!, peopleNow, leads) ?? scaleAmount(c.raw, part.factor * made / own!)
                                  : share && scaleAmount(c.raw, part.factor)) || splitAmount(c.raw)
                                return (
                                  <tr key={c.j}>
                                    {hasAmounts && <td className="amt"><AmountText text={amount} /></td>}
                                    <td className="item">{hasAmounts ? item : c.raw.trim()}</td>
                                  </tr>
                                )
                              })}
                            </Fragment>
                          )
                        }
                        const piece = !l.source && pieceOf(l.idx)
                        const { amount, item } = (piece && piecesAmount(piece, made)) || (scaled && !l.source && sheetAmount(l.raw, shop.get(l.idx), made, own!, peopleNow, leads)) || splitAmount(l.raw)
                        const subs = swaps.get(l.idx)
                        const key = `line:${l.idx}`
                        const note = sourceNote(key)
                        const soaked = soakLines.find((x) => x.line_index === l.idx)
                        const dried = soaked && driedText(soaked, soakFactor)
                        return (
                          <Fragment key={n}>
                            {showHeadings && startsGroup(n) && heading(sentenceCase(l.group!))}
                            <tr>
                              {hasAmounts && <td className="amt"><AmountText text={amount} /></td>}
                              <td className="item">
                                {hasAmounts ? item : l.raw.trim()}{dried && <span className="ing-dried"> ({dried})</span>}{sourceMark(key)}
                                {note && <span className="source-note">{note}</span>}
                                {subs && <Swaps subs={subs} open={swapOpen === n} onToggle={() => setSwapOpen(swapOpen === n ? null : n)} />}
                              </td>
                            </tr>
                          </Fragment>
                        )
                      })}
                    </tbody>
                  </table>
                  {(props.ingredientAction || (!readOnly && !props.pieces)) && (
                    <div className="ing-actions">
                      {!readOnly && !props.pieces && <ToList recipe={recipe} servings={scalable ? servingsNow : variant ? pick : own} people={peopleNow} parts={pieceParts} />}
                      {props.ingredientAction}
                    </div>
                  )}
                </section>
              )}
              {detail.instructions && detail.instructions.length > 0 && (
                <section className="method">
                  <h3>Fremgangsmåde</h3>
                  {wake && (
                    <label className="wake-toggle">
                      <Phone />
                      <span>Hold skærmen tændt</span>
                      <input type="checkbox" role="switch" className="switch" checked={awake} onChange={(e) => setAwake(e.target.checked)} />
                    </label>
                  )}
                  {stepSections((detail.instructions ?? []).map((step, i) => sourceText('step', i) ?? fixSpelling(step)), detail.step_groups, detail.step_kinds, stepsCorrected, detail.step_reasons).map((section, s) => (
                    <Fragment key={s}>
                      {section.heading && <h4 className="step-group">{sentenceCase(section.heading)}</h4>}
                      <ol className="steps">
                        {section.items.map((step, i) => {
                          const key = `step:${step.marked}`
                          const text = <p>{step.text}{step.marked !== undefined && sourceMark(key)}{step.reason && <>{' '}<InfoButton id={`step-reason-${s}-${i}`} label={`Hvorfor trin ${step.num}`} info={step.reason} /></>}{step.marked !== undefined && sourceNote(key) && <span className="source-note">{sourceNote(key)}</span>}</p>
                          return step.num === null
                            ? <li key={i} className="step-tip"><span className="step-tip-mark" role="img" aria-label="Tip"><Bulb /></span>{text}</li>
                            : <li key={i} value={step.num}><span className="step-num">{step.num}</span>{text}</li>
                        })}
                      </ol>
                    </Fragment>
                  ))}
                  {(detail.components ?? []).map((c) => {
                    const steps = componentSteps.get(c.id)?.instructions
                    return steps && steps.length > 0 && (
                      <Fragment key={c.idx}>
                        <h4 className="step-group">{displayName(c.name)}</h4>
                        <ol className="steps">
                          {steps.map((step, i) => <li key={i} value={i + 1}><span className="step-num">{i + 1}</span><p>{fixSpelling(step)}</p></li>)}
                        </ol>
                      </Fragment>
                    )
                  })}
                  {detail.tips && detail.tips.length > 0 && (
                    <>
                      <h4 className="step-group">{detail.tips.length > 1 ? 'Tips' : 'Tip'}</h4>
                      <ul className="steps source-tips">
                        {detail.tips.map((tip, i) => (
                          <li key={i} className="step-tip"><p>{fixSpelling(tip)}</p></li>
                        ))}
                      </ul>
                    </>
                  )}
                  {props.footer}
                </section>
              )}
              {!readOnly && <RecipeReviews recipe={recipe} ready={props.ready} browse={props.browse} />}
            </div>
          )}
        </div>
      </div>
    </Sheet>
  )
}

/** An amount breaks only after its number and the word that follows, so "3 store håndfulde" fits a narrow column. */
/** A dinner part that is one ingredient, not a recipe (an added protein tip): its name, the amount to buy and its kcal per person. */
export function PlainSheet({ name, amount, item, kcal, bar, editable, dayActions, onClose }: {
  name: string
  amount: string
  item: string
  kcal: number | null
  bar?: ReactNode
  editable?: boolean
  dayActions?: ReactNode
  onClose: () => void
}) {
  const kcalOn = useShowKcal()
  return (
    <Sheet onClose={onClose} label={name} className="recipe-sheet" size="xl" bar={bar}>
      <div className="recipe-main">
        <div className="recipe-text">
          <div className="sheet-head">
            <h2>{name}</h2>
            {kcalOn && kcal != null && <div className="recipe-meta"><KcalNote kcal={kcal} noSide={false} /></div>}
            {editable && dayActions && <div className="recipe-actions"><MoreMenu>{dayActions}</MoreMenu></div>}
          </div>
          <div className="recipe-body">
            <section className="ing">
              <div className="ing-head"><h3>Ingredienser</h3></div>
              <table className={amount ? undefined : 'no-amounts'}>
                <tbody>
                  <tr>
                    {amount && <td className="amt"><AmountText text={amount} /></td>}
                    <td className="item">{item}</td>
                  </tr>
                </tbody>
              </table>
            </section>
          </div>
        </div>
      </div>
    </Sheet>
  )
}

function AmountText({ text }: { text: string }) {
  const words = text.split(' ')
  return <><span className="amt-lead">{words.slice(0, 2).join(' ')}</span>{words.length > 2 && ` ${words.slice(2).join(' ')}`}</>
}

export const DETAIL_TIME_LIMIT_MS = 15_000

/** The shopping list numbers a component's lines from here, 100 per line of the dish that defers to it. */
const COMPONENT_LINE_BASE = 10_000

const statesServings = (s: string | null) => Number(s?.match(/\d+/)?.[0] ?? 0) > 0

/** `update`: a newer app version is out, so retrying the running one would not help. */
export type DetailFailure = 'retry' | 'update'

export function DetailFailed({ failure, onRetry, onUpdate }: { failure: DetailFailure; onRetry: () => void; onUpdate: () => void }) {
  const update = failure === 'update'
  return (
    <p className="retired-note sheet-note" role="alert">
      <span>{update ? 'Ny version klar.' : 'Kunne ikke hente opskriften.'}</span>
      <button type="button" className="link-btn" onClick={update ? onUpdate : onRetry}>{update ? 'Opdatér' : 'Prøv igen'}</button>
    </p>
  )
}

/** A small mark on a value we corrected or a line we added; it opens what the source says. */
function SourceMark({ open, added, onToggle }: { open: boolean; added: boolean; onToggle: () => void }) {
  const label = open ? (added ? 'Skjul kilden' : 'Skjul kildens tekst') : (added ? 'Tilføjet. Vis kilden' : 'Rettet. Vis kildens tekst')
  return (
    <button type="button" className="source-mark" aria-label={label} aria-expanded={open} onClick={onToggle}>
      <Info />
    </button>
  )
}

const SWAPS_SHOWN = 2

/** "eller kuller, kulmule +3" under an ingredient line; it opens one row per alternative with its note. */
function Swaps({ subs, open, onToggle }: { subs: api.LineSubstitute[]; open: boolean; onToggle: () => void }) {
  const names = subs.map((s) => ingredientName(s.name))
  const label = `eller ${names.join(', ')}`
  if (!subs.some((s) => s.note) && names.length <= SWAPS_SHOWN) return <span className="ing-swap">{label}</span>
  const short = names.length > SWAPS_SHOWN ? `${names.slice(0, SWAPS_SHOWN).join(', ')} +${names.length - SWAPS_SHOWN}` : names.join(', ')
  return (
    <>
      <button type="button" className="ing-swap" aria-label={label} aria-expanded={open} onClick={onToggle}><span>{open ? 'eller' : `eller ${short}`}</span><Right /></button>
      {open && (
        <ul className="ing-swap-list">
          {subs.map((s) => <li key={s.substitute}><strong>{capitalise(ingredientName(s.name))}</strong>{s.note && <> {s.note}</>}</li>)}
        </ul>
      )}
    </>
  )
}
