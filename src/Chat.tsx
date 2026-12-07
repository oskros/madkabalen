import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react'
import { BackCloses } from './Sheet'
import * as api from './api'
import type { Budget, ChatChange, ChatMessage, Household, PlanChange } from './api'
import { isPlanChange } from './api'
import { Arrow, Clock, Close, Send, Spark } from './icons'
import { budgetLeftPct } from '../supabase/functions/chat/logic'
import type { ListChange, RecipeCard, SettingChange } from '../supabase/functions/chat/context'
import { listUndo, settingUndo, undoState, type ListUndoOp, type SimpleUndoState } from './chatUndo'
import { diets, foodGroups } from './diet'
import { changePlan, contextNotes, introFor, placeContext, placeholderFor, requestContext, suggestionsFor, type ChatPlace } from './chatContext'
import { useAskTick } from './chatBus'
import { nextFab, type FabScroll } from './fabScroll'
import { wideQuery } from './media'
import { displayName } from './recipeText'
import { dayHeading, dayNo, fromDayNo } from './dates'
import type { ListItem } from './lists'
import type { Slot } from './types'
const desktop = () => window.matchMedia(wideQuery).matches
const tabTitle: Record<ChatPlace['tab'], string> = { madplan: 'Madplan', lister: 'Lister', opskrifter: 'Opskrifter', indstillinger: 'Indstillinger' }
const contextLabelOf = (p: ChatPlace) => (p.recipeId && p.recipeName ? displayName(p.recipeName) : p.tab === 'lister' && p.listName ? p.listName : tabTitle[p.tab])

function useKeyboardInset(panel: RefObject<HTMLElement | null>, open: boolean) {
  useEffect(() => {
    const vv = window.visualViewport
    if (!open || !vv) return
    const update = () => {
      const el = panel.current
      if (!el) return
      const zoomed = Math.abs(vv.scale - 1) > 0.01
      const inset = zoomed || desktop() ? 0 : Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop))
      el.style.setProperty('--kb', `${inset}px`)
      el.style.setProperty('--vvh', `${Math.round(zoomed ? window.innerHeight : vv.height)}px`)
    }
    update()
    vv.addEventListener('resize', update)
    vv.addEventListener('scroll', update)
    return () => {
      vv.removeEventListener('resize', update)
      vv.removeEventListener('scroll', update)
    }
  }, [panel, open])
}

function useScrollAway(active: boolean) {
  const [hidden, setHidden] = useState(false)
  const state = useRef<FabScroll>({ hidden: false, anchor: 0 })
  useEffect(() => {
    if (!active) return
    const scroller = () => (desktop() ? document.body : document.scrollingElement ?? document.documentElement)
    state.current = { hidden: false, anchor: scroller().scrollTop }
    let timer = 0
    const apply = (idle: boolean) => {
      const el = scroller()
      const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 2
      state.current = nextFab(state.current, el.scrollTop, atBottom, idle)
      setHidden(state.current.hidden)
    }
    const onScroll = (e: Event) => {
      if (e.target !== document && e.target !== document.body) return
      apply(false)
      clearTimeout(timer)
      timer = window.setTimeout(() => apply(true), 600)
    }
    document.addEventListener('scroll', onScroll, { capture: true, passive: true })
    return () => {
      document.removeEventListener('scroll', onScroll, true)
      clearTimeout(timer)
      setHidden(false)
    }
  }, [active])
  const show = () => {
    state.current = { ...state.current, hidden: false }
    setHidden(false)
  }
  return { hidden, show }
}

function useDragToClose(panel: RefObject<HTMLElement | null>, close: () => void) {
  const drag = useRef<{ id: number; y: number; t: number; dy: number; v: number } | null>(null)
  const onPointerDown = (e: ReactPointerEvent<HTMLElement>) => {
    if (desktop() || (e.target as HTMLElement).closest('button')) return
    drag.current = { id: e.pointerId, y: e.clientY, t: e.timeStamp, dy: 0, v: 0 }
    e.currentTarget.setPointerCapture(e.pointerId)
    panel.current?.classList.add('dragging')
  }
  const onPointerMove = (e: ReactPointerEvent<HTMLElement>) => {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    const dy = Math.max(0, e.clientY - d.y)
    const dt = Math.max(1, e.timeStamp - d.t)
    d.v = 0.7 * ((dy - d.dy) / dt) + 0.3 * d.v
    d.dy = dy
    d.t = e.timeStamp
    if (panel.current) panel.current.style.transform = dy ? `translateY(${dy}px)` : ''
  }
  const onPointerUp = (e: ReactPointerEvent<HTMLElement>) => {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    drag.current = null
    const el = panel.current
    if (!el) return
    el.classList.remove('dragging')
    const height = el.getBoundingClientRect().height
    if (d.dy > height * 0.25 || (d.v > 0.6 && d.dy > 24)) {
      el.style.transform = 'translateY(100%)'
      setTimeout(close, 160)
    } else {
      el.style.transform = ''
    }
  }
  return { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp }
}

