import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { Household } from './api'
import { ActionStrip } from './ActionStrip'
import { ALLERGIES, toggleAllergy, umbrellaLabel } from './allergies'
import { Chip, Segmented, Stepper } from './Controls'
import { addDays, dateLabel, daysBetween, MONTHS_SHORT, today as todayIn } from './dates'
import { coveredBy, dietBase, FOOD_GROUPS, presets, withDiet, type FoodGroup, type Preset } from './diet'
import { GROUP_WORDS } from '../supabase/functions/_shared/diet'
import { AVOID_MAX } from '../supabase/functions/chat/context'
import { Calendar, Loader, Party, Pencil, Plus, Right, Shuffle, Trash } from './icons'
import { IngredientSearch } from './IngredientSearch'
import { ingredientLabel } from './ingredientNames'
import { MenuItem, MoreMenu } from './MoreMenu'
import { PageHeader } from './PageHeader'
import { RecipeSheet } from './RecipeSheet'
import { festHash } from './route'
import { ConfirmSheet, Sheet } from './Sheet'
import { capitalise } from './text'
import type { Recipe } from './types'
import { useWide } from './media'
import { aheadDays, beforeLabel, doAhead, type AheadStep } from './festAhead'
import * as menuApi from './festApi'
import { MENUS_CHANGED, type MenuRules } from './festApi'
import { editDishes, forgetDishes, loadMenu, rememberDishes, syncList, type Loaded } from './festMenu'
import { DEFAULT_COURSES, dishCount, KITCHENS, MENU_DAYS_AHEAD, MENU_NAME_MAX, MENU_PEOPLE_MAX, menuCourses, type CourseCounts, type Menu } from './festModel'
import { BEND_TEXT, bends, bytNext, repeatOf, type Placed } from './festPicker'
import { portionOf, portionText } from './festPortions'
import './festmenu.css'

function timeLabel(t: string) {
  const [h, m] = t.split(':')
  return `kl. ${Number(h)}${m && m !== '00' ? `.${m}` : ''}`
}
const whenLabel = (m: Pick<Menu, 'date' | 'serve_at'>) => `${capitalise(dateLabel(m.date))} ${timeLabel(m.serve_at)}`
const retter = (n: number) => `${n} ${n === 1 ? 'ret' : 'retter'}`
const gaester = (n: number) => `${n} ${n === 1 ? 'gæst' : 'gæster'}`

function DishName({ id, name }: { id: string; name: string }) {
  const cut = name.lastIndexOf(' ') + 1
  return (
    <span id={id} className="fest-dish-name">
      {name.slice(0, cut)}
      <span className="fest-dish-end">{name.slice(cut)}<span className="fest-dish-go" aria-hidden="true"><Right /></span></span>
    </span>
  )
}

const SOON_DAYS = 14
function countdown(date: string, today: string): string | null {
  const d = daysBetween(today, date)
  if (d < 0 || d > SOON_DAYS) return null
  return d === 0 ? 'I dag' : d === 1 ? 'I morgen' : `Om ${d} dage`
}

/** Opened from the list, Back on a menu goes back to it; opened from a link, it goes to the list. */
let fromList = false

