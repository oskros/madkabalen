import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import './explore.css'
import * as api from './api'
import { userMessage } from './errors'
import type { BrowseQuery, Household } from './api'
import { activeFilters, allergyNotice, DIET_LABEL, hasDiet, initialFilters, keepByDiet, MEAL_LABEL, pinFirst, PROTEIN_LABEL, readByDiet, resetFilters, retryPrefixes, retryWords, setMealType, shelfFilter, shelfFilters, toggleIngredient, toggleKid, toggleKidMaybe, toQuery, withoutFilter, type Diet, type Filters } from './exploreFilters'
import { ChefHat, Close, Loader, Search, Sliders } from './icons'
import { askClaude } from './chatBus'
import { useChatOff } from './chatPref'
import { IngredientSearch } from './IngredientSearch'
import { PageHeader } from './PageHeader'
import { RecipeCard } from './RecipeCard'
import { Sheet } from './Sheet'
import { Chip, Segmented } from './Controls'
import { Shelves } from './Shelves'
import { FavouriteList } from './FavouriteList'
import type { Shelf } from './shelfPicks'
import type { Protein, Recipe } from './types'
import { capitalise } from './text'
import { BROWSE_MAX } from '../supabase/functions/chat/logic'
import { RecipeSheet, usePrefetchImages } from './RecipeSheet'
import { QUERY_MAX } from './limits'
import { useRail } from './media'
import { clearPendingIngredient, keepRecipesTab, lastRecipesTab, onShowInExplore, pendingIngredient, type RecipesTab } from './exploreLink'
import { asRecipe, OwnList, ownSheetParts, pickable, useOwnRecipes } from './OwnRecipes'
import { RecipeForm, type Discard, type FormSeed } from './RecipeForm'
import { Toast, useTimedValue } from './Toast'
import type { OwnRecipe } from './ownRecipe'
import { OWN_SOURCE } from '../supabase/functions/_shared/planning'
import { useIngredientNames } from './ingredientNames'
import { browsedNow, keepBrowsed } from './browseCache'
import { useFavouritesVersion } from './favourites'
import { loadShelves } from './shelfPicks'
import { usePullToRefresh } from './usePull'
import { PullIndicator } from './PullIndicator'

const MEAL_TYPES = [{ value: '', label: 'Alle' }, ...Object.entries(MEAL_LABEL).map(([value, label]) => ({ value, label }))]
const DIET_OPTIONS = [{ value: '', label: 'Alle' }, ...Object.entries(DIET_LABEL).map(([value, label]) => ({ value, label }))]
const PROTEIN_OPTIONS = [{ value: '', label: 'Alle' }, ...Object.entries(PROTEIN_LABEL).map(([value, label]) => ({ value, label }))]
const SEASON_OPTIONS = [{ value: '', label: 'Alle' }, { value: 'on', label: 'I sæson' }]
const DISH_OPTIONS = ['pasta', 'suppe', 'salat', 'gryderet', 'ovnret', 'wok', 'karry', 'risotto', 'tærte', 'pizza', 'burger', 'bowl', 'sandwich', 'grillet', 'farsret', 'omelet'].map((value) => ({ value, label: capitalise(value) }))
const PAGE = BROWSE_MAX
const MAX_INGREDIENTS = 6
const RETRY_SHOWN = 3
const TABS: { value: RecipesTab; label: string }[] = [{ value: 'alle', label: 'Alle' }, { value: 'forslag', label: 'Forslag' }, { value: 'favoritter', label: 'Favoritter' }, { value: 'egne', label: 'Egne' }]
const TABS_ID = 'recipes-tab'
const SORTS = [
  { value: 'suggested', label: 'Forslag' },
  { value: 'name', label: 'Navn' },
  { value: 'time', label: 'Hurtigst' },
  { value: 'rating', label: 'Din bedømmelse' },
]

