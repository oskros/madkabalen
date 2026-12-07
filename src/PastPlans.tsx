import { useEffect, useState } from 'react'
import * as api from './api'
import type { Household, Plan } from './api'
import { Down, Right, Trash } from './icons'
import { RecipeSheet, SheetTabs } from './RecipeSheet'
import { StarsShown } from './Stars'
import { displayName } from './recipeText'
import { dayHeading, rangeLabel } from './dates'
import { dinnersText, firstDate, lastDate, ratedCount } from './plans'

const page = 5

export function pastLine(plan: Plan): string {
  const { rated, total } = ratedCount(plan)
  return `${rangeLabel(firstDate(plan), lastDate(plan))}, ${dinnersText(plan.slots.length)}, ${rated} af ${total} bedømt`
}

export function PastPlans({ household, today, version }: { household: Household; today: string; version: unknown }) {
  const [open, setOpen] = useState(false)
  const [count, setCount] = useState(page)
  const [data, setData] = useState<{ plans: Plan[]; more: boolean } | null>(null)
  const [expanded, setExpanded] = useState<string | null>(null)
  const [sheet, setSheet] = useState<{ plan: Plan; day: number; tab: 'main' | 'side' } | null>(null)
  const [reload, setReload] = useState(0)

  useEffect(() => {
    if (!open) return
    let live = true
    api.pastPlans(today, count).then((d) => live && setData(d)).catch(() => {})
    return () => {
      live = false
    }
  }, [open, count, today, reload, version])

  const slot = sheet ? sheet.plan.slots.find((s) => s.day === sheet.day) : undefined
  const recipe = slot && sheet ? (sheet.tab === 'side' && slot.side ? slot.side : slot.main) : null
  return (
    <section className="past-plans">
      <button className="past-toggle" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {open ? <Down /> : <Right />}Tidligere planer
      </button>
      {open && !data && <p className="hint">Henter…</p>}
      {open && data && data.plans.length === 0 && <p className="hint">Ingen tidligere planer.</p>}
      {open && data && (
        <ul className="past-list">
          {data.plans.map((p) => (
            <li key={p.id}>
              <button className="past-line" aria-expanded={expanded === p.id} onClick={() => setExpanded((e) => (e === p.id ? null : p.id))}>
                {pastLine(p)}
              </button>
              {expanded === p.id && (
                <ol className="past-dinners">
                  {p.slots.map((s) => (
                    <li key={s.day}>
                      <span className="past-date">{dayHeading(s.date)}</span>
                      {s.main ? (
                        <button className="link-btn past-dish" onClick={() => setSheet({ plan: p, day: s.day, tab: 'main' })}>{displayName(s.main.name)}</button>
                      ) : <span className="hint">Ingen ret</span>}
                      {s.main?.rating != null
                        ? <StarsShown value={s.main.rating} />
                        : s.main && <button className="btn small" onClick={() => setSheet({ plan: p, day: s.day, tab: 'main' })}>Bedøm</button>}
                    </li>
                  ))}
                </ol>
              )}
            </li>
          ))}
        </ul>
      )}
      {open && data?.more && <button className="link-btn" onClick={() => setCount((c) => c + page)}>Vis ældre</button>}
      {sheet && slot && recipe && (
        <RecipeSheet
          recipe={recipe}
          household={household}
          ready
          header={slot.side && slot.main ? (
            <SheetTabs main={slot.main} side={slot.side} tab={recipe === slot.side ? 'side' : 'main'} onTab={(tab) => setSheet({ ...sheet, tab })} />
          ) : undefined}
          footer={(
            <button className="link-btn with-icon danger remove-dinner" onClick={() => {
              const plan = sheet.plan
              setSheet(null)
              api.savePlan({ ...plan, slots: plan.slots.filter((s) => s.day !== sheet.day) }).then(() => setReload((n) => n + 1)).catch(() => {})
            }}><Trash />Fjern middagen</button>
          )}
          onClose={() => {
            setSheet(null)
            setReload((n) => n + 1)
          }}
        />
      )}
    </section>
  )
}
