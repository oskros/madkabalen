import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react'
import { BackCloses } from './Sheet'
import * as api from './api'
import type { Budget, ChatChange, ChatMessage } from './api'
import { Arrow, Close, Send, Spark } from './icons'
import { budgetLeftPct } from '../supabase/functions/chat/logic'
import { undoState } from './chatUndo'
import { nextFab, type FabScroll } from './fabScroll'
import { wideQuery } from './media'
import { displayName } from './recipeText'
import { dayHeading, dayNo, fromDayNo } from './dates'
import type { Slot } from './types'

const suggestions = ['Mere fisk', 'Hurtigere retter i hverdagen', 'Noget asiatisk']
const desktop = () => window.matchMedia(wideQuery).matches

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

function ChangeCard({ change, slots, busy, onUndo, onShow }: {
  change: ChatChange
  slots: Slot[]
  busy: boolean
  onUndo: (day: number, part: 'main' | 'side', recipeId: string) => void
  onShow: (day: number) => void
}) {
  const state = undoState(change, slots)
  const day = state.kind === 'undo' || state.kind === 'kept' ? state.day : change.date ? dayNo(change.date) : null
  const label = day !== null ? dayHeading(fromDayNo(day)) : `Dag ${change.day}`
  return (
    <li className={`change-card ${state.kind}`}>
      <button type="button" className="change-body" onClick={() => day !== null && onShow(day)}>
        <span className="change-day">{label}{change.part === 'side' ? ', tilbehør' : ''}</span>
        <span className="change-names">
          {change.from && <><s>{displayName(change.from)}</s><Arrow /></>}
          <span className="change-to">{displayName(change.to)}</span>
        </span>
      </button>
      {state.kind === 'undo' && (
        <button type="button" className="change-undo" disabled={busy} onClick={() => onUndo(state.day, change.part, change.from_id!)}>Fortryd</button>
      )}
      {state.kind === 'undone' && <span className="change-note">Fortrudt</span>}
      {state.kind === 'changed' && <span className="change-note">Ændret siden</span>}
    </li>
  )
}

export function Chat({ planId, slots, busy, onChanged, onUndo, onShow }: {
  planId: string
  slots: Slot[]
  busy: boolean
  onChanged: (changes: ChatChange[]) => Promise<void>
  onUndo: (day: number, part: 'main' | 'side', recipeId: string) => void
  onShow: (day: number) => void
}) {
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

  useEffect(() => {
    setMessages(null)
    setError(null)
  }, [planId])

  useEffect(() => {
    if (!open || messages) return
    let live = true
    Promise.all([api.chatMessages(planId), api.llmBudget()])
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
  }, [open, messages, planId])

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
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !document.querySelector('.scrim') && setOpen(false)
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [open])

  const left = budget ? budgetLeftPct(budget.spent, budget.budget) : null
  const spent = left === 0

  const send = async () => {
    const message = text.trim()
    if (!message || sending || spent) return
    setSending(true)
    setStatus('Tænker…')
    setError(null)
    atBottom.current = true
    const mine: ChatMessage = { id: `local-${Date.now()}`, role: 'user', content: message, changes: [], created_at: new Date().toISOString() }
    setMessages((m) => [...(m ?? []), mine])
    setText('')
    let res: api.ChatResult
    try {
      res = await api.chat(planId, message, setStatus)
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
      { id: `local-${Date.now()}-a`, role: 'assistant', content: res.reply, changes: res.changes, created_at: new Date().toISOString() },
    ])
    setSending(false)
  }

  if (!open) {
    return (
      <button className={`chat-fab${away.hidden ? ' away' : ''}`} aria-label="Spørg Claude" onFocus={away.show} onClick={() => setOpen(true)}>
        <Spark />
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
            <p>Skriv hvad der skal ændres i planen, så bytter Claude retterne. Retter du beholder, bliver ikke rørt.</p>
            <div className="chat-chips">
              {suggestions.map((s) => (
                <button key={s} type="button" className="chip" onClick={() => {
                  setText(s)
                  field.current?.focus()
                }}>{s}</button>
              ))}
            </div>
          </div>
        )}
        {messages?.map((m) => (
          <div key={m.id} className={`chat-msg ${m.role}`}>
            <p>{m.content}</p>
            {m.changes.length > 0 && (
              <ul className="chat-changes">
                {m.changes.map((c) => (
                  <ChangeCard
                    key={`${c.date ?? c.day}-${c.part}`}
                    change={c}
                    slots={slots}
                    busy={busy || sending}
                    onUndo={onUndo}
                    onShow={(day) => {
                      close()
                      onShow(day)
                    }}
                  />
                ))}
              </ul>
            )}
          </div>
        ))}
        {sending && (
          <p className="chat-status" role="status"><span className="chat-pulse" aria-hidden="true" />{status}</p>
        )}
        {error && <p className="error chat-error">{error}</p>}
      </div>

      {spent && !error && <p className="chat-spent">Du har brugt dagens Claude-forbrug. Det nulstilles i morgen.</p>}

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
          placeholder={spent ? 'Prøv igen i morgen' : 'Skriv hvad der skal ændres…'}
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
      {left !== null && !spent && <p className="chat-budget">{left} % af dagens Claude-forbrug tilbage</p>}
    </section>
  )
}
