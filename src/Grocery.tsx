import { useEffect, useMemo, useState } from 'react'
import * as api from './api'
import type { GroceryLine, Household, Plan } from './api'
import { buildList, formatAmounts, type Item } from './grocery'
import { supabase } from './supabase'
import { Tabs } from './Week'
import { weekNumber } from './week'

const groups: { label: string; categories: string[] }[] = [
  { label: 'Frugt og grønt', categories: ['vegetable', 'fruit'] },
  { label: 'Kød og fisk', categories: ['meat', 'fish'] },
  { label: 'Mejeri og æg', categories: ['dairy', 'egg'] },
  { label: 'Kolonial', categories: ['grain', 'legume', 'nut', 'other'] },
  { label: 'Krydderier og olie', categories: ['spice', 'oil'] },
]

const staples = new Set(['salt', 'peber', 'sort peber', 'flagesalt', 'vand', 'olie', 'olivenolie', 'rapsolie', 'sukker'])

export function Grocery({ plan, household }: { plan: Plan | null; household: Household }) {
  const [lines, setLines] = useState<GroceryLine[] | null>(null)
  const [checked, setChecked] = useState<Set<string>>(new Set())
  const [error, setError] = useState<string | null>(null)
  const planId = plan?.id ?? null
  const slotKey = plan?.slots.map((s) => `${s.main?.id}/${s.side?.id}`).join(',')

  useEffect(() => {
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

  const items = useMemo(() => {
    if (!lines || !plan) return []
    const dayOf = new Map<string, number>()
    for (const s of plan.slots) {
      if (s.main) dayOf.set(s.main.id, s.day)
      if (s.side) dayOf.set(s.side.id, s.day)
    }
    return buildList(lines, household.servings, dayOf)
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
      <h1 className="page-title">Indkøb</h1>
      {plan && <p className="week-sub">Uge {weekNumber(plan.week)}, til {household.servings}{plan.status === 'draft' ? '. Planen er ikke låst endnu.' : ''}</p>}
      {!plan?.id && <p className="hint">Der er ingen plan for ugen endnu.</p>}
      {error && <p className="error">{error}</p>}
      {plan?.id && !lines && !error && <p className="hint">Henter varer…</p>}

      {toBuy.length > 0 && (
        <>
          <div className="progress" aria-hidden><div style={{ width: `${(done / toBuy.length) * 100}%` }} /></div>
          <p className="hint" style={{ marginTop: 0 }}>{done === toBuy.length ? 'Alt er i kurven.' : `${done} af ${toBuy.length} i kurven`}</p>
        </>
      )}

      {groups.map((g) => {
        const inGroup = toBuy.filter((i) => g.categories.includes(i.category))
        if (inGroup.length === 0) return null
        const sorted = [...inGroup.filter((i) => !checked.has(i.key)), ...inGroup.filter((i) => checked.has(i.key))]
        return (
          <section className="group" key={g.label}>
            <h2>{g.label}</h2>
            <ItemList items={sorted} checked={checked} toggle={toggle} />
          </section>
        )
      })}

      {pantry.length > 0 && (
        <section className="group">
          <h2>Har du nok af?</h2>
          <ItemList items={pantry} checked={checked} toggle={toggle} />
        </section>
      )}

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
    <ul className="items">
      {items.map((i) => (
        <li key={i.key} className={`item${checked.has(i.key) ? ' done' : ''}`}>
          <label>
            <input type="checkbox" checked={checked.has(i.key)} onChange={() => toggle(i.key)} />
            <span>
              <span className="item-name">{i.name}</span>
              <span className="meta" style={{ marginTop: 2 }}>
                {formatAmounts(i.amounts) && <span>{formatAmounts(i.amounts)}</span>}
                {i.days.length > 0 && <span>Dag {i.days.join(', ')}</span>}
              </span>
            </span>
          </label>
        </li>
      ))}
    </ul>
  )
}