function ChipRows({ label, options, selected, onPick, clip, chip }: {
  label: string
  options: { value: string; label: string }[]
  selected: string | undefined
  onPick: (value: string) => void
  clip: boolean
  chip: string
}) {
  const [all, setAll] = useState(false)
  const [pinned, setPinned] = useState<string>()
  const group = useRef<HTMLDivElement>(null)
  const twoRows = clip && !all
  const below = (el: Element) => {
    const g = group.current!
    return el.getBoundingClientRect().top - g.getBoundingClientRect().top >= g.clientHeight
  }
  useLayoutEffect(() => {
    if (!twoRows || pinned === selected) {
      if (!twoRows && pinned !== undefined) setPinned(undefined)
      return
    }
    const on = group.current?.querySelector('[aria-pressed="true"]')
    const next = on && below(on) ? selected : undefined
    if (next !== pinned) setPinned(next)
  })
  const values = pinFirst(options.map((o) => o.value), twoRows && pinned === selected ? pinned : undefined)
  const labels = new Map(options.map((o) => [o.value, o.label]))
  return (
    <>
      <div ref={group} className={`dish-filter${twoRows ? ' two-rows' : ''}`} role="group" aria-label={label}
        onFocus={(e) => { if (twoRows && below(e.target)) setAll(true) }}>
        {values.map((v) => (
          <Chip key={v} className={chip} on={selected === v} onClick={() => onPick(v)}>{labels.get(v)}</Chip>
        ))}
      </div>
      {clip && (
        <button className="link-btn show-all" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? 'Vis færre' : `Vis alle (${options.length})`}
        </button>
      )}
    </>
  )
}

function Pill({ label, value, options, onChange, on = Boolean(value) }: { label: string; value: string; options: { value: string; label: string }[]; onChange: (v: string) => void; on?: boolean }) {
  return (
    <label className={`pill${on ? ' on' : ''}`}>
      <span>{label}</span>
      <b>{options.find((o) => o.value === value)?.label ?? value}</b>
      <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={label}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  )
}

function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return v
}

const countText = (n: number) => `${n.toLocaleString('da-DK')} ${n === 1 ? 'opskrift' : 'opskrifter'}`

const UNDO_MS = 5000

async function retries(query: string, household: boolean): Promise<string[]> {
  const names = await Promise.all(retryPrefixes(query).map((p) => api.ingredientNames(p, 6).catch(() => [])))
  const tries = retryWords(query, names)
  const hits = await Promise.all(tries.map((w) => api.browse(toQuery(initialFilters(''), w, household), 0, 1).then((r) => r.total > 0, () => false)))
  return tries.filter((_, i) => hits[i]).slice(0, RETRY_SHOWN)
}

