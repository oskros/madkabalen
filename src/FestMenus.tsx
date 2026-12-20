import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import type { Household } from './api'
import { ALLERGIES, toggleAllergy, umbrellaLabel } from './allergies'
import { Chip, Segmented, Stepper } from './Controls'
import { dateLabel, today as todayIn } from './dates'
import { coveredBy, dietBase, FOOD_GROUPS, presets, withDiet, type FoodGroup, type Preset } from './diet'
import { Loader, Shuffle } from './icons'
import { loadLeadWords } from './leadWords'
import { RecipeSheet } from './RecipeSheet'
import { ConfirmSheet, Sheet } from './Sheet'
import { capitalise } from './text'
import type { Recipe } from './types'
import { AHEAD_HEADINGS, doAhead, type AheadGroup, type AheadStep } from './festAhead'
import * as menuApi from './festApi'
import { MENUS_CHANGED, type MenuRules } from './festApi'
import { DEFAULT_COURSES, dishCount, KITCHENS, MENU_NAME_MAX, MENU_PEOPLE_MAX, menuCourses, type Candidate, type CourseCounts, type CourseKey, type Menu } from './festModel'
import { BEND_TEXT, bends, pickMenu, swap, type Ctx, type Placed } from './festPicker'
import { portionOf, portionText } from './festPortions'
import { menuShopping } from './festShopping'
import './festmenu.css'


function timeLabel(t: string) {
  const [h, m] = t.split(':')
  return `kl. ${Number(h)}${m && m !== '00' ? `.${m}` : ''}`
}
const whenLabel = (m: Pick<Menu, 'date' | 'serve_at'>) => `${capitalise(dateLabel(m.date))} ${timeLabel(m.serve_at)}`
const retter = (n: number) => `${n} ${n === 1 ? 'ret' : 'retter'}`

export function FestMenus({ household, onClose, onOpenList }: { household: Household; onClose: () => void; onOpenList: (listId: string) => Promise<void> }) {
  const [menus, setMenus] = useState<Menu[] | null>(null)
  const [rules, setRules] = useState<MenuRules | null>(null)
  const [failed, setFailed] = useState(false)
  const [form, setForm] = useState(false)
  const [openId, setOpenId] = useState<string | null>(null)
  const reload = useCallback(() => {
    menuApi.loadMenus().then(setMenus, () => setFailed(true))
  }, [])
  useEffect(() => {
    reload()
    menuApi.menuRules().then(setRules, () => setFailed(true))
    window.addEventListener(MENUS_CHANGED, reload)
    return () => window.removeEventListener(MENUS_CHANGED, reload)
  }, [reload])
  const today = todayIn()
  const coming = (menus ?? []).filter((m) => m.date >= today)
  const past = (menus ?? []).filter((m) => m.date < today).reverse()
  const open = menus?.find((m) => m.id === openId) ?? null
  const ready = menus !== null && rules !== null
  return (
    <>
      <Sheet onClose={onClose} title="Festmenuer" size="xl" className="fest-sheet"
        footer={<button type="button" className="btn primary" disabled={!ready} onClick={() => setForm(true)}>Ny menu</button>}>
        {failed && <p className="hint">Kunne ikke hente menuerne. Prøv igen.</p>}
        {!failed && !ready && <p className="fest-wait"><Loader /></p>}
        {ready && menus.length === 0 && <p className="hint">Ingen menuer.</p>}
        {ready && coming.length > 0 && <MenuGroup title="Kommende" menus={coming} onOpen={setOpenId} />}
        {ready && past.length > 0 && <MenuGroup title="Tidligere" menus={past} onOpen={setOpenId} />}
      </Sheet>
      {form && rules && createPortal(
        <MenuForm household={household} rules={rules} onClose={() => setForm(false)} onCreated={(m) => {
          setMenus((all) => [...(all ?? []), m].sort((a, b) => a.date.localeCompare(b.date)))
          setForm(false)
          setOpenId(m.id)
        }} />, document.body)}
      {open && rules && createPortal(
        <MenuView menu={open} rules={rules} household={household} onClose={() => setOpenId(null)}
          onChange={(m) => setMenus((all) => (all ?? []).map((x) => (x.id === m.id ? m : x)))}
          onDeleted={() => {
            setOpenId(null)
            setMenus((all) => (all ?? []).filter((x) => x.id !== open.id))
          }}
          onOpenList={onOpenList} />, document.body)}
    </>
  )
}

