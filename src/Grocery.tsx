import { useEffect, useMemo, useState } from 'react'
import './grocery.css'
import * as api from './api'
import type { GroceryLine, Household, Plan } from './api'
import { buildList, formatAmounts, type Item } from './grocery'
import { supabase } from './supabase'
import { displayName, Tabs, type SavedWeek } from './Week'
import { WeekNav } from './WeekNav'
import { weekNumber, weekRange } from './week'

const groups: { label: string; tone: string; categories: string[] }[] = [
  { label: 'Frugt og grønt', tone: 'produce', categories: ['vegetable', 'fruit'] },
  { label: 'Kød og fisk', tone: 'meat', categories: ['meat', 'fish'] },
  { label: 'Mejeri og æg', tone: 'dairy', categories: ['dairy', 'egg'] },
  { label: 'Kolonial', tone: 'pantry', categories: ['grain', 'legume', 'nut', 'other'] },
  { label: 'Krydderier og olie', tone: 'spice', categories: ['spice', 'oil'] },
]

const staples = new Set(['salt', 'peber', 'sort peber', 'flagesalt', 'vand', 'olie', 'olivenolie', 'rapsolie', 'sukker'])

type View = 'kategori' | 'ret'

function useView(): [View, (v: View) => void] {
  const [view, setView] = useState<View>(() => (localStorage.getItem('grocery-view') === 'ret' ? 'ret' : 'kategori'))
  return [view, (v) => {
    localStorage.setItem('grocery-view', v)
    setView(v)
  }]
}

export function Grocery({ plan, household, week, setWeek, saved }: {
  plan: Plan | null
  household: Household
  week: string
  setWeek: (w: string) => void
  saved: SavedWeek[]
}) {
  const [lines, setLines] = useState<GroceryLine[] | null>(null)
  const [checked, setChecked] = useState<Set<string>>(new Set())
  const [error, setError] = useState<string | null>(null)
  const [view, setView] = useView()
  const planId = plan?.id ?? null
  const slotKey = plan?.slots.map((s) => `${s.main?.id}/${s.side?.id}`).join(',')

  useEffect(() => {
    setLines(null)
    setChecked(new Set())
    setError(null)
    if (!planId) return
    Promise.all([api.groceryLines(planId), api.groceryChecks(planId)])
      .then(([l, c]) => {
        setLines(l)
        setChecked(c)
      })
      .catch((e) => setError(e.message))
    const channel = supabase
      .channel(`checks-${planId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'grocery_checks', filter: `plan_id=eq.${planId}` }, () => {
        api.groceryChecks(planId).then(setChecked).catch(() => {})
      })
      .subscribe()
    return () => {
      supabase.removeChannel(channel)
    }
  }, [planId, slotKey])

  const items = useMemo(() => (lines ? buildList(lines, household.servings, new Map()) : []), [lines, household.servings])
  const dishes = useMemo(() => {
    if (!lines || !plan) return []
    return plan.slots
      .filter((s) => s.main || s.side)
      .map((s) => ({
        day: s.day,
        parts: [s.main, s.side]
          .filter((r) => r !== null)
          .map((r) => ({ recipe: r, items: buildList(lines.filter((l) => l.recipe_id === r.id), household.servings, new Map()) })),
      }))
  }, [lines, plan, household.servings])

  const toBuy = items.filter((i) => !staples.has(i.key))
  const pantry = items.filter((i) => staples.has(i.key))
  const done = toBuy.filter((i) => checked.has(i.key)).length

  const toggle = (key: string) => {
    if (!planId) return
    const on = !checked.has(key)
    setChecked((c) => {
      const n = new Set(c)
      if (on) n.add(key)
      else n.delete(key)
      return n
    })
    api.setGroceryCheck(planId, key, on).catch((e) => setError(e.message))
  }

  return (
    <>
      <header className="week-header">
        <div className="grocery-head">
          <div>
            <h1 className="week-title">Indkøb</h1>
            <p className="week-sub">
              Uge {weekNumber(week)}, {weekRange(week)}
              {plan?.id && plan.status === 'draft' ? ' Planen er ikke færdig endnu.' : ''}
            </p>
          </div>
        </div>
        <WeekNav week={week} setWeek={setWeek} saved={saved} />
      </header>

      {items.length > 0 && (
        <div className="grocery-tools">
          {toBuy.length > 0 && (
            <div className="progress-row">
              <div className="progress" aria-hidden><div style={{ width: `${(done / toBuy.length) * 100}%` }} /></div>
              <span>{done === toBuy.length ? 'Alt er i kurven' : `${done} af ${toBuy.length}`}</span>
            </div>
          )}
          <div className="toggle" role="group" aria-label="Vis efter">
            <button aria-pressed={view === 'kategori'} onClick={() => setView('kategori')}>Kategori</button>
            <button aria-pressed={view === 'ret'} onClick={() => setView('ret')}>Ret</button>
          </div>
        </div>
      )}

      {!plan?.id && (
        <div className="grocery-empty">
          <p>Der er ingen plan for uge {weekNumber(week)} endnu.</p>
          <a className="btn primary" href="#uge">Lav en plan</a>
        </div>
      )}
      {error && <p className="error">{error}</p>}
      {plan?.id && !lines && !error && <p className="hint">Henter varer…</p>}

      <div className="grocery-grid">
        {view === 'kategori' && (
          <>
            {groups.map((g) => {
              const inGroup = toBuy.filter((i) => g.categories.includes(i.category))
              if (inGroup.length === 0) return null
              const left = inGroup.filter((i) => !checked.has(i.key))
              return (
                <section className={`gcard tone-${g.tone}`} key={g.label}>
                  <h2>
                    <span>{g.label}</span>
                    <span className="gcount">{left.length || '✓'}</span>
                  </h2>
                  <ItemList items={[...left, ...inGroup.filter((i) => checked.has(i.key))]} checked={checked} toggle={toggle} />
                </section>
              )
            })}
            {pantry.length > 0 && (
              <section className="gcard tone-staple">
                <h2><span>Har du nok af?</span></h2>
                <ItemList items={pantry} checked={checked} toggle={toggle} />
              </section>
            )}
          </>
        )}

        {view === 'ret' &&
          dishes.map((d) => (
            <section className="gcard dish-card" key={d.day}>
              {d.parts.map((p, i) => (
                <div key={p.recipe.id} className="dish-part">
                  <h2>
                    {i === 0 ? <span className="dish-day">{d.day}</span> : <span className="dish-day plus">+</span>}
                    <span>{displayName(p.recipe.name)}</span>
                  </h2>
                  <ItemList items={p.items} checked={checked} toggle={toggle} />
                </div>
              ))}
            </section>
          ))}
      </div>

      <div className="bar">
        <div className="bar-inner">
          <Tabs current="indkob" />
        </div>
      </div>
    </>
  )
}

function ItemList({ items, checked, toggle }: { items: Item[]; checked: Set<string>; toggle: (k: string) => void }) {
  return (
    <ul className="rows">
      {items.map((i) => (
        <li key={i.key} className={`row${checked.has(i.key) ? ' done' : ''}${staples.has(i.key) ? ' staple' : ''}`}>
          <label>
            <input type="checkbox" checked={checked.has(i.key)} onChange={() => toggle(i.key)} />
            <span className="row-name">{i.name}</span>
            <span className="row-qty">{formatAmounts(i.amounts)}</span>
          </label>
        </li>
      ))}
    </ul>
  )
}
