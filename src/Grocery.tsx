import { useEffect, useMemo, useReducer, useState } from 'react'
import './grocery.css'
import * as api from './api'
import type { Plan } from './api'
import { buildList, describeAmounts, type Item } from './grocery'
import { createGroceryCache } from './groceryCache'
import { supabase } from './supabase'
import { displayName } from './Week'
import { weekNumber } from './week'
import { hiddenParts, withoutHidden } from './hidden'
import { isStaple } from './staples'
import type { Recipe } from './types'

const groups: { label: string; tone: string; categories: string[] }[] = [
  { label: 'Frugt og grønt', tone: 'produce', categories: ['vegetable', 'fruit'] },
  { label: 'Kød og fisk', tone: 'meat', categories: ['meat', 'fish'] },
  { label: 'Mejeri og æg', tone: 'dairy', categories: ['dairy', 'egg'] },
  { label: 'Kolonial', tone: 'pantry', categories: ['grain', 'legume', 'nut', 'preserved', 'other'] },
]

const cache = createGroceryCache({ lines: api.groceryLines, checks: api.groceryChecks })

export function useGrocery(plan: Plan | null, servings: number, people: number) {
  const planId = plan?.id ?? null
  const slotKey = plan?.slots.map((s) => `${s.main?.id}/${s.side?.id}`).join(',') ?? ''
  const [, rerender] = useReducer((n: number) => n + 1, 0)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => cache.subscribe(rerender), [])

  useEffect(() => {
    setError(null)
    if (planId) cache.refresh(planId, slotKey).catch((e) => setError(e.message))
  }, [planId, slotKey])

  useEffect(() => {
    if (!planId) return
    const channel = supabase
      .channel(`checks-${planId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'grocery_checks', filter: `plan_id=eq.${planId}` }, () => {
        cache.refreshChecks(planId).catch(() => {})
      })
      .subscribe()
    return () => {
      supabase.removeChannel(channel)
    }
  }, [planId])

  const data = planId ? cache.peek(planId, slotKey) : null
  const allLines = data?.lines ?? null
  const lines = useMemo(() => (allLines && plan ? withoutHidden(allLines, plan.slots) : allLines), [allLines, plan])
  const hidden = plan ? hiddenParts(plan.slots).map((h) => h.recipe) : []
  const checked = data?.checked ?? new Set<string>()

  const items = useMemo(() => (lines ? buildList(lines, servings, new Map(), people) : []), [lines, servings, people])
  const dishes = useMemo(() => {
    if (!lines || !plan) return []
    return plan.slots
      .map((s) => ({
        day: s.day,
        parts: [s.main, s.side]
          .filter((r): r is Recipe => r !== null && !r.hidden)
          .map((r) => ({ recipe: r, items: buildList(lines.filter((l) => l.recipe_id === r.id), servings, new Map(), people) })),
      }))
      .filter((d) => d.parts.length > 0)
  }, [lines, plan, servings, people])

  const toBuy = items.filter((i) => !isStaple(i) && i.category !== 'equipment')
  const pantry = items.filter((i) => isStaple(i) && i.category !== 'equipment')
  const tools = items.filter((i) => i.category === 'equipment')
  const done = toBuy.filter((i) => checked.has(i.key)).length

  const toggle = (key: string) => {
    if (!planId) return
    const on = !checked.has(key)
    cache.setChecked(planId, key, on)
    api.setGroceryCheck(planId, key, on).catch((e) => setError(e.message))
  }

  return { loaded: lines !== null, items, toBuy, pantry, tools, done, dishes, hidden, checked, toggle, error }
}

export type GroceryState = ReturnType<typeof useGrocery>

type View = 'kategori' | 'ret'

function useView(): [View, (v: View) => void] {
  const [view, setView] = useState<View>(() => (localStorage.getItem('grocery-view') === 'ret' ? 'ret' : 'kategori'))
  return [view, (v) => {
    localStorage.setItem('grocery-view', v)
    setView(v)
  }]
}

export function GroceryList({ grocery, plan, week, past, onMakePlan }: {
  grocery: GroceryState
  plan: Plan | null
  week: string
  past: boolean
  onMakePlan: () => void
}) {
  const [view, setView] = useView()
  const { items, toBuy, pantry, tools, done, dishes, hidden, checked, toggle, error, loaded } = grocery

  return (
    <>
      {plan?.id && plan.status === 'draft' && !past && <p className="hint grocery-note">Planen er ikke færdig endnu, så listen kan ændre sig.</p>}
      {hidden.map((r) => (
        <p key={r.id} className="hidden-note grocery-hidden">
          <span>{displayName(r.name)} er ikke med på listen.</span>
          {!past && <button className="link-btn" onClick={onMakePlan}>Skift retten i Madplan</button>}
        </p>
      ))}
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
          <p>{past ? `Der blev ikke lavet en plan for uge ${weekNumber(week)}.` : `Der er ingen plan for uge ${weekNumber(week)} endnu.`}</p>
          {!past && <button className="btn primary compact" onClick={onMakePlan}>Lav en plan</button>}
        </div>
      )}
      {error && <p className="error">{error}</p>}
      {plan?.id && !loaded && !error && <p className="hint">Henter varer…</p>}

      <div className={`grocery-grid${view === 'ret' ? ' by-dish' : ''}`}>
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
            {tools.length > 0 && (
              <section className="gcard tone-staple">
                <h2><span>Har du det i køkkenet?</span></h2>
                <ItemList items={tools} checked={checked} toggle={toggle} />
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
    </>
  )
}

// Recipes sometimes leave the exact kind open ("krydderurter efter eget valg"); the recipe's own words let the shopper choose.
const vague = new Set(['krydderurter', 'urter', 'grøntsager', 'blandede grøntsager', 'grønt', 'salat', 'frugt', 'bær', 'nødder', 'kerner', 'ost', 'svampe', 'kål', 'rodfrugter', 'fisk', 'kød', 'krydderier', 'dressing', 'topping', 'pynt'])

function ItemList({ items, checked, toggle }: { items: Item[]; checked: Set<string>; toggle: (k: string) => void }) {
  return (
    <ul className="rows">
      {items.map((i) => (
        <li key={i.key} className={`row${checked.has(i.key) ? ' done' : ''}${isStaple(i) ? ' staple' : ''}`}>
          <label>
            <input type="checkbox" checked={checked.has(i.key)} onChange={() => toggle(i.key)} />
            <span className="row-name">
              {i.name}
              {vague.has(i.key) && i.lines.length > 0 && <small className="row-hint">{[...new Set(i.lines.map((l) => l.trim()))].join(' · ')}</small>}
            </span>
            <span className="row-qty">{describeAmounts(i.key, i.amounts)}</span>
          </label>
        </li>
      ))}
    </ul>
  )
}