function MenuGroup({ title, menus, onOpen }: { title: string; menus: Menu[]; onOpen: (id: string) => void }) {
  return (
    <section className="fest-group">
      <div className="group-head"><h3>{title}</h3></div>
      <ul className="group">
        {menus.map((m) => (
          <li key={m.id}>
            <button type="button" className="row row-link fest-menu-row" onClick={() => onOpen(m.id)}>
              <span>
                <span className="fest-menu-name">{m.name}</span>
                <small className="row-sub">{whenLabel(m)} · {m.people} pers. · {retter(dishCount(m.courses))}</small>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

const ALL_KITCHENS = ''

/** The focus choices a diet leaves: a vegetarian menu has no fish or meat focus, a pescetarian one no meat. */
function focusAllowed(focus: { main_proteins: string[] | null }, groups: FoodGroup[]) {
  if (!focus.main_proteins) return true
  const need: Record<string, FoodGroup[]> = { fish: ['fish', 'shellfish'], red_meat: ['red_meat'], poultry: ['poultry'], pork: ['pork'] }
  return focus.main_proteins.some((p) => (need[p] ?? []).some((g) => !groups.includes(g)))
}

function MenuForm({ household, rules, onClose, onCreated }: { household: Household; rules: MenuRules; onClose: () => void; onCreated: (m: Menu) => void }) {
  const [name, setName] = useState('')
  const [date, setDate] = useState('')
  const [time, setTime] = useState(household.dinner_time.slice(0, 5))
  const [people, setPeople] = useState<number | null>(null)
  const [counts, setCounts] = useState<CourseCounts>(DEFAULT_COURSES)
  const [focus, setFocus] = useState('blandet')
  const [kitchen, setKitchen] = useState(ALL_KITCHENS)
  const [groups, setGroups] = useState<FoodGroup[]>(household.avoid_groups as FoodGroup[])
  const [allergies, setAllergies] = useState(household.allergies)
  const [avoid, setAvoid] = useState(household.avoid)
  const [tried, setTried] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(false)
  const base = dietBase(groups)
  const focuses = rules.focuses.filter((f) => focusAllowed(f, groups))
  const pickDiet = (p: Preset) => {
    const next = withDiet(groups, p)
    setGroups(next)
    if (!rules.focuses.filter((f) => focusAllowed(f, next)).some((f) => f.focus === focus)) setFocus('blandet')
  }
  const extras = FOOD_GROUPS.filter((g) => groups.includes(g.value) && !coveredBy(base, g.value))
  const missing = !name.trim() || !date || people === null || dishCount(counts) < 1
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setTried(true)
    if (missing || saving) return
    setSaving(true)
    setError(false)
    try {
      const courses = Object.fromEntries(Object.entries(counts).filter(([, n]) => (n ?? 0) > 0))
      onCreated(await menuApi.createMenu({
        name: name.trim(), date, serve_at: time, people: people!, focus, cuisine: kitchen || null, courses,
        avoid_groups: groups, allergies, avoid,
      }))
    } catch {
      setError(true)
      setSaving(false)
    }
  }
  return (
    <Sheet onClose={onClose} title="Ny menu" size="l" tall className="fest-form-sheet"
      footer={<button type="submit" form="fest-form" className="btn primary" disabled={saving}>{saving ? <Loader /> : null}Lav menu</button>}>
      <form id="fest-form" className="fest-form" onSubmit={submit} noValidate>
        <div className="group">
          <label className="row fest-field">
            <span>Navn</span>
            <input className="text-input" value={name} maxLength={MENU_NAME_MAX} onChange={(e) => setName(e.target.value)} aria-invalid={tried && !name.trim()} />
          </label>
          <label className="row fest-field">
            <span>Dato</span>
            <input type="date" className="text-input" value={date} min={todayIn()} onChange={(e) => setDate(e.target.value)} aria-invalid={tried && !date} />
          </label>
          <label className="row fest-field">
            <span>Kl.</span>
            <input type="time" className="text-input" step={900} value={time} onChange={(e) => e.target.value && setTime(e.target.value)} />
          </label>
          <div className="row fest-field">
            <span id="fest-people">Gæster</span>
            <Stepper value={people} min={1} max={MENU_PEOPLE_MAX} start={4} onChange={setPeople} less="Færre gæster" more="Flere gæster" label="Gæster" invalid={tried && people === null} />
          </div>
        </div>

        <div className="group-head"><h3>Retter</h3></div>
        <div className="group">
          {[...rules.types].sort((a, b) => a.position - b.position).map((t) => (
            <div key={t.course} className="row fest-field">
              <span>{t.label}</span>
              <Stepper small value={counts[t.course] ?? 0} min={0} max={t.max_count} onChange={(n) => setCounts((c) => ({ ...c, [t.course]: n }))}
                less={`Færre: ${t.label}`} more={`Flere: ${t.label}`} label={t.label} />
            </div>
          ))}
        </div>

        <div className="group-head"><h3>Tema</h3></div>
        <div className="group group-pad fest-theme">
          <Segmented className="wrap" label="Fokus" value={focus} onChange={setFocus} options={focuses.map((f) => ({ value: f.focus, label: f.label }))} />
          <label className="fest-kitchen">
            <span>Køkken</span>
            <select className="text-input" value={kitchen} onChange={(e) => setKitchen(e.target.value)}>
              <option value={ALL_KITCHENS}>Alle køkkener</option>
              {KITCHENS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
            </select>
          </label>
        </div>

        <div className="group-head"><h3>Kost</h3></div>
        <div className="group group-pad fest-diet">
          <Segmented className="wrap" label="Kost" value={base} onChange={pickDiet} options={presets.map((p) => ({ value: p.value, label: p.label }))} />
          {(extras.length > 0 || avoid.length > 0) && (
            <div className="fest-chips" role="group" aria-label="Spiser ikke">
              {extras.map((g) => <Chip type="button" key={g.value} className="exclude small" on onClick={() => setGroups((gs) => gs.filter((x) => x !== g.value))}>{g.label}</Chip>)}
              {avoid.map((v) => <Chip type="button" key={v} className="exclude small" on onClick={() => setAvoid((a) => a.filter((x) => x !== v))}>{umbrellaLabel(v)}</Chip>)}
            </div>
          )}
          <div className="fest-chips" role="group" aria-label="Allergier">
            {ALLERGIES.map((a) => <Chip type="button" key={a.value} className="small" on={allergies.includes(a.value)} onClick={() => setAllergies((l) => toggleAllergy(l, a.value))}>{a.label}</Chip>)}
          </div>
        </div>
        {tried && missing && <p className="group-note" role="alert">Udfyld navn, dato og gæster.</p>}
        {error && <p className="group-note" role="alert">Kunne ikke gemme. Prøv igen.</p>}
      </form>
    </Sheet>
  )
}

type Loaded = { placed: Placed[]; ctx: Ctx }

async function loadMenu(menu: Menu, rules: MenuRules): Promise<Loaded> {
  const courses = menuCourses(rules.types, menu.courses)
  const saved = await menuApi.menuCourses(menu.id)
  const pools = Object.fromEntries(await Promise.all(courses.map(async (t) => {
    const ids = saved.filter((s) => s.course === t.course && s.recipe_id).map((s) => s.recipe_id!)
    const [pool, own] = await Promise.all([menuApi.coursePool(menu, t.course), ids.length ? menuApi.coursePoolOf(menu, t.course, ids) : Promise.resolve([])])
    const kept = new Set(own.map((r) => r.id))
    return [t.course, [...own, ...pool.filter((r) => !kept.has(r.id))]] as const
  }))) as Partial<Record<CourseKey, Candidate[]>>
  const ctx: Ctx = { types: rules.types, pools, focus: rules.focuses.find((f) => f.focus === menu.focus) }
  if (saved.length === 0) {
    const placed = pickMenu(menu.courses, ctx)
    await menuApi.saveCourses(menu.id, placed.map((p) => ({ course: p.course, slot: p.slot, recipe_id: p.recipe?.id ?? null })))
    return { placed, ctx }
  }
  const placed: Placed[] = courses.flatMap((t) => Array.from({ length: menu.courses[t.course] ?? 0 }, (_, i) => {
    const id = saved.find((s) => s.course === t.course && s.slot === i + 1)?.recipe_id
    return { course: t.course, slot: i + 1, recipe: (id && pools[t.course]?.find((r) => r.id === id)) || null }
  }))
  return { placed, ctx }
}

function MenuView({ menu, rules, household, onClose, onChange, onDeleted, onOpenList }: {
  menu: Menu; rules: MenuRules; household: Household; onClose: () => void; onChange: (m: Menu) => void; onDeleted: () => void; onOpenList: (listId: string) => Promise<void>
}) {
  const [data, setData] = useState<Loaded | null>(null)
  const [failed, setFailed] = useState(false)
  const [seen, setSeen] = useState<Record<string, Set<string>>>({})
  const [busy, setBusy] = useState<string | null>(null)
  const [recipe, setRecipe] = useState<Recipe | null>(null)
  const [ahead, setAhead] = useState(false)
  const [asking, setAsking] = useState(false)
  const [shopping, setShopping] = useState(false)
  const [shopFailed, setShopFailed] = useState(false)
  useEffect(() => {
    let live = true
    loadMenu(menu, rules).then((d) => live && setData(d), () => live && setFailed(true))
    return () => {
      live = false
    }
  }, [menu.id])
  const focus = rules.focuses.find((f) => f.focus === menu.focus)
  const kitchen = KITCHENS.find((k) => k.value === menu.cuisine)
  const meta = [whenLabel(menu), `${menu.people} pers.`, focus && focus.focus !== 'blandet' ? focus.label : null, kitchen?.label].filter(Boolean).join(' · ')

  const sync = async (placed: Placed[], listId: string) => {
    const [lines, leads] = await Promise.all([menuApi.menuGroceryLines(menu.id), loadLeadWords()])
    const staples = new Set(lines.filter((l) => l.shop?.staple && l.name).map((l) => l.name!))
    await menuApi.feedMenuList(menu.id, listId, menuShopping(menu, menu.courses, placed, lines, rules.portions, leads), staples)
  }

  const byt = async (at: Placed) => {
    if (!data) return
    const key = `${at.course}:${at.slot}`
    const shown = seen[key] ?? new Set<string>()
    let next = swap(at, data.placed, data.ctx, shown)
    if (!next && shown.size) next = swap(at, data.placed, data.ctx, new Set())
    if (!next || next.id === at.recipe?.id) return
    setBusy(key)
    const placed = data.placed.map((p) => (p === at ? { ...p, recipe: next } : p))
    setSeen((s) => ({ ...s, [key]: new Set([...shown, ...(at.recipe ? [at.recipe.id] : [])]) }))
    setData({ ...data, placed })
    try {
      await menuApi.saveCourses(menu.id, [{ course: at.course, slot: at.slot, recipe_id: next.id }])
      if (menu.list_id) await sync(placed, menu.list_id)
    } catch {
      setData(data)
    } finally {
      setBusy(null)
    }
  }

  const shop = async () => {
    if (!data) return
    setShopping(true)
    setShopFailed(false)
    try {
      let listId = menu.list_id
      if (!listId) {
        listId = await menuApi.createMenuList(menu)
        onChange({ ...menu, list_id: listId })
      }
      await sync(data.placed, listId)
      await onOpenList(listId)
    } catch {
      setShopFailed(true)
    } finally {
      setShopping(false)
    }
  }

  return (
    <>
      <Sheet onClose={onClose} title={menu.name} size="xl" className="fest-menu-sheet"
        footer={<>
          <button type="button" className="btn" disabled={!data} onClick={() => setAhead(true)}>Forbered</button>
          <button type="button" className="btn primary" disabled={!data || shopping} onClick={shop}>{shopping && <Loader />}Indkøbsliste</button>
        </>}>
        <p className="fest-meta">{meta}</p>
        {failed && <p className="hint">Kunne ikke hente menuen. Prøv igen.</p>}
        {!failed && !data && <p className="fest-wait"><Loader /></p>}
        {data && menuCourses(rules.types, menu.courses).map((t) => (
          <section key={t.course} className="fest-course" aria-label={t.label}>
            <div className="group-head"><h3>{t.label}</h3></div>
            <ul className="group">
              {t.course === 'ost' && <li className="row fest-dish fest-board"><span><span className="fest-dish-name">Ostebord</span></span></li>}
              {data.placed.filter((p) => p.course === t.course).map((p) => {
                const key = `${p.course}:${p.slot}`
                const notes = bends(p, data.placed, data.ctx).map((b) => BEND_TEXT[b])
                return (
                  <li key={key} className="row fest-dish">
                    {p.recipe ? (
                      <>
                        <span>
                          <button type="button" className="fest-dish-name" onClick={() => setRecipe(p.recipe as unknown as Recipe)}>{p.recipe.name}</button>
                          <small className="row-sub">{[portionText(portionOf(p.recipe, p.course, menu.courses, menu.people, rules.portions)), ...notes].join(' · ')}</small>
                        </span>
                        <button type="button" className="btn small edge" aria-label={`Byt ${p.recipe.name}`} disabled={busy !== null} onClick={() => byt(p)}>
                          {busy === key ? <Loader /> : <Shuffle />}Byt
                        </button>
                      </>
                    ) : <span className="row-sub">Ingen ret passer.</span>}
                  </li>
                )
              })}
            </ul>
          </section>
        ))}
        {shopFailed && <p className="group-note" role="alert">Kunne ikke lave listen. Prøv igen.</p>}
        {data && <button type="button" className="link-btn danger fest-delete" onClick={() => setAsking(true)}>Slet menu</button>}
      </Sheet>
      {recipe && <RecipeSheet recipe={recipe} household={household} browse onClose={() => setRecipe(null)} />}
      {ahead && data && <AheadSheet menu={menu} placed={data.placed} rules={rules} onClose={() => setAhead(false)} />}
      {asking && (
        <ConfirmSheet title="Slet menuen?" action="Slet" onClose={() => setAsking(false)} onConfirm={async () => {
          setAsking(false)
          await menuApi.deleteMenu(menu.id).then(onDeleted, () => setFailed(true))
        }}>
          <p>Indkøbslisten bliver.</p>
        </ConfirmSheet>
      )}
    </>
  )
}

const GROUPS: AheadGroup[] = ['dage', 'dagen', 'morgen', 'senere']

function AheadSheet({ menu, placed, rules, onClose }: { menu: Menu; placed: Placed[]; rules: MenuRules; onClose: () => void }) {
  const [steps, setSteps] = useState<AheadStep[] | null>(null)
  const [failed, setFailed] = useState(false)
  const dishes = useMemo(() => placed.filter((p) => p.recipe), [placed])
  useEffect(() => {
    menuApi.waits(dishes.map((p) => p.recipe!.id)).then((w) => {
      const label = (c: CourseKey) => rules.types.find((t) => t.course === c)?.label ?? c
      setSteps(doAhead(menu.date, menu.serve_at, dishes.flatMap((p) => {
        const r = w.get(p.recipe!.id)
        return r ? [{ ...r, name: p.recipe!.name, course: label(p.course), total: p.recipe!.active_minutes + (p.recipe!.passive_minutes ?? 0) }] : []
      })))
    }, () => setFailed(true))
  }, [dishes])
  return (
    <Sheet onClose={onClose} title="Forbered" size="l" className="fest-ahead-sheet">
      {failed && <p className="hint">Kunne ikke hente opskrifterne. Prøv igen.</p>}
      {!failed && !steps && <p className="fest-wait"><Loader /></p>}
      {steps && steps.length === 0 && <p className="hint">Intet at gøre før dagen.</p>}
      {steps && GROUPS.filter((g) => steps.some((s) => s.group === g)).map((g) => (
        <section key={g} className="fest-ahead">
          <div className="group-head"><h3>{AHEAD_HEADINGS[g]}</h3></div>
          <ul className="fest-steps">
            {steps.filter((s) => s.group === g).map((s, i) => (
              <li key={i} className="fest-step">
                <span className="fest-step-when">{s.when}</span>
                <span>
                  <span className="fest-step-dish">{s.dish}</span>
                  <span className="fest-step-text">{s.text}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </Sheet>
  )
}