function UndoTail({ state, busy, onUndo }: { state: SimpleUndoState | { kind: 'kept' }; busy: boolean; onUndo: () => void }) {
  if (state.kind === 'undo') return <button type="button" className="change-undo" disabled={busy} onClick={onUndo}>Fortryd</button>
  if (state.kind === 'undone') return <span className="change-note">Fortrudt</span>
  if (state.kind === 'changed') return <span className="change-note">Ændret siden</span>
  return null
}

function PlanCard({ change, slots, elsewhere, gone, busy, onUndo, onShow }: {
  change: PlanChange
  slots: Slot[]
  elsewhere: boolean
  gone: boolean
  busy: boolean
  onUndo: (day: number, part: 'main' | 'side', recipeId: string) => void
  onShow: (day: number | null) => void
}) {
  const state = elsewhere || gone ? { kind: 'kept' as const, day: null } : undoState(change, slots)
  const day = state.kind === 'undo' || (state.kind === 'kept' && state.day !== null) ? state.day : change.date ? dayNo(change.date) : null
  const side = change.part === 'side'
  const label = day !== null ? `${dayHeading(fromDayNo(day))}${side ? ', tilbehør' : ''}` : side ? 'Tilbehør' : ''
  const body = (
    <>
      <span className="change-day">{label}</span>
      <span className="change-names">
        {change.from && <><s>{displayName(change.from)}</s><Arrow /></>}
        <span className="change-to">{displayName(change.to)}</span>
      </span>
    </>
  )
  if (gone) {
    return (
      <li className="change-card gone">
        <div className="change-body">{body}</div>
        <span className="change-note">Madplan slettet</span>
      </li>
    )
  }
  return (
    <li className={`change-card ${state.kind}`}>
      <button type="button" className="change-body" onClick={() => onShow(day)}>{body}</button>
      <UndoTail state={state} busy={busy} onUndo={() => state.kind === 'undo' && onUndo(state.day, change.part, change.from_id!)} />
    </li>
  )
}

const listVerb: Record<ListChange['op'], string> = { add: 'Tilføjet', remove: 'Fjernet', check: 'Krydset af', uncheck: 'Mangler igen' }

function ListCard({ change, items, busy, onUndo, onShow }: { change: ListChange; items: ListItem[]; busy: boolean; onUndo: (ops: ListUndoOp[]) => void; onShow: () => void }) {
  const { state, ops } = listUndo(change, items)
  return (
    <li className={`change-card ${state.kind}`}>
      <button type="button" className="change-body" onClick={onShow}>
        <span className="change-day">{change.list}, {listVerb[change.op].toLowerCase()}</span>
        <span className="change-names"><span className="change-to">{[...new Set(change.names)].join(', ')}</span></span>
      </button>
      <UndoTail state={state} busy={busy} onUndo={() => onUndo(ops)} />
    </li>
  )
}

function settingValue(field: string, v: unknown): string {
  if (typeof v === 'boolean') return v ? 'Til' : 'Fra'
  if (field === 'dinner_time' && typeof v === 'string') return v.replace(':', '.')
  if (field === 'child_ages' && Array.isArray(v)) return v.length ? `${v.join(', ')} år` : 'Ingen'
  if (field === 'diet') return diets.find((d) => d.value === v)?.label ?? String(v)
  if (field === 'avoid_groups' && Array.isArray(v)) return v.length ? v.map((g) => foodGroups.find((f) => f.value === g)?.label ?? g).join(', ') : 'Intet'
  if (Array.isArray(v)) return v.length ? v.join(', ') : 'Ingen'
  return String(v)
}

function SettingCard({ change, household, busy, onUndo, onShow }: { change: SettingChange; household: Household; busy: boolean; onUndo: () => void; onShow: () => void }) {
  const state = settingUndo(change, household as unknown as Record<string, unknown>)
  return (
    <li className={`change-card ${state.kind}`}>
      <button type="button" className="change-body" onClick={onShow}>
        <span className="change-day">{change.label}</span>
        <span className="change-names">
          <s>{settingValue(change.field, change.from)}</s><Arrow />
          <span className="change-to">{settingValue(change.field, change.to)}</span>
        </span>
      </button>
      <UndoTail state={state} busy={busy} onUndo={onUndo} />
    </li>
  )
}