export function FestPage({ household, id, admin, onOpenList }: { household: Household; id: string; admin: boolean | null; onOpenList: (listId: string) => Promise<void> }) {
  const [menus, setMenus] = useState<Menu[] | null>(null)
  const [rules, setRules] = useState<MenuRules | null>(null)
  const [offline, setOffline] = useState(false)
  const [failed, setFailed] = useState(false)
  const [form, setForm] = useState(false)
  const load = useCallback(() => {
    setFailed(false)
    menuApi.loadMenus(household.id).then((r) => {
      setMenus(r.menus)
      setRules(r.rules)
      setOffline(r.offline)
    }, () => setFailed(true))
  }, [household.id])
  useEffect(() => {
    if (admin === false) location.replace('#madplan')
  }, [admin])
  useEffect(() => {
    if (!admin) return
    load()
    window.addEventListener(MENUS_CHANGED, load)
    window.addEventListener('online', load)
    return () => {
      window.removeEventListener(MENUS_CHANGED, load)
      window.removeEventListener('online', load)
    }
  }, [load, admin])
  useEffect(() => {
    if (id === '') fromList = false
  }, [id])
  if (!admin) return null
  const ready = menus !== null && rules !== null
  const open = id ? menus?.find((m) => m.id === id) : undefined
  return (
    <div className="fest-page">
      {id === '' ? (
        <MenuList menus={menus} failed={failed} offline={offline} ready={ready} onRetry={load} onNew={() => setForm(true)} />
      ) : open && rules ? (
        <MenuPage key={open.id} menu={open} rules={rules} household={household} offline={offline} onOpenList={onOpenList}
          onChange={(m) => setMenus((all) => (all ?? []).map((x) => (x.id === m.id ? m : x)))}
          onDeleted={() => {
            setMenus((all) => (all ?? []).filter((x) => x.id !== open.id))
            location.replace(festHash())
          }} />
      ) : failed ? (
        <>
          <MenuHeader title={'\u00a0'} />
          <Failed text="Kunne ikke hente menuen." onRetry={load} />
        </>
      ) : ready ? (
        <>
          <MenuHeader title="Festmenuer" />
          <div className="fest-gone">
            <p>Menuen findes ikke længere.</p>
            <a className="btn compact" href={festHash()}>Til festmenuer</a>
          </div>
        </>
      ) : (
        <>
          <MenuHeader title={'\u00a0'} />
          <CardSkeleton />
        </>
      )}
      {form && rules && createPortal(
        <MenuForm household={household} rules={rules} onClose={() => setForm(false)} onSave={async (fields) => {
          const m = await menuApi.createMenu(fields)
          setMenus((all) => [...(all ?? []), m].sort((a, b) => a.date.localeCompare(b.date)))
          setForm(false)
          fromList = true
          location.hash = festHash(m.id)
        }} />, document.body)}
    </div>
  )
}

function Failed({ text, onRetry }: { text: string; onRetry: () => void }) {
  return (
    <div className="fest-failed" role="alert">
      <p>{text}</p>
      <button type="button" className="btn small" onClick={onRetry}>Prøv igen</button>
    </div>
  )
}

const OfflineChip = () => <span className="fest-status">Offline</span>

function ListSkeleton() {
  return (
    <ul className="fest-rows" role="status" aria-label="Henter menuer">
      {[0, 1, 2].map((i) => (
        <li key={i} className="fest-row fest-skel-row" aria-hidden="true">
          <span className="fest-tile" />
          <span className="fest-row-text"><span className="fest-skel" style={{ width: `${54 - i * 8}%` }} /><span className="fest-skel short" /></span>
        </li>
      ))}
    </ul>
  )
}

function MenuList({ menus, failed, offline, ready, onRetry, onNew }: { menus: Menu[] | null; failed: boolean; offline: boolean; ready: boolean; onRetry: () => void; onNew: () => void }) {
  const today = todayIn()
  const coming = (menus ?? []).filter((m) => m.date >= today)
  const past = (menus ?? []).filter((m) => m.date < today).reverse()
  return (
    <>
      <PageHeader title="Festmenuer" sub={offline ? <OfflineChip /> : undefined} />
      {failed && <Failed text={navigator.onLine ? 'Kunne ikke hente menuerne.' : 'Ingen forbindelse.'} onRetry={onRetry} />}
      {!failed && !ready && <ListSkeleton />}
      {ready && menus!.length === 0 && (
        <div className="fest-empty">
          <span className="fest-empty-tile" aria-hidden="true"><Party /></span>
          <p>Ingen menuer.</p>
          <p>Retter, indkøbsliste og forberedelse.</p>
          <button type="button" className="btn primary" disabled={offline} onClick={onNew}><Plus />Ny menu</button>
        </div>
      )}
      {ready && coming.length > 0 && <MenuGroup title="Kommende" menus={coming} today={today} />}
      {ready && past.length > 0 && <MenuGroup title="Tidligere" menus={past} today={today} />}
      {!(ready && menus!.length === 0) && (
        <ActionStrip docked>
          <button type="button" className="btn primary" disabled={!ready || offline} onClick={onNew}><Plus />Ny menu</button>
        </ActionStrip>
      )}
    </>
  )
}