/** `rules`: the evening's own rules, which the picker starts filtered by; the family can lift them one at a time. */
export function Explore({ household, pick, openRecipe }: { household: Household; openRecipe?: string; pick?: { label: string; note?: string; part?: 'main' | 'side'; rules?: Pick<Filters, 'diet' | 'maxMinutes'>; onPick: (r: Recipe) => void; onClose: () => void } }) {
  useIngredientNames()
  const [tab, setTabState] = useState<RecipesTab>(() => (pendingIngredient() ? 'alle' : openRecipe ? 'egne' : lastRecipesTab(localStorage)))
  const setTab = (t: RecipesTab) => {
    setTabState(t)
    keepRecipesTab(localStorage, t)
  }
  const [text, setText] = useState('')
  const defaultType = ''
  const [applied, setApplied] = useState<Filters>(() => {
    if (pick) return { ...initialFilters(defaultType), mealType: pick.part ?? 'main', ...pick.rules }
    const ingredient = pendingIngredient()
    return { ...initialFilters(defaultType), ingredients: ingredient ? [ingredient] : [] }
  })
  const [draft, setDraft] = useState<Filters | null>(null)
  const [draftDiet, setDraftDiet] = useState(true)
  const [draftCount, setDraftCount] = useState<{ key: string; total: number | null } | null>(null)
  const [sources, setSources] = useState<{ host: string; recipes: number }[]>([])
  const [results, setResults] = useState<Recipe[] | null>(null)
  const [searching, setSearching] = useState(false)
  const [total, setTotal] = useState(0)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [open, setOpen] = useState<Recipe | null>(null)
  const [tries, setTries] = useState<{ query: string; words: string[] } | null>(null)
  const [refreshed, setRefreshed] = useState(0)
  const own = useOwnRecipes(household.id, refreshed)
  const [ownOpen, setOwnOpen] = useState<string | null>(openRecipe ?? null)
  useEffect(() => {
    if (openRecipe) {
      setTabState('egne')
      setOwnOpen(openRecipe)
      history.replaceState(history.state, '', '#opskrifter')
    }
  }, [openRecipe])
  const [editing, setEditingRaw] = useState<{ recipe: OwnRecipe | null; seed?: FormSeed; n: number } | null>(null)
  const setEditing = (r: OwnRecipe | 'new' | null, seed?: FormSeed) => setEditingRaw((e) => (r === null ? null : { recipe: r === 'new' ? null : r, seed, n: (e?.n ?? 0) + 1 }))
  const [undo, showUndo, clearUndo] = useTimedValue<Discard>(UNDO_MS)
  const discarding = useRef<Discard | null>(null)
  useEffect(() => {
    if (undo || !discarding.current) return
    const d = discarding.current
    discarding.current = null
    d.commit()
  }, [undo])
  useEffect(() => () => {
    discarding.current?.commit()
  }, [])
  const onDiscard = (d: Discard) => {
    discarding.current?.commit()
    discarding.current = d
    setEditing(null)
    showUndo(d)
  }
  const restore = () => {
    const d = discarding.current
    discarding.current = null
    clearUndo()
    if (d) setEditing(d.recipe ?? 'new', d.seed)
  }
  const hidden = undo && !undo.recipe ? undo.id() : null
  const ownList = own && hidden ? own.filter((r) => r.id !== hidden) : own
  const [justSaved, setJustSaved] = useState<string | null>(null)
  const ownFound = ownOpen ? own?.find((r) => r.id === ownOpen) : undefined
  const stale = Boolean(ownOpen) && ownOpen === justSaved && (!ownFound || ownFound.own_status === 'draft')
  const ownShown = stale ? undefined : ownFound
  const openOwn = (r: OwnRecipe) => (r.own_status === 'draft' ? setEditing(r) : setOwnOpen(r.id))
  useEffect(() => {
    if (stale) return
    if (justSaved && ownShown?.id === justSaved) setJustSaved(null)
    if (ownOpen && own && !ownShown) setOwnOpen(null)
    else if (ownShown?.own_status === 'draft') {
      setEditing(ownShown)
      setOwnOpen(null)
    }
  }, [ownOpen, own, ownShown, stale, justSaved])
  const rail = useRail()
  const column = rail && !pick && tab === 'alle'
  const chatOff = useChatOff()
  const [byDiet, setByDiet] = useState(() => Boolean(pick) || readByDiet(sessionStorage))
  const diet = hasDiet(household)
  const setDiet = (on: boolean) => {
    if (!pick) keepByDiet(sessionStorage, on)
    setByDiet(on)
  }
  const latest = useRef(0)
  const query = useDebounced(text.trim())
  const shelfFits = text.trim() ? null : shelfFilter(applied, defaultType, Boolean(pick))
  usePrefetchImages(results?.map((r) => r.id) ?? [])

  useEffect(() => {
    api.recipeSources().then(setSources).catch(() => {})
  }, [])

  useEffect(() => {
    if (!pick) clearPendingIngredient()
  }, [pick])

  const q: BrowseQuery = toQuery(applied, query, diet && byDiet)
  const hearts = useFavouritesVersion()
  const key = JSON.stringify(q)
  const firstKey = useRef(key)
  const persist = !pick && key === firstKey.current

  const fetchPage = (id: number) => api.browse(JSON.parse(key), 0, PAGE).then((r) => {
    if (id !== latest.current) return
    keepBrowsed(household.id, key, r, persist)
    setResults(r.recipes)
    setTotal(r.total)
    setError(null)
  })

  useEffect(() => {
    const id = ++latest.current
    const cached = browsedNow(household.id, key)
    setError(null)
    if (cached) {
      setResults(cached.recipes)
      setTotal(cached.total)
    }
    setSearching(!cached)
    fetchPage(id)
      .catch((e) => id === latest.current && !cached && setError(userMessage(e)))
      .finally(() => id === latest.current && setSearching(false))
  }, [key, q.favourites ? hearts : 0])

  const [pullFailed, showPullFailed, clearPullFailed] = useTimedValue<true>(UNDO_MS)
  const refresh = async () => {
    clearPullFailed()
    const shelves = loadShelves(household, true)
    setRefreshed((n) => n + 1)
    const done = await Promise.allSettled([shelves, fetchPage(latest.current)])
    if (done.some((d) => d.status === 'rejected')) showPullFailed(true)
  }
  const pull = usePullToRefresh(!pick && !rail && !open && !ownShown && !editing && !draft, refresh)

  const draftKey = draft && JSON.stringify(toQuery(draft, query, diet && draftDiet))
  useEffect(() => {
    if (!draftKey || draftKey === key) return
    let live = true
    const t = setTimeout(() => {
      api
        .browse(JSON.parse(draftKey), 0, 1)
        .then((r) => live && setDraftCount({ key: draftKey, total: r.total }))
        .catch(() => live && setDraftCount({ key: draftKey, total: null }))
    }, 250)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [draftKey, key])
  const draftReady = draftKey === key ? Boolean(results) && !searching : draftCount?.key === draftKey
  const draftTotal = draftKey === key ? total : draftCount?.total ?? null

  const more = () => {
    if (!results) return
    const id = latest.current
    setLoadingMore(true)
    api
      .browse(q, results.length, PAGE)
      .then((r) => id === latest.current && setResults((prev) => [...(prev ?? []), ...r.recipes]))
      .catch((e) => id === latest.current && setError(userMessage(e)))
      .finally(() => setLoadingMore(false))
  }

  const active = activeFilters(applied, defaultType)
  const showsAvoided = diet && !byDiet
  const chosen = active.length + (diet && byDiet ? 1 : 0)
  const notice = allergyNotice(household, byDiet)
  const discard = useCallback(() => setDraft(null), [])
  const apply = () => {
    if (draft) setApplied(draft)
    if (draftDiet !== byDiet) setDiet(draftDiet)
    setDraft(null)
  }
  const openSheet = () => {
    setDraft(applied)
    setDraftDiet(byDiet)
  }
  const reset = () => {
    setApplied((f) => resetFilters(f, defaultType))
    if (showsAvoided) setDiet(true)
  }

  const none = Boolean(results) && !searching && !error && total === 0
  const retryQuery = none && active.length === 0 && query.length >= 2 ? query : ''
  const retryHousehold = diet && byDiet
  useEffect(() => {
    if (!retryQuery) return
    let live = true
    retries(retryQuery, retryHousehold).then((words) => live && setTries({ query: retryQuery, words }))
    return () => {
      live = false
    }
  }, [retryQuery, retryHousehold])
  const retryShown = tries && tries.query === retryQuery ? tries.words : []

  const toTop = () => {
    window.scrollTo({ top: 0 })
    document.body.scrollTo({ top: 0 })
  }
  const toLibrary = () => {
    setText('')
    if (!pick) setTab('alle')
    toTop()
  }
  const seeAll = (shelf: Shelf['key']) => {
    setApplied((f) => shelfFilters(f, shelf, defaultType))
    toLibrary()
  }
  const showIngredient = (name: string) => {
    setApplied((f) => ({ ...(pick ? f : resetFilters(f, defaultType)), ingredients: [name] }))
    toLibrary()
  }
  const shownIngredient = useRef(showIngredient)
  shownIngredient.current = showIngredient
  useEffect(() => {
    if (pick) return
    return onShowInExplore((name) => {
      clearPendingIngredient()
      shownIngredient.current(name)
    })
  }, [pick])
  const pickTab = (t: RecipesTab) => {
    setTab(t)
    toTop()
  }

  const fields = (f: Filters, update: (fn: (f: Filters) => Filters) => void, inColumn: boolean, dietOn: boolean, onDiet: (on: boolean) => void) => {
    const set = (patch: Partial<Filters>) => update((d) => ({ ...d, ...patch }))
    const showDishes = !f.mealType || f.mealType === 'main'
    const chip = inColumn ? 'small dense' : 'small'
    return (
      <>
        <div className="field">
          <span className="field-label">Kost og tid</span>
          {diet && (
            <label className="diet-switch">
              <span>Skjul fravalgt kost</span>
              <input type="checkbox" role="switch" className="switch" checked={dietOn} onChange={(e) => onDiet(e.target.checked)} />
            </label>
          )}
          <div className={inColumn ? 'pill-grid' : 'pill-row'}>
            <Pill label="Kost" value={f.diet} onChange={(v) => set({ diet: v as Diet })}
              options={DIET_OPTIONS} />
            <Pill label="Tid" value={String(f.maxMinutes ?? '')} onChange={(v) => set({ maxMinutes: v ? Number(v) : null })}
              options={[{ value: '', label: 'Alle' }, ...[15, 30, 45, 60].map((m) => ({ value: String(m), label: `Højst ${m} min` }))]} />
          </div>
        </div>
        <div className="field">
          <span className="field-label">Skal indeholde</span>
          <IngredientSearch fitKeyboard={!inColumn} dense={inColumn} label="Skal indeholde" searchLabel="Søg ingrediens, der skal være med" selected={f.ingredients} max={MAX_INGREDIENTS} onToggle={(v) => update((d) => toggleIngredient(d, v, MAX_INGREDIENTS))} />
        </div>
        <div className="field">
          <span className="field-label">Kategori</span>
          <ChipRows label="Kategori" options={MEAL_TYPES} selected={f.mealType} clip={inColumn} chip={chip}
            onPick={(v) => update((d) => setMealType(d, v))} />
        </div>
        {showDishes && (
          <div className="field">
            <span className="field-label">Slags ret</span>
            <ChipRows label="Slags ret" options={DISH_OPTIONS} selected={f.dish} clip={inColumn} chip={chip}
              onPick={(v) => set({ dish: f.dish === v ? undefined : v })} />
          </div>
        )}
        <div className="field">
          <span className="field-label">Børn</span>
          <div className="dish-filter" role="group" aria-label="Børn">
            <Chip className={chip} on={Boolean(f.kid)} onClick={() => update(toggleKid)}>Børnevenlig</Chip>
            {f.kid && <Chip className={chip} on={f.kid === 'maybe'} onClick={() => update(toggleKidMaybe)}>Også måske</Chip>}
          </div>
        </div>
        <div className="field">
          <span className="field-label">Mere</span>
          <div className={inColumn ? 'pill-grid' : 'pill-row'}>
            <Pill label="Protein" value={f.protein ?? ''} onChange={(v) => set({ protein: (v || undefined) as Protein | undefined })}
              options={PROTEIN_OPTIONS} />
            <Pill label="Sæson" value={f.season ? 'on' : ''} onChange={(v) => set({ season: v ? true : undefined })}
              options={SEASON_OPTIONS} />
            <Pill label="Kilde" value={f.source} onChange={(v) => set({ source: v })}
              options={[{ value: '', label: 'Alle' }, ...sources.filter((x) => x.host !== OWN_SOURCE).map((x) => ({ value: x.host, label: x.host })),
                ...(own?.some(pickable) ? [{ value: OWN_SOURCE, label: 'Egne opskrifter' }] : [])]} />
            <Pill label="Sortér" value={f.sort} on={false} onChange={(v) => set({ sort: v as Filters['sort'] })} options={SORTS} />
          </div>
        </div>
      </>
    )
  }

  const sheet = draft && (
    <Sheet onClose={discard} title="Filtre" className="filter-sheet" footer={<>
      <button className="btn compact" onClick={() => {
        setDraft((d) => d && resetFilters(d, defaultType))
        setDraftDiet(true)
      }} disabled={activeFilters(draft, defaultType).length === 0 && draftDiet}>Nulstil</button>
        <button className="btn primary" onClick={apply}>
          {!draftReady ? <><Loader />Søger…</> : draftTotal === null ? 'Vis opskrifter' : `Vis ${countText(draftTotal)}`}
        </button>
    </>}>
      {fields(draft, (fn) => setDraft((d) => d && fn(d)), false, draftDiet, setDraftDiet)}
    </Sheet>
  )

  const libraryView = (
      <div className={`explore-body${column ? ' with-col' : ''}`}>
        {column && (
          <aside className="filter-col" aria-label="Filtre">
            {fields(applied, setApplied, true, byDiet, setDiet)}
          </aside>
        )}

        <div className="explore-results">
          <div className="explore-top">
            <label className="search">
              <Search />
              <input type="search" placeholder="Søg opskrifter" value={text} onChange={(e) => setText(e.target.value)} maxLength={QUERY_MAX} autoFocus={Boolean(pick)} />
              {text && <button type="button" className="icon-btn quiet small search-clear" aria-label="Ryd søgning" onClick={(e) => { setText(''); (e.currentTarget.previousElementSibling as HTMLElement | null)?.focus() }}><Close /></button>}
            </label>
            {!column && (
              <button className="btn filter-btn" onClick={openSheet} aria-label={chosen ? `Filtre, ${chosen} valgt` : 'Filtre'}>
                <Sliders />Filtre
                {chosen > 0 && <span className="filter-badge" aria-hidden>{chosen}</span>}
              </button>
            )}
            {active.length > 0 && (
              <ul className="active-filters" aria-label="Valgte filtre">
                {active.map((a) => (
                  <li key={a.key}>
                    <button className="active-chip" onClick={() => setApplied((f) => withoutFilter(f, a.key, defaultType))} aria-label={`Fjern ${a.label}`}>{a.label}<Close /></button>
                  </li>
                ))}
                <li><button className="link-btn" onClick={reset}>Nulstil</button></li>
              </ul>
            )}
          </div>

          {sheet}

          {pick && shelfFits && <Shelves household={household} onOpen={setOpen} onAll={seeAll} onIngredient={showIngredient} later fits={shelfFits} library />}

          {error && <p className="error">{error}</p>}
          {notice && <p className="hint diet-notice">{notice}</p>}
          {!results && !error && <p className="hint"><Loader /> Søger…</p>}
          {results && <p className={`hint result-count${total === 0 ? ' none' : ''}`}>{searching && <Loader />}{total === 0 ? 'Ingen opskrifter passer.' : countText(total)}</p>}

          {none && (
            <div className="no-results">
              {chosen > 0 ? (
                <button className="btn small" onClick={reset}>Nulstil filtre</button>
              ) : retryShown.length > 0 && (
                <div className="retry" role="group" aria-label="Prøv">
                  <span aria-hidden>Prøv:</span>
                  {retryShown.map((w) => <button key={w} className="chip small" onClick={() => setText(w)}>{w}</button>)}
                </div>
              )}
              {!pick && !chatOff && <button className="btn small sous" onClick={askClaude}><ChefHat />Spørg Sous</button>}
            </div>
          )}

          {results && results.length > 0 && (
            <>
              <ul className={`recipe-grid${searching ? ' stale' : ''}`} aria-busy={searching}>
                {results.map((r) => (
                  <li key={r.id}><RecipeCard recipe={r} showType={!applied.mealType} onOpen={setOpen} /></li>
                ))}
              </ul>
              {results.length < total && (
                <div className="more">
                  <button className="btn compact" onClick={more} disabled={loadingMore}>
                    {loadingMore && <Loader />}Vis flere ({(total - results.length).toLocaleString('da-DK')} tilbage)
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
  )

  return (
    <div className={pick ? 'picker' : undefined}>
      <PageHeader
        title={pick ? `${pick.part === 'side' ? 'Tilbehør' : 'Ret'} til ${pick.label}` : 'Opskrifter'}
        bell={!pick}
        truncate={Boolean(pick)}
        sub={pick?.note || undefined}
        trail={pick && <button className="icon-btn pick-close" aria-label="Luk" onClick={pick.onClose}><Close /></button>}
      />

      {!pick && (
        <div className="recipes-tabs">
          <Segmented tabs={TABS_ID} className="fit" label="Opskrifter" value={tab} onChange={pickTab} options={TABS} />
        </div>
      )}

      <PullIndicator pull={pull} />

      {pick ? libraryView : (
        <div id={`${TABS_ID}-panel`} className="recipes-panel" role="tabpanel" aria-labelledby={`${TABS_ID}-${tab}`}>
          {tab === 'alle' && libraryView}
          {tab === 'forslag' && (
            <Shelves household={household} onOpen={setOpen} onAll={seeAll} onIngredient={showIngredient} refreshed={refreshed} favourites={false}
              empty={<p className="hint">Ingen forslag.</p>} />
          )}
          {tab === 'favoritter' && (
            <FavouriteList householdId={household.id} openId={open?.id ?? ownOpen} refreshed={`${refreshed}:${own?.map((r) => r.id).join() ?? ''}`}
              onOpen={(r) => {
                const mine = own?.find((o) => o.id === r.id)
                if (mine) openOwn(mine)
                else setOpen(r)
              }} />
          )}
          {tab === 'egne' && <OwnList recipes={ownList} onOpen={openOwn} onNew={() => setEditing('new')} />}
        </div>
      )}

      {open && (
        <RecipeSheet
          recipe={open}
          household={household}
          browse
          onClose={() => setOpen(null)}
          onUse={pick ? () => pick.onPick(open) : undefined}
          useLabel={pick ? `Brug til ${pick.label}` : undefined}
        />
      )}
      {ownShown && ownShown.own_status !== 'draft' && (
        <RecipeSheet recipe={asRecipe(ownShown)} household={household} browse onClose={() => setOwnOpen(null)}
          {...ownSheetParts(ownShown, () => {
            setEditing(ownShown)
            setOwnOpen(null)
          }, () => setOwnOpen(null))} />
      )}
      {editing && (
        <RecipeForm key={editing.n} household={household} recipe={editing.recipe} seed={editing.seed} onClose={() => setEditing(null)} onDiscard={onDiscard}
          onSaved={(id) => {
            setEditing(null)
            setJustSaved(id)
            setOwnOpen(id)
          }} />
      )}
      {undo && <Toast text={undo.text} onAction={restore} />}
      {!undo && pullFailed && <Toast text="Kunne ikke opdatere" action="Prøv igen" onAction={refresh} />}
    </div>
  )
}
