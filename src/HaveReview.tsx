import { useEffect, useState, type ComponentType } from 'react'
import './haveReview.css'
import { ActionStrip } from './ActionStrip'
import type { Plan } from './api'
import {
  dinnerDay, firstDinnerDate, freezerChanges, haveStages, isHad, reviewSummary, stageGroups, STAGE_LABELS, STAGE_SHORT, toListCount,
  type FreezableByPlan, type ReviewSummary, type Stage,
} from './haveStages'
import { Check, Jar, Leaf, Snowflake } from './icons'
import { buildRows, haveAmountOf, haveLeft, isOptionalRow, revertPatches, rowTotal, type HaveAmount, type ListItem, type Row } from './shoppingLists'
import { HaveSheet, haveText } from './HaveAmount'
import type { ListsState } from './useLists'
import { capitalise, count, listText } from './text'
import { ThawNote } from './Freezer'

export type FreezerChoice = { plans: Plan[]; freezable: FreezableByPlan; setFreezer: (planId: string, keys: string[]) => void }

const STAGE_ICONS: Record<Stage, ComponentType> = { freezer: Snowflake, fresh: Leaf, pantry: Jar }
const STAGE_TONES: Record<Stage, string> = { freezer: 'tone-frost', fresh: 'tone-produce', pantry: 'tone-pantry' }

function scrollTop() {
  window.scrollTo(0, 0)
  document.body.scrollTo(0, 0)
}