function MenuGroup({ title, menus, today }: { title: string; menus: Menu[]; today: string }) {
  return (
    <section className="fest-group" aria-label={title}>
      <h2 className="fest-group-head">{title}</h2>
      <ul className="fest-rows">
        {menus.map((m) => {
          const soon = countdown(m.date, today)
          return (
            <li key={m.id}>
              <a className="fest-row" href={festHash(m.id)} onClick={() => {
                fromList = true
              }}>
                <span className="fest-tile" aria-hidden="true">
                  <strong>{Number(m.date.slice(8, 10))}</strong>
                  <small>{MONTHS_SHORT[Number(m.date.slice(5, 7)) - 1]}</small>
                </span>
                <span className="fest-row-text">
                  <span className="fest-row-name">{m.name}</span>
                  <small className="fest-row-sub">
                    <span className="sr-only">{dateLabel(m.date)}, </span>
                    {soon ? <span className="fest-soon">{soon}</span> : capitalise(timeLabel(m.serve_at))}
                    {` · ${gaester(m.people)} · ${retter(dishCount(m.courses))}`}
                  </small>
                </span>
                <Right />
              </a>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function MenuHeader({ title, sub, trail }: { title: string; sub?: ReactNode; trail?: ReactNode }) {
  return (
    <PageHeader className="fest-head" title={title} sub={sub} trail={trail} clamp trailTop
      back={{ label: 'Festmenuer', name: 'Tilbage til Festmenuer', onClick: () => {
        if (fromList) history.back()
        else location.replace(festHash())
        fromList = false
      } }} />
  )
}

const ALL_KITCHENS = ''

/** The focus choices a diet leaves: a vegetarian menu has no fish or meat focus, a pescetarian one no meat. The diet, not the focus, makes a menu vegetarian. */
function focusAllowed(focus: MenuRules['focuses'][number], groups: FoodGroup[]) {
  if (focus.vegetarian) return false
  if (!focus.main_proteins) return true
  const need: Record<string, FoodGroup[]> = { fish: ['fish', 'shellfish'], red_meat: ['red_meat'], poultry: ['poultry'], pork: ['pork'] }
  return focus.main_proteins.some((p) => (need[p] ?? []).some((g) => !groups.includes(g)))
}

const TIMES = Array.from({ length: (24 - 6) * 4 }, (_, i) => `${String(6 + Math.floor(i / 4)).padStart(2, '0')}:${String((i % 4) * 15).padStart(2, '0')}`)

type Fields = menuApi.NewMenu

/** A menu made before the theme lost Vegetar keeps its dishes: Blandet with a vegetarian diet. */
function startOf(menu: Menu | undefined, household: Household, rules: MenuRules): Omit<Fields, 'people'> & { people: number | null } {
  if (!menu) {
    return { name: '', date: '', serve_at: household.dinner_time.slice(0, 5), people: null, courses: DEFAULT_COURSES, focus: 'blandet', cuisine: null, avoid_groups: household.avoid_groups, allergies: household.allergies, avoid: household.avoid }
  }
  const veg = rules.focuses.find((f) => f.focus === menu.focus)?.vegetarian ?? false
  return {
    ...menu, serve_at: menu.serve_at.slice(0, 5), focus: veg ? 'blandet' : menu.focus,
    avoid_groups: veg ? withDiet(menu.avoid_groups as FoodGroup[], 'vegetarian') : menu.avoid_groups,
  }
}

function MenuForm({ household, rules, menu, onClose, onSave }: { household: Household; rules: MenuRules; menu?: Menu; onClose: () => void; onSave: (fields: Fields) => Promise<void> }) {
  const [start] = useState(() => startOf(menu, household, rules))
  const [name, setName] = useState(start.name)
  const [date, setDate] = useState(start.date)
  const [time, setTime] = useState(start.serve_at)
  const [people, setPeople] = useState<number | null>(start.people)
  const [counts, setCounts] = useState<CourseCounts>(start.courses)
  const [focus, setFocus] = useState(start.focus)
  const [kitchen, setKitchen] = useState(start.cuisine ?? ALL_KITCHENS)
  const [groups, setGroups] = useState<FoodGroup[]>(start.avoid_groups as FoodGroup[])
  const [allergies, setAllergies] = useState(start.allergies as Household['allergies'])
  const [avoid, setAvoid] = useState(start.avoid)
  const [searching, setSearching] = useState(false)
  const [tried, setTried] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const nameRef = useRef<HTMLInputElement>(null)
  const dateRef = useRef<HTMLButtonElement>(null)
  const pickerRef = useRef<HTMLInputElement>(null)
  const peopleRef = useRef<HTMLDivElement>(null)
  const coursesRef = useRef<HTMLDivElement>(null)
  const base = dietBase(groups)
  const focuses = rules.focuses.filter((f) => focusAllowed(f, groups))
  const pickDiet = (p: Preset) => {
    const next = withDiet(groups, p)
    setGroups(next)
    if (!rules.focuses.filter((f) => focusAllowed(f, next)).some((f) => f.focus === focus)) setFocus('blandet')
  }
  const toggleGroup = (g: FoodGroup) => setGroups((gs) => (gs.includes(g) ? gs.filter((x) => x !== g) : [...gs, g]))
  const others = FOOD_GROUPS.filter((g) => !coveredBy(base, g.value))
  const missing = [!name.trim() && 'navn', !date && 'dato', people === null && 'gæster'].filter((x): x is string => !!x)
  const noCourses = dishCount(counts) < 1
  const lastDate = addDays(todayIn(), MENU_DAYS_AHEAD)
  const pastDate = !!date && date < todayIn() && date !== menu?.date
  const farDate = !!date && date > lastDate && date !== menu?.date
  const fields = (): Fields => ({
    name: name.trim(), date, serve_at: time, people: people!, focus, cuisine: kitchen || null,
    courses: Object.fromEntries(Object.entries(counts).filter(([, n]) => (n ?? 0) > 0)), avoid_groups: groups, allergies, avoid,
  })
  const dirty = JSON.stringify({ name, date, time, people, counts, focus, kitchen, groups, allergies, avoid }) !== JSON.stringify({
    name: start.name, date: start.date, time: start.serve_at, people: start.people, counts: start.courses, focus: start.focus, kitchen: start.cuisine ?? ALL_KITCHENS, groups: start.avoid_groups, allergies: start.allergies, avoid: start.avoid,
  })
  const close = () => {
    if (dirty && !saving) setLeaving(true)
    else onClose()
  }
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setTried(true)
    if (saving) return
    if (missing.length || noCourses || pastDate || farDate) {
      const first = !name.trim() ? nameRef.current : !date || pastDate || farDate ? dateRef.current : people === null ? peopleRef.current?.querySelector('button:not(:disabled)') : coursesRef.current?.querySelector('button:not(:disabled)')
      ;(first as HTMLElement | null | undefined)?.focus()
      return
    }
    setSaving(true)
    setError(false)
    try {
      await onSave(fields())
    } catch {
      setError(true)
      setSaving(false)
    }
  }
  const sortedTypes = [...rules.types].sort((a, b) => a.position - b.position)
  return (
    <>
      <Sheet onClose={close} title={menu ? 'Redigér menu' : 'Ny menu'} size="l" page className="fest-form-sheet"
        footer={<button type="submit" form="fest-form" className="btn primary" disabled={saving}>{saving ? <Loader /> : null}{menu ? 'Gem' : 'Lav menu'}</button>}>
        <form id="fest-form" className="fest-form" onSubmit={submit} noValidate>
          <div className="group">
            <label className="row fest-field">
              <span>Navn</span>
              <input ref={nameRef} className="text-input" value={name} maxLength={MENU_NAME_MAX} placeholder="Fx Nytår" onChange={(e) => setName(e.target.value)} aria-invalid={tried && !name.trim()} />
            </label>
            <div className="row fest-field">
              <span id="fest-when">Hvornår</span>
              <span className="fest-when">
                <span className="fest-date">
                  <button ref={dateRef} type="button" className={`text-input fest-date-btn${date ? '' : ' unset'}`} aria-label={date ? `Dato: ${capitalise(dateLabel(date))}` : 'Dato'}
                    aria-invalid={tried && (!date || pastDate || farDate)} onClick={() => openPicker(pickerRef.current)}>
                    <Calendar /><span>{date ? capitalise(dateLabel(date)) : 'Vælg dato'}</span>
                  </button>
                  <input ref={pickerRef} type="date" className="fest-date-input" tabIndex={-1} aria-hidden value={date} min={menu && menu.date < todayIn() ? menu.date : todayIn()} max={lastDate} onChange={(e) => setDate(e.target.value)} />
                </span>
                <select className="text-input" aria-label="Kl." value={time} onChange={(e) => setTime(e.target.value)}>
                  {(TIMES.includes(time) ? TIMES : [...TIMES, time].sort()).map((t) => <option key={t} value={t}>{t.replace(':', '.')}</option>)}
                </select>
              </span>
            </div>
            <div className="row fest-field" ref={peopleRef}>
              <span>Gæster</span>
              <Stepper value={people} min={1} max={MENU_PEOPLE_MAX} start={4} onChange={setPeople} less="Færre gæster" more="Flere gæster" label="Gæster" unset="Vælg" invalid={tried && people === null} />
            </div>
          </div>

          <h3 className="fest-form-head">Retter</h3>
          <div className="group" ref={coursesRef}>
            {sortedTypes.map((t) => (
              <div key={t.course} className="row fest-field">
                <span>{t.label}</span>
                <Stepper small value={counts[t.course] ?? 0} min={0} max={t.max_count} onChange={(n) => setCounts((c) => ({ ...c, [t.course]: n }))}
                  less={`Færre: ${t.label}`} more={`Flere: ${t.label}`} label={t.label} />
              </div>
            ))}
          </div>

          <h3 className="fest-form-head">Tema</h3>
          <div className="group group-pad fest-theme">
            {focuses.length > 1 && <div className="fest-chips" role="group" aria-label="Tema">
              {focuses.map((f) => <Chip type="button" key={f.focus} on={focus === f.focus} onClick={() => setFocus(f.focus)}>{f.label}</Chip>)}
            </div>}
            <label className="fest-field fest-kitchen">
              <span>Køkken</span>
              <select className="text-input" value={kitchen} onChange={(e) => setKitchen(e.target.value)}>
                <option value={ALL_KITCHENS}>Alle køkkener</option>
                {KITCHENS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
              </select>
            </label>
          </div>

          <h3 className="fest-form-head">Kost</h3>
          <div className="group group-pad fest-diet">
            <Segmented className="wrap" label="Kost" value={base} onChange={pickDiet} options={presets.map((p) => ({ value: p.value, label: p.label }))} />
            <h4 className="fest-sub" id="fest-skip">Spiser ikke</h4>
            <div className="fest-chips" role="group" aria-labelledby="fest-skip">
              {others.map((g) => <Chip type="button" key={g.value} className="exclude small" on={groups.includes(g.value)} onClick={() => toggleGroup(g.value)}>{g.label}</Chip>)}
              {avoid.map((v) => <Chip type="button" key={v} className="exclude small" on onClick={() => setAvoid((a) => a.filter((x) => x !== v))}>{umbrellaLabel(v)}</Chip>)}
              {!searching && (
                <button type="button" className="chip small with-icon" onClick={() => setSearching(true)} disabled={avoid.length >= AVOID_MAX}><Plus />Ingrediens</button>
              )}
            </div>
            {searching && (
              <IngredientSearch label="Spiser ikke" searchLabel="Søg ingrediens, gæsterne ikke spiser" selected={avoid} max={AVOID_MAX}
                onToggle={(v) => setAvoid((a) => (a.includes(v) ? a.filter((x) => x !== v) : [...a, v].slice(0, AVOID_MAX)))}
                umbrellas fitKeyboard exclude chips={false} autoFocus onClose={() => setSearching(false)} />
            )}
            <h4 className="fest-sub" id="fest-allergies">Allergier</h4>
            <div className="fest-chips" role="group" aria-labelledby="fest-allergies">
              {ALLERGIES.map((a) => <Chip type="button" key={a.value} className="small" on={allergies.includes(a.value)} onClick={() => setAllergies((l) => toggleAllergy(l, a.value))}>{a.label}</Chip>)}
            </div>
          </div>
          {tried && missing.length > 0 && <p className="group-note" role="alert">Udfyld {missing.length > 1 ? `${missing.slice(0, -1).join(', ')} og ${missing.at(-1)}` : missing[0]}.</p>}
          {tried && pastDate && <p className="group-note" role="alert">Vælg en dato fra i dag.</p>}
          {tried && farDate && <p className="group-note" role="alert">Vælg en dato inden for et år.</p>}
          {tried && noCourses && <p className="group-note" role="alert">Vælg mindst én ret.</p>}
          {error && <p className="group-note" role="alert">Kunne ikke gemme. Prøv igen.</p>}
        </form>
      </Sheet>
      {leaving && (
        <ConfirmSheet title={menu ? 'Kassér ændringerne?' : 'Kassér menuen?'} action="Kassér" onClose={() => setLeaving(false)} onConfirm={() => {
          setLeaving(false)
          onClose()
        }} />
      )}
    </>
  )
}

function CardSkeleton() {
  return (
    <div className="fest-card" role="status" aria-label="Henter menuen">
      {[0, 1, 2].map((i) => (
        <div key={i} className="fest-course" aria-hidden="true">
          <span className="fest-skel short" />
          <span className="fest-skel" style={{ width: `${70 - i * 12}%` }} />
        </div>
      ))}
    </div>
  )
}

function repeatText(r: ReturnType<typeof repeatOf>): string | null {
  if (!r) return null
  return 'key' in r ? `${ingredientLabel(r.key)} igen` : `${capitalise(GROUP_WORDS[r.protein as FoodGroup] ?? r.protein)} igen`
}

function useAhead(menu: Menu, placed: Placed[] | null, rules: MenuRules) {
  const [steps, setSteps] = useState<AheadStep[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const dishes = useMemo(() => (placed ?? []).filter((p) => p.recipe), [placed])
  const ids = dishes.map((p) => p.recipe!.id).join(',')
  useEffect(() => {
    if (!placed) return
    let live = true
    setFailed(false)
    menuApi.waits(dishes.map((p) => p.recipe!.id)).then((w) => {
      if (!live) return
      const label = (c: string) => rules.types.find((t) => t.course === c)?.label ?? c
      setSteps(doAhead(menu.date, menu.serve_at, dishes.flatMap((p) => {
        const r = w.get(p.recipe!.id)
        return r ? [{ ...r, name: p.recipe!.name, course: label(p.course), total: p.recipe!.active_minutes + (p.recipe!.passive_minutes ?? 0) }] : []
      })))
    }, () => live && setFailed(true))
    return () => {
      live = false
    }
  }, [ids, menu.date, menu.serve_at, attempt, placed === null])
  return { steps, failed, retry: () => setAttempt((n) => n + 1) }
}

function AheadList({ ahead }: { ahead: ReturnType<typeof useAhead> }) {
  if (ahead.failed) return <Failed text="Kunne ikke hente opskrifterne." onRetry={ahead.retry} />
  if (!ahead.steps) return <p className="hint fest-loading"><Loader />Henter…</p>
  if (ahead.steps.length === 0) return <p className="hint">Intet at forberede.</p>
  const today = todayIn()
  return (
    <div className="fest-ahead">
      {aheadDays(ahead.steps).map((d) => (
        <section key={d.day} className="fest-day" aria-label={capitalise(dateLabel(d.day))}>
          <h3 className="fest-day-head"><time dateTime={d.day}>{capitalise(dateLabel(d.day))}</time><small>{beforeLabel(d.before)}</small></h3>
          <ul className="fest-steps">
            {d.steps.map((s, i) => (
              <li key={i} className="fest-step">
                {s.time && <span className="fest-step-when">{s.time}</span>}
                <span className="fest-step-what">
                  <span className="fest-step-dish">{s.dish}</span>
                  <span className="fest-step-text">{s.text}</span>
                  {s.day < today && <span className="fest-soon fest-step-late">For sent</span>}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}

function MenuPage({ menu, rules, household, offline: listOffline, onChange, onDeleted, onOpenList }: {
  menu: Menu; rules: MenuRules; household: Household; offline: boolean; onChange: (m: Menu) => void; onDeleted: () => void; onOpenList: (listId: string) => Promise<void>
}) {
  const wide = useWide()
  const [data, setData] = useState<Loaded | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [seen, setSeen] = useState<Record<string, Set<string>>>({})
  const [busy, setBusy] = useState<string | null>(null)
  const [bytFailed, setBytFailed] = useState<string | null>(null)
  const [listStale, setListStale] = useState(false)
  const [recipe, setRecipe] = useState<Placed | null>(null)
  const [aheadOpen, setAheadOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  const [asking, setAsking] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [deleteFailed, setDeleteFailed] = useState(false)
  const [shopping, setShopping] = useState(false)
  const [shopFailed, setShopFailed] = useState(false)
  useEffect(() => {
    let live = true
    setFailed(false)
    loadMenu(menu, rules, household.id).then((d) => live && setData(d), () => live && setFailed(true))
    return () => {
      live = false
    }
  }, [menu.id, attempt])
  const ahead = useAhead(menu, data?.placed ?? null, rules)
  const past = menu.date < todayIn()
  const offline = listOffline || !!data?.offline
  const canByt = !past && !offline
  const focus = rules.focuses.find((f) => f.focus === menu.focus)
  const kitchen = KITCHENS.find((k) => k.value === menu.cuisine)
  const meta = (
    <>
      {[whenLabel(menu), gaester(menu.people), focus && focus.focus !== 'blandet' ? focus.label : null, kitchen?.label].filter((t): t is string => !!t).map((t, i, all) => (
        <Fragment key={t}>
          {i > 0 && ' '}
          <span className={i === 0 ? 'fest-meta-part fest-meta-when' : 'fest-meta-part'}>{t}{i < all.length - 1 && <span className="fest-meta-dot"> ·</span>}</span>
        </Fragment>
      ))}
      {offline && <> <OfflineChip /></>}
    </>
  )

  const sync = async (placed: Placed[], m: Menu = menu) => {
    if (!m.list_id) return
    setListStale(false)
    try {
      await syncList(m, placed, rules, m.list_id)
    } catch {
      setListStale(true)
    }
  }

  const byt = async (at: Placed) => {
    if (!data) return
    const key = `${at.course}:${at.slot}`
    const step = bytNext(at, data.placed, data.ctx, seen[key] ?? new Set())
    if (!step.next || step.next.id === at.recipe?.id) return
    setBusy(key)
    setBytFailed(null)
    const placed = data.placed.map((p) => (p === at ? { ...p, recipe: step.next } : p))
    setData({ ...data, placed })
    try {
      await menuApi.saveCourses(menu.id, [{ course: at.course, slot: at.slot, recipe_id: step.next.id }])
    } catch {
      setData(data)
      setBytFailed(key)
      setBusy(null)
      return
    }
    setSeen((s) => ({ ...s, [key]: step.seen }))
    rememberDishes(household.id, menu.id, placed)
    await sync(placed)
    setBusy(null)
  }

  const shop = async () => {
    if (!data) return
    if (past || offline) {
      if (menu.list_id) await onOpenList(menu.list_id)
      return
    }
    setShopping(true)
    setShopFailed(false)
    try {
      let listId = menu.list_id
      if (!listId) {
        listId = await menuApi.createMenuList(menu)
        onChange({ ...menu, list_id: listId })
      }
      await syncList(menu, data.placed, rules, listId)
      await onOpenList(listId)
    } catch {
      setShopFailed(true)
    } finally {
      setShopping(false)
    }
  }

  const saveEdit = async (fields: Fields) => {
    const next = await menuApi.updateMenu(menu.id, fields)
    if (next.list_id && next.name !== menu.name) await menuApi.renameList(next.list_id, next.name).catch(() => {})
    onChange(next)
    setEditing(false)
    if (!data) return
    setData(null)
    let placed: Loaded
    try {
      placed = await editDishes(menu, next, data, rules)
    } catch {
      setAttempt((n) => n + 1)
      return
    }
    setData(placed)
    setSeen({})
    rememberDishes(household.id, menu.id, placed.placed)
    await sync(placed.placed, next)
  }

  const portion = (p: Placed) => portionOf(p.recipe!, p.course, menu.courses, menu.people, rules.portions)
  const sheetServingsOf = (p: Placed) => {
    const at = portion(p)
    if (!at.batch) return at.servings
    return at.servings > 1 && p.recipe!.pairing.batch_servings ? at.servings * p.recipe!.pairing.batch_servings : undefined
  }
  const card = data && (
    <div className="fest-card">
      {menuCourses(rules.types, menu.courses).map((t) => (
        <section key={t.course} className="fest-course" aria-label={t.label}>
          <h3 className="fest-course-name">{t.label}</h3>
          <ul className="fest-dishes">
            {data.placed.filter((p) => p.course === t.course).map((p) => {
              const key = `${p.course}:${p.slot}`
              const board = t.course === 'ost' && p.slot === 1
              const again = repeatText(repeatOf(p, data.placed, data.ctx))
              const notes = bends(p, data.placed, data.ctx).filter((b) => b !== 'repeat').map((b) => BEND_TEXT[b as keyof typeof BEND_TEXT])
              return (
                <li key={key} className="fest-dish">
                  <div className="fest-dish-text">
                    {p.recipe ? (
                      <button type="button" className="fest-dish-open" aria-labelledby={`${key}-name`} aria-describedby={`${key}-sub`} onClick={() => setRecipe(p)}>
                        <span className="fest-dish-line">
                          {board && <span className="fest-board">Ostebord · </span>}
                          <DishName id={`${key}-name`} name={p.recipe.name} />
                        </span>
                        <span id={`${key}-sub`} className="fest-dish-sub">{[portionText(portion(p)), again, ...notes].filter(Boolean).join(' · ')}</span>
                      </button>
                    ) : board ? <p className="fest-dish-line fest-board">Ostebord</p> : <p className="fest-dish-line fest-none">Ingen ret passer.</p>}
                    {bytFailed === key && <small className="fest-error" role="alert">Kunne ikke bytte.</small>}
                  </div>
                  {canByt && (p.recipe || (data.ctx.pools[p.course]?.length ?? 0) > 0) && (
                    <button type="button" className="icon-btn fest-byt" aria-label={board ? 'Byt tilbehør' : 'Byt'} title={board ? 'Byt tilbehør' : 'Byt'} disabled={busy !== null} onClick={() => byt(p)}>
                      {busy === key ? <Loader /> : <Shuffle />}
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )
  const empty = ahead.steps !== null && ahead.steps.length === 0
  return (
    <>
      <MenuHeader title={menu.name} sub={meta} trail={(
        <MoreMenu label="Mere" raised>
          {!past && <MenuItem icon={<Pencil />} disabled={!data || offline} onClick={() => setEditing(true)}>Redigér</MenuItem>}
          <MenuItem icon={<Trash />} danger disabled={offline} onClick={() => setAsking(true)}>Slet</MenuItem>
        </MoreMenu>
      )} />
      <div className="fest-layout">
        <div className="fest-main">
          {wide && <h2 className="fest-col-head">Menu</h2>}
          {failed && <Failed text={navigator.onLine ? 'Kunne ikke hente menuen.' : 'Ingen forbindelse.'} onRetry={() => setAttempt((n) => n + 1)} />}
          {!failed && !data && <CardSkeleton />}
          {card}
          {listStale && (
            <div className="fest-failed" role="alert">
              <p>Listen er ikke opdateret.</p>
              <button type="button" className="btn small" onClick={() => data && sync(data.placed)}>Prøv igen</button>
            </div>
          )}
          {shopFailed && <p className="fest-error" role="alert">Kunne ikke lave listen. Prøv igen.</p>}
          {!wide && data && empty && <p className="hint fest-nothing">Intet at forberede.</p>}
        </div>
        {wide && data && (
          <aside className="fest-aside" aria-labelledby="fest-ahead-head">
            <h2 id="fest-ahead-head" className="fest-col-head">Forbered</h2>
            <AheadList ahead={ahead} />
          </aside>
        )}
      </div>
      {data && (!past || menu.list_id) && (
        <ActionStrip docked>
          {!wide && !empty && <button type="button" className="btn" disabled={!ahead.steps && !ahead.failed} onClick={() => setAheadOpen(true)}>Forbered</button>}
          <button type="button" className="btn primary" disabled={shopping || ((past || offline) && !menu.list_id)} onClick={shop}>{shopping && <Loader />}Indkøbsliste</button>
        </ActionStrip>
      )}
      {recipe?.recipe && (
        <RecipeSheet recipe={recipe.recipe as unknown as Recipe} household={household} servings={sheetServingsOf(recipe)} pieces={portion(recipe).pieces} browse onClose={() => setRecipe(null)} />
      )}
      {aheadOpen && createPortal(
        <Sheet onClose={() => setAheadOpen(false)} title="Forbered" size="l" page className="fest-ahead-sheet">
          <AheadList ahead={ahead} />
        </Sheet>, document.body)}
      {editing && createPortal(
        <MenuForm household={household} rules={rules} menu={menu} onClose={() => setEditing(false)} onSave={saveEdit} />, document.body)}
      {asking && (
        <ConfirmSheet title="Slet menuen?" action={<>{deleting && <Loader />}Slet</>} disabled={deleting} onClose={() => {
          if (deleting) return
          setAsking(false)
          setDeleteFailed(false)
        }} onConfirm={async () => {
          setDeleting(true)
          setDeleteFailed(false)
          try {
            await menuApi.deleteMenu(menu.id)
          } catch {
            setDeleting(false)
            setDeleteFailed(true)
            return
          }
          forgetDishes(household.id, menu.id)
          setAsking(false)
          onDeleted()
        }}>
          <p className="confirm-text">Indkøbslisten bliver.</p>
          {deleteFailed && <p className="fest-error" role="alert">Kunne ikke slette. Prøv igen.</p>}
        </ConfirmSheet>
      )}
    </>
  )
}

function openPicker(input: HTMLInputElement | null) {
  if (!input) return
  try {
    input.showPicker()
  } catch {
    input.focus()
    input.click()
  }
}