function RecipeCards({ cards, onOpen }: { cards: RecipeCard[]; onOpen: (card: RecipeCard) => void }) {
  return (
    <ul className="chat-recipes">
      {cards.map((c) => (
        <li key={c.id}>
          <button type="button" className="chat-recipe" onClick={() => onOpen(c)}>
            <span className="chat-recipe-name">{displayName(c.name)}</span>
            <span className="chat-recipe-meta">
              {c.minutes ? <span className="time"><Clock />{c.minutes} min</span> : null}
              {c.host && <span className="source">{c.host}</span>}
            </span>
          </button>
        </li>
      ))}
    </ul>
  )
}

export type ChatProps = {
  place: ChatPlace
  slots: Slot[]
  items: ListItem[]
  household: Household
  busy: boolean
  onChanged: (changes: ChatChange[]) => Promise<void>
  onUndoPlan: (day: number, part: 'main' | 'side', recipeId: string) => void
  onUndoList: (ops: ListUndoOp[]) => void
  onUndoSetting: (change: SettingChange) => Promise<void>
  onShowPlan: (planId: string | null, day: number | null) => void
  onShowList: (listId: string) => void
  onShowSettings: () => void
  onOpenRecipe: (card: RecipeCard) => void
  onOpen?: () => void
}

export function Chat({ place, slots, items, household, busy, onChanged, onUndoPlan, onUndoList, onUndoSetting, onShowPlan, onShowList, onShowSettings, onOpenRecipe, onOpen }: ChatProps) {
  const [open, setOpen] = useState(false)
  const [messages, setMessages] = useState<ChatMessage[] | null>(null)
  const [budget, setBudget] = useState<Budget | null>(null)
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [status, setStatus] = useState('Tænker…')
  const [error, setError] = useState<string | null>(null)
  const field = useRef<HTMLTextAreaElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLElement>(null)
  const atBottom = useRef(true)
  const close = () => setOpen(false)
  const drag = useDragToClose(panel, close)
  useKeyboardInset(panel, open)
  const away = useScrollAway(!open)

  const ask = useAskTick()
  const firstAsk = useRef(ask)
  useEffect(() => {
    if (ask !== firstAsk.current) setOpen(true)
  }, [ask])

  useEffect(() => {
    if (!open || messages) return
    let live = true
    Promise.all([api.chatMessages(), api.llmBudget()])
      .then(([m, b]) => {
        if (!live) return
        atBottom.current = true
        setMessages(m)
        setBudget(b)
      })
      .catch((e) => live && setError(e instanceof Error ? e.message : String(e)))
    return () => {
      live = false
    }
  }, [open, messages])

  useEffect(() => {
    if (open) atBottom.current = true
    if (open && window.matchMedia('(hover: hover)').matches) field.current?.focus()
  }, [open])

  useLayoutEffect(() => {
    if (atBottom.current) list.current?.scrollTo({ top: list.current.scrollHeight })
  }, [messages, sending, status, open, error])

  useLayoutEffect(() => {
    const el = field.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [text, open])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      setOpen(false)
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [open])

  const notes = contextNotes(messages ?? [])
  const left = budget ? budgetLeftPct(budget.spent, budget.budget) : null
  const spent = left === 0

  const send = async () => {
    const message = text.trim()
    if (!message || sending || spent) return
    setSending(true)
    setStatus('Tænker…')
    setError(null)
    atBottom.current = true
    const mine: ChatMessage = { id: `local-${Date.now()}`, role: 'user', content: message, changes: [], created_at: new Date().toISOString(), context: placeContext(place) }
    setMessages((m) => [...(m ?? []), mine])
    setText('')
    let res: api.ChatResult
    try {
      res = await api.chat(requestContext(place), message, setStatus)
    } catch (e) {
      setMessages((m) => (m ?? []).filter((x) => x.id !== mine.id))
      setText(message)
      setError(e instanceof Error ? e.message : String(e))
      if (e instanceof api.ChatError && e.budget) setBudget(e.budget)
      setSending(false)
      return
    }
    if (res.budget) setBudget(res.budget)
    try {
      await onChanged(res.changes)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
    setMessages((m) => [
      ...(m ?? []),
      { id: `local-${Date.now()}-a`, role: 'assistant', content: res.reply, changes: res.changes, created_at: new Date().toISOString(), context: placeContext(place) },
    ])
    setSending(false)
  }

  if (!open) {
    return (
      <button className={`chat-fab${away.hidden ? ' away' : ''}`} aria-label="Spørg Claude" onFocus={away.show} onClick={() => { onOpen?.(); setOpen(true) }}>
        <Spark />
        <span className="chat-fab-label" aria-hidden>Spørg Claude</span>
      </button>
    )
  }

  return (
    <section ref={panel} className="chat-panel" role="dialog" aria-label="Spørg Claude">
      <BackCloses onClose={close} />
      <header className="chat-head" {...drag}>
        <span className="chat-grip" aria-hidden="true" />
        <Spark />
        <h2>Spørg Claude</h2>
        <span className="chat-where">{contextLabelOf(place)}</span>
        <button className="icon-btn quiet" aria-label="Luk" onClick={close}><Close /></button>
      </header>

      <div
        className="chat-list"
        ref={list}
        aria-live="polite"
        onScroll={(e) => {
          const el = e.currentTarget
          atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 64
        }}
      >
        {messages === null && !error && <p className="chat-hint">Henter samtalen…</p>}
        {messages?.length === 0 && !spent && (
          <div className="chat-intro">
            <p>{introFor(place)}</p>
            <div className="chat-chips">
              {suggestionsFor(place).map((s) => (
                <button key={s} type="button" className="chip" onClick={() => {
                  setText(s)
                  field.current?.focus()
                }}>{s}</button>
              ))}
            </div>
          </div>
        )}
        {messages?.map((m, i) => {
          const plan = m.changes.filter(isPlanChange)
          const cards = m.changes.filter((c): c is RecipeCard => c.kind === 'recipe')
          const others = m.changes.filter((c): c is ListChange | SettingChange => c.kind === 'list' || c.kind === 'setting')
          const note = notes[i]
          return (
            <div key={m.id} className={`chat-msg ${m.role}`}>
              {note && <span className="chat-note">{note}</span>}
              <p>{m.content}</p>
              {cards.length > 0 && <RecipeCards cards={cards} onOpen={(c) => {
                close()
                onOpenRecipe(c)
              }} />}
              {plan.length + others.length > 0 && (
                <ul className="chat-changes">
                  {plan.map((c, n) => {
                    const planId = changePlan(m, c)
                    const here = planId !== null && planId === place.planId
                    return (
                      <PlanCard
                        key={`p-${c.date ?? n}-${c.part}`}
                        change={c}
                        slots={slots}
                        elsewhere={!here}
                        gone={planId === null}
                        busy={busy || sending}
                        onUndo={onUndoPlan}
                        onShow={(day) => {
                          close()
                          onShowPlan(planId, here ? day : null)
                        }}
                      />
                    )
                  })}
                  {others.map((c, n) => c.kind === 'list'
                    ? <ListCard key={`l-${n}`} change={c} items={items} busy={busy || sending} onUndo={onUndoList} onShow={() => {
                      close()
                      onShowList(c.list_id)
                    }} />
                    : <SettingCard key={`s-${n}`} change={c} household={household} busy={busy || sending} onUndo={() => {
                      onUndoSetting(c).catch((e) => setError(e instanceof Error ? e.message : String(e)))
                    }} onShow={() => {
                      close()
                      onShowSettings()
                    }} />)}
                </ul>
              )}
            </div>
          )
        })}
        {sending && (
          <p className="chat-status" role="status"><span className="chat-pulse" aria-hidden="true" />{status}</p>
        )}
        {error && <p className="error chat-error">{error}</p>}
      </div>

      {spent && !error && <p className="chat-spent">Dagens Claude-forbrug er brugt op. Prøv igen i morgen.</p>}

      <form
        className="chat-field"
        onSubmit={(e) => {
          e.preventDefault()
          send()
        }}
      >
        <textarea
          ref={field}
          rows={1}
          value={text}
          maxLength={500}
          disabled={sending || spent}
          aria-label="Besked til Claude"
          placeholder={spent ? 'Prøv igen i morgen' : placeholderFor(place)}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              send()
            }
          }}
        />
        <button type="submit" className="chat-send" aria-label="Send til Claude" disabled={!text.trim() || sending || spent}>
          <Send />
        </button>
      </form>
      {left !== null && !spent && <p className="chat-budget">{left} % tilbage i dag</p>}
    </section>
  )
}