/** New plan items wait here until someone ticks what the household has; the rest goes on the list. */
export function HaveReview({ items, state, freezer, onDone, onUndoable }: { items: ListItem[]; state: ListsState; freezer: FreezerChoice; onDone: () => void; onUndoable?: (text: string, undo: () => void) => void }) {
  const rows = buildRows(items, true)
  const stages = haveStages(rows)
  const [at, setAt] = useState<Stage | null>(null)
  const [dir, setDir] = useState<'next' | 'back' | null>(null)
  const [summary, setSummary] = useState<ReviewSummary | null>(null)
  const [asking, setAsking] = useState<{ row: Row; amount: HaveAmount } | null>(null)
  const index = Math.max(0, stages.findIndex((s) => s.stage === at))
  const current = stages[index]
  useEffect(() => {
    if (items.length === 0 && !summary) onDone()
  }, [items.length, summary, onDone])

  if (summary) return <Finish summary={summary} onDone={onDone} />
  if (!current) return null

  const mark = (marked: Row[], on: boolean) => {
    state.actions.setHave(marked.flatMap((r) => r.parts), on)
    for (const [planId, keys] of freezerChanges(marked, on, freezer.plans, freezer.freezable)) freezer.setFreezer(planId, keys)
  }
  const setFreezer = (r: Row, on: boolean) => {
    for (const [planId, keys] of freezerChanges([r], on, freezer.plans, freezer.freezable)) freezer.setFreezer(planId, keys)
  }
  const saveHave = (r: Row, amount: HaveAmount, have: number) => {
    const patches = state.actions.setHaveAmount(r, have)
    const on = have >= amount.need
    const flipped = on !== isHad(r)
    if (flipped) setFreezer(r, on)
    if (on && flipped) onUndoable?.(haveText(r.name), () => {
      state.actions.patch(revertPatches(r.parts, patches))
      setFreezer(r, false)
    })
  }
  const go = (to: number) => {
    setDir(to > index ? 'next' : 'back')
    setAt(stages[to].stage)
    scrollTop()
  }
  const last = index === stages.length - 1
  const toList = toListCount(rows)
  const hadHere = current.rows.filter(isHad).length
  const allHad = hadHere === current.rows.length
  const finish = () => {
    setSummary(reviewSummary(rows, freezer.freezable))
    state.actions.acceptPending(items, false)
    scrollTop()
  }
  const Icon = STAGE_ICONS[current.stage]
  const thawOn = (r: Row) => (current.stage === 'freezer' && isHad(r) ? firstDinnerDate(r) : null)
  const meta = (r: Row, amount: boolean) => {
    const day = current.stage === 'freezer' && !thawOn(r) ? dinnerDay(r) : null
    return [amount ? '' : rowTotal(r), isOptionalRow(r) ? 'evt.' : '', day ?? ''].filter(Boolean).join(' · ')
  }

  return (
    <div className={`have-review ${STAGE_TONES[current.stage]}`}>
      {stages.length > 1 && (
        <ol className="have-stepper" aria-label="Trin">
          {stages.map((s, i) => (
            <li key={s.stage} className={i < index ? 'done' : i === index ? 'now' : ''} aria-current={i === index ? 'step' : undefined}>
              <span className="have-track"><span /></span>
              <span className="have-step-label">{i < index && <Check />}{STAGE_SHORT[s.stage]}</span>
            </li>
          ))}
        </ol>
      )}
      <div key={current.stage} className={`have-stage${dir ? ` slide-${dir}` : ''}`}>
        <header className="have-head">
          <span className="have-icon"><Icon /></span>
          <div className="have-titles">
            <h2>{STAGE_LABELS[current.stage]}</h2>
            <p className="have-progress" aria-live="polite">{hadHere} af {current.rows.length} har I</p>
          </div>
          <button type="button" className="btn small have-all" onClick={() => mark(current.rows.filter((r) => isHad(r) === allHad), !allHad)}>
            {allHad ? 'Ryd' : 'Har alt'}
          </button>
        </header>
        {stageGroups(current.stage, current.rows).map((g) => (
          <section key={g.label ?? 'all'} className="have-group" aria-label={g.label ?? STAGE_LABELS[current.stage]}>
            {g.label && <h3>{g.label}</h3>}
            <ul className="have-items">
              {g.rows.map((r) => {
                const on = isHad(r)
                const thaw = thawOn(r)
                const amount = haveAmountOf(r)
                const left = amount && haveLeft(r)
                return (
                  <li key={r.key}>
                    <label className={`have-item${on ? ' on' : ''}`}>
                      <span className="have-name">{capitalise(r.name)}</span>
                      <span className="have-meta">{meta(r, !!amount)}</span>
                      {amount && (
                        <button type="button" className="have-qty" aria-label={`Har allerede af ${r.name}`} onClick={(e) => {
                          e.preventDefault()
                          setAsking({ row: r, amount })
                        }}>{left ?? rowTotal(r)}</button>
                      )}
                      {thaw && <ThawNote date={thaw} />}
                      <input type="checkbox" checked={on} onChange={() => mark([r], !on)} />
                    </label>
                  </li>
                )
              })}
            </ul>
          </section>
        ))}
      </div>
      {asking && <HaveSheet name={asking.row.name} amount={asking.amount} onClose={() => setAsking(null)} onSave={(have) => {
        saveHave(asking.row, asking.amount, have)
        setAsking(null)
      }} />}
      <ActionStrip stacked className="have-footer" status={<p className="have-count"><strong key={toList}>{toList}</strong> på listen</p>}>
        {index > 0 && <button type="button" className="btn" onClick={() => go(index - 1)}>Tilbage</button>}
        {last
          ? <button type="button" className="btn primary" onClick={finish}>{toList ? `Tilføj ${toList} til listen` : 'Færdig'}</button>
          : <button type="button" className="btn primary" onClick={() => go(index + 1)}>Næste: {STAGE_LABELS[stages[index + 1].stage]}</button>}
      </ActionStrip>
    </div>
  )
}

function Finish({ summary, onDone }: { summary: ReviewSummary; onDone: () => void }) {
  return (
    <div className="have-review have-finish tone-produce">
      <span className="have-icon"><Check /></span>
      <h2>Listen er klar</h2>
      <ul className="have-stats">
        <li className="have-stat lead"><strong>{summary.toList}</strong> <span>på listen</span></li>
        <li className="have-stat">
          <strong>{summary.had}</strong> <span>I havde</span>
          {summary.staples > 0 && <small className="have-extra">+ {count(summary.staples, 'basisvare', 'basisvarer')}</small>}
        </li>
      </ul>
      {summary.thaw.length > 0 && <p className="have-thaw tone-frost"><Snowflake />Tø {listText(summary.thaw)} op aftenen før</p>}
      <ActionStrip className="have-footer">
        <button type="button" className="btn primary" onClick={onDone}>Færdig</button>
      </ActionStrip>
    </div>
  )
}
