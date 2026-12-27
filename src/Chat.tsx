import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { BackCloses } from './Sheet'
import * as api from './api'
import { userMessage } from './errors'
import type { Budget, ChatChange, ChatMessage, Household, PlanChange } from './api'
import { isPlanChange, isProposal } from './api'
import { Arrow, ChefHat, Clock, Close, Mic, NewChat, Send, Stop } from './icons'
import { budgetLeftPct, currentConversation, LIST_VERB } from '../supabase/functions/chat/logic'
import { MAX_TEXT, TAB_NAMES, type ListChange, type RecipeCard, type SettingChange } from '../supabase/functions/chat/context'
import { listUndo, proposalState, settingUndo, undoState, type ListUndoOp, type SimpleUndoState } from './chatUndo'
import { FOOD_GROUPS, presets } from './diet'
import { ALLERGIES } from './allergies'
import { changePlanId, contextNotes, introFor, storedContextFor, placeholderFor, requestContext, suggestionsFor, type ChatPlace } from './chatContext'
import { closeSous, useSousOpen } from './chatBus'
import { RAIL_QUERY, reducedMotion, useRail, useVisualViewport } from './media'
import { useVoice } from './useVoice'
import { appendTranscript, elapsedText, VOICE_MAX_MS } from './voice'
import { cardTime, displayName } from './recipeText'
import { dayNo, fromDayNo, today as todayIn } from './dates'
import { dayTitle } from './tonight'
import type { ListItem } from './shoppingLists'
import type { Dinner } from './types'
const LEAVE_MS = 180
const COUNTDOWN_MS = 10_000
const WAVE_BARS = 24

function Waveform({ levels }: { levels: (push: ((level: number) => void) | null) => void }) {
  const box = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const bars = [...(box.current?.children ?? [])] as HTMLElement[]
    const values: number[] = new Array(bars.length).fill(0)
    levels((level) => {
      values.shift()
      values.push(level)
      bars.forEach((bar, i) => bar.style.setProperty('--level', values[i].toFixed(2)))
    })
    return () => levels(null)
  }, [levels])
  return <span className="chat-wave" aria-hidden="true" ref={box}>{Array.from({ length: WAVE_BARS }, (_, i) => <span key={i} />)}</span>
}
const STARTERS = 2

const contextLabelOf = (p: ChatPlace) => (p.recipeId && p.recipeName ? displayName(p.recipeName) : p.tab === 'lister' && p.listName ? p.listName : TAB_NAMES[p.tab])

function UndoTail({ state, busy, onUndo }: { state: SimpleUndoState | { kind: 'kept' }; busy: boolean; onUndo: () => void }) {
  if (state.kind === 'undo') return <button type="button" className="change-undo" disabled={busy} onClick={onUndo}>Fortryd</button>
  if (state.kind === 'undone') return <span className="change-note">Fortrudt</span>
  if (state.kind === 'changed') return <span className="change-note">Ændret siden</span>
  return null
}

const changeLabel = (day: number | null, side: boolean) => (day !== null ? `${dayTitle(fromDayNo(day), new Date())}${side ? ', tilbehør' : ''}` : side ? 'Tilbehør' : '')

function ChangeNames({ change, label }: { change: PlanChange; label: string }) {
  return (
    <>
      <span className="change-day">{label}</span>
      <span className="change-names">
        {change.from && <><s>{displayName(change.from)}</s><Arrow /></>}
        <span className="change-to">{displayName(change.to)}</span>
      </span>
    </>
  )
}

function PlanCard({ change, dinners, elsewhere, gone, busy, onUndo, onShow }: {
  change: PlanChange
  dinners: Dinner[]
  elsewhere: boolean
  gone: boolean
  busy: boolean
  onUndo: (day: number, part: 'main' | 'side', recipeId: string) => void
  onShow: (day: number | null) => void
}) {
  const state = elsewhere || gone ? { kind: 'kept' as const, day: null } : undoState(change, dinners)
  const day = state.kind === 'undo' || (state.kind === 'kept' && state.day !== null) ? state.day : change.date ? dayNo(change.date) : null
  const body = <ChangeNames change={change} label={changeLabel(day, change.part === 'side')} />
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

const PROPOSAL_NOTE = { declined: 'Beholdt', over: 'Ikke byttet', changed: 'Ændret siden' } as const

function ProposalCard({ change, dinners, today, declined, busy, onAccept, onDecline, onUndo, onShow }: {
  change: PlanChange
  dinners: Dinner[]
  today: string
  declined: boolean
  busy: boolean
  onAccept: (day: number) => void
  onDecline: () => void
  onUndo: (day: number, part: 'main' | 'side', recipeId: string) => void
  onShow: (day: number | null) => void
}) {
  const state = proposalState(change, dinners, today, declined)
  const day = 'day' in state ? state.day : change.date ? dayNo(change.date) : null
  const label = changeLabel(day, change.part === 'side')
  const note = state.kind in PROPOSAL_NOTE ? PROPOSAL_NOTE[state.kind as keyof typeof PROPOSAL_NOTE] : null
  return (
    <li className={`change-card proposal ${state.kind}`}>
      <button type="button" className="change-body" onClick={() => onShow(day)}><ChangeNames change={change} label={label} /></button>
      {state.kind === 'ask' && (
        <span className="change-actions">
          <button type="button" className="change-undo" disabled={busy} aria-label={`Behold ${label}`} onClick={onDecline}>Behold</button>
          <button type="button" className="change-take" disabled={busy} aria-label={`Byt ${label}`} onClick={() => onAccept(state.day)}>Byt</button>
        </span>
      )}
      {state.kind === 'undo' && <button type="button" className="change-undo" disabled={busy} onClick={() => onUndo(state.day, change.part, change.from_id!)}>Fortryd</button>}
      {note && <span className="change-note">{note}</span>}
    </li>
  )
}

function ListCard({ change, items, busy, onUndo, onShow }: { change: ListChange; items: ListItem[]; busy: boolean; onUndo: (ops: ListUndoOp[]) => void; onShow: () => void }) {
  const { state, ops } = listUndo(change, items)
  return (
    <li className={`change-card ${state.kind}`}>
      <button type="button" className="change-body" onClick={onShow}>
        <span className="change-day">{change.list}, {LIST_VERB[change.op]}</span>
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
  if (field === 'diet') return presets.find((d) => d.value === v)?.label ?? String(v)
  if (field === 'avoid_groups' && Array.isArray(v)) return v.length ? v.map((g) => FOOD_GROUPS.find((f) => f.value === g)?.label ?? g).join(', ') : 'Intet'
  if (field === 'allergies' && Array.isArray(v)) return v.length ? v.map((a) => ALLERGIES.find((f) => f.value === a)?.label ?? a).join(', ') : 'Ingen'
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
              {c.minutes ? <span className="time"><Clock />{cardTime(c.active, c.minutes)}</span> : null}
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
  dinners: Dinner[]
  items: ListItem[]
  household: Household
  busy: boolean
  onChanged: (changes: ChatChange[]) => Promise<void>
  onUndoPlan: (day: number, part: 'main' | 'side', recipeId: string) => void
  onAcceptPlan: (day: number, part: 'main' | 'side', recipeId: string, fromId: string | null) => Promise<void>
  onUndoList: (ops: ListUndoOp[]) => void
  onUndoSetting: (change: SettingChange) => Promise<void>
  onShowPlan: (planId: string | null, day: number | null) => void
  onShowList: (listId: string) => void
  onShowSettings: (change: SettingChange) => void
  onOpenRecipe: (card: RecipeCard) => void
}

export function Chat({ place, dinners, items, household, busy, onChanged, onUndoPlan, onAcceptPlan, onUndoList, onUndoSetting, onShowPlan, onShowList, onShowSettings, onOpenRecipe }: ChatProps) {
  const open = useSousOpen()
  const rail = useRail()
  const [messages, setMessages] = useState<ChatMessage[] | null>(null)
  const [budget, setBudget] = useState<Budget | null>(null)
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [status, setStatus] = useState('Tænker…')
  const [error, setError] = useState<string | null>(null)
  const [unheard, setUnheard] = useState(false)
  const [typing, setTyping] = useState(false)
  const [declined, setDeclined] = useState<Set<string>>(() => new Set())
  const field = useRef<HTMLTextAreaElement>(null)
  const spoken = useRef('')
  const list = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLElement>(null)
  const atBottom = useRef(true)
  const sends = useRef(0)
  const opener = useRef<HTMLElement | null>(null)
  const [present, setPresent] = useState(open)
  useEffect(() => {
    if (open) {
      setPresent(true)
      return
    }
    const t = setTimeout(() => setPresent(false), !rail && !reducedMotion() ? LEAVE_MS : 0)
    return () => clearTimeout(t)
  }, [open])
  const close = () => {
    closeSous()
    const back = opener.current?.isConnected && opener.current !== document.body ? opener.current : document.querySelector<HTMLElement>(rail ? '.sous-fab' : '.sous-tab')
    back?.focus()
  }
  useVisualViewport(panel, open, (el, vv) => {
    const zoomed = Math.abs(vv.scale - 1) > 0.01
    const flat = zoomed || window.matchMedia(RAIL_QUERY).matches
    const inset = flat ? 0 : Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop))
    el.style.setProperty('--kb', `${inset}px`)
    el.style.setProperty('--vvh', `${Math.round(zoomed ? window.innerHeight : vv.height)}px`)
    el.style.setProperty('--vvtop', `${zoomed ? 0 : Math.round(vv.offsetTop)}px`)
    el.classList.toggle('kb', inset > 0)
    if (atBottom.current) list.current?.scrollTo({ top: list.current.scrollHeight })
  })
  useEffect(() => {
    if (!open || rail) return
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = ''
    }
  }, [open, rail])

  useEffect(() => {
    if (!open) return
    const active = document.activeElement
    opener.current = active instanceof HTMLElement && !panel.current?.contains(active) ? active : null
  }, [open])

  const loaded = messages !== null
  useEffect(() => {
    if (!open) return
    let live = true
    const at = sends.current
    Promise.all([api.chatMessages(), api.llmBudget()])
      .then(([m, b]) => {
        if (!live) return
        setBudget(b)
        if (sends.current !== at) return
        atBottom.current = true
        setMessages(m)
      })
      .catch((e) => live && !loaded && setError(userMessage(e)))
    return () => {
      live = false
    }
  }, [open])

  useEffect(() => {
    if (open) atBottom.current = true
    if (!open) return
    if (window.matchMedia('(hover: hover)').matches) field.current?.focus()
    else if (!rail) panel.current?.focus({ preventScroll: true })
  }, [open])

  useLayoutEffect(() => {
    if (atBottom.current) list.current?.scrollTo({ top: list.current.scrollHeight })
  }, [messages, sending, status, open, error, unheard])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      close()
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [open])

  const shown = messages && currentConversation(messages, null)
  const notes = contextNotes(shown ?? [])
  const left = budget ? budgetLeftPct(budget.spent, budget.budget) : null
  const spent = left === 0
  const voice = useVoice(open, {
    onText: (said) => {
      setError(null)
      setText((t) => appendTranscript(t, said).slice(0, MAX_TEXT))
      if (window.matchMedia('(hover: hover)').matches) field.current?.focus()
    },
    onLive: (said) => setText(appendTranscript(spoken.current, said).slice(0, MAX_TEXT)),
    onError: setError,
    onNothing: () => setUnheard(true),
    onBudget: setBudget,
  })
  const listening = voice.state.kind !== 'idle'
  const liveNow = voice.live && listening
  const recording = voice.state.kind === 'recording'
  const leftMs = VOICE_MAX_MS - voice.elapsed
  const compact = !typing && !text && !listening

  useLayoutEffect(() => {
    const el = field.current
    const log = list.current
    if (!el) return
    const top = log?.scrollTop ?? 0
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
    log?.scrollTo({ top: atBottom.current ? log.scrollHeight : top })
  }, [text, open, compact])

  const startVoice = () => {
    setError(null)
    setUnheard(false)
    if (voice.live) {
      spoken.current = text
      void voice.liveInput.start()
    } else {
      voice.input.start()
    }
  }

  const finishVoice = async (andSend: boolean) => {
    const said = await voice.liveInput.finish()
    if (said === null) return
    const message = appendTranscript(spoken.current, said).slice(0, MAX_TEXT)
    setText(message)
    if (andSend) await send(message)
  }

  const send = async (spokenMessage?: string) => {
    const message = (spokenMessage ?? text).trim()
    if (!message || sending || spent) return
    sends.current++
    setSending(true)
    setStatus('Tænker…')
    setError(null)
    atBottom.current = true
    const mine: ChatMessage = { id: `local-${Date.now()}`, role: 'user', content: message, changes: [], created_at: new Date().toISOString(), context: storedContextFor(place) }
    setMessages((m) => [...(m ?? []), mine])
    setText('')
    let res: api.ChatResult
    try {
      res = await api.chat(requestContext(place), message, setStatus)
    } catch (e) {
      setMessages((m) => (m ?? []).filter((x) => x.id !== mine.id))
      setText(message)
      setError(userMessage(e))
      if (e instanceof api.ChatError && e.budget) setBudget(e.budget)
      setSending(false)
      return
    }
    if (res.budget) setBudget(res.budget)
    try {
      await onChanged(res.changes)
    } catch (e) {
      setError(userMessage(e))
    }
    setMessages((m) => [
      ...(m ?? []),
      { id: `local-${Date.now()}-a`, role: 'assistant', content: res.reply, changes: res.changes, created_at: new Date().toISOString(), context: storedContextFor(place) },
    ])
    setSending(false)
  }

  const startFresh = async () => {
    sends.current++
    const before = shown ?? []
    setMessages([])
    setError(null)
    try {
      await api.startFreshChat()
    } catch (e) {
      setMessages((m) => [...before, ...(m ?? [])])
      setError(userMessage(e))
    }
  }

  if (!open && !present) return null

  return (
    <>
    {!rail && <div className={`chat-scrim${open ? '' : ' leaving'}`} onClick={close} />}
    <section ref={panel} className={`chat-panel${open ? '' : ' leaving'}`} role="dialog" aria-label="Sous" tabIndex={-1} data-scope={contextLabelOf(place)}>
      {!rail && open && <BackCloses onClose={close} />}
      <header className="chat-head">
        <span className="chat-avatar"><ChefHat /></span>
        <h2>Sous</h2>
        <button className="icon-btn quiet on-color" aria-label="Ny samtale" title="Ny samtale" disabled={!shown?.length || sending} onClick={startFresh}><NewChat /></button>
        <button className="icon-btn quiet on-color" aria-label="Luk" onClick={close}><Close /></button>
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
        {shown === null && !error && <p className="chat-hint">Henter samtalen…</p>}
        {shown?.length === 0 && !spent && (
          <div className="chat-intro">
            <p><strong>Hej, jeg er Sous, din souschef.</strong> {introFor(place)}</p>
          </div>
        )}
        {shown?.map((m, i) => {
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
                    const planId = changePlanId(m, c)
                    const here = planId !== null && planId === place.planId
                    const key = `${m.id}:${n}`
                    const show = (day: number | null) => {
                      close()
                      onShowPlan(planId, here ? day : null)
                    }
                    if (isProposal(c) && here) {
                      return (
                        <ProposalCard
                          key={`p-${c.date ?? n}-${c.part}`}
                          change={c}
                          dinners={dinners}
                          today={todayIn()}
                          declined={declined.has(key)}
                          busy={busy || sending}
                          onAccept={(day) => {
                            setError(null)
                            onAcceptPlan(day, c.part, c.recipe_id, c.from_id).catch((e) => setError(userMessage(e)))
                          }}
                          onDecline={() => setDeclined((d) => new Set(d).add(key))}
                          onUndo={onUndoPlan}
                          onShow={show}
                        />
                      )
                    }
                    return (
                      <PlanCard
                        key={`p-${c.date ?? n}-${c.part}`}
                        change={c}
                        dinners={dinners}
                        elsewhere={!here}
                        gone={planId === null}
                        busy={busy || sending}
                        onUndo={onUndoPlan}
                        onShow={show}
                      />
                    )
                  })}
                  {others.map((c, n) => c.kind === 'list'
                    ? <ListCard key={`l-${n}`} change={c} items={items} busy={busy || sending} onUndo={onUndoList} onShow={() => {
                      close()
                      onShowList(c.list_id)
                    }} />
                    : <SettingCard key={`s-${n}`} change={c} household={household} busy={busy || sending} onUndo={() => {
                      onUndoSetting(c).catch((e) => setError(userMessage(e)))
                    }} onShow={() => {
                      if (!rail) close()
                      onShowSettings(c)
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
        {unheard && !error && <p className="chat-hint" role="status">Hørte ikke noget.</p>}
      </div>

      {spent && !error && <p className="chat-spent">Sous har fri resten af dagen.</p>}
      {shown?.length === 0 && !spent && !text && (
        <div className="chat-chips chat-starters" role="group" aria-label="Forslag">
          {suggestionsFor(place).slice(0, STARTERS).map((s) => (
            <button key={s} type="button" className="sous-starter" onClick={() => {
              setText(s)
              field.current?.focus()
            }}>{s}</button>
          ))}
        </div>
      )}

      <form
        className={`chat-field${compact ? ' compact' : ''}`}
        onSubmit={(e) => {
          e.preventDefault()
          if (liveNow) {
            if (recording) void finishVoice(true)
            return
          }
          send()
        }}
      >
        <textarea
          ref={field}
          rows={1}
          value={text}
          maxLength={MAX_TEXT}
          hidden={listening && !voice.live}
          readOnly={liveNow}
          disabled={sending || spent}
          aria-label="Besked til Sous"
          placeholder={spent ? 'Prøv igen i morgen' : placeholderFor(place)}
          onFocus={() => setTyping(true)}
          onBlur={() => setTyping(false)}
          onChange={(e) => {
            setUnheard(false)
            setText(e.target.value)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              send()
            }
          }}
        />
        {listening && !voice.live && (
          <p className="chat-voice" role="status">
            {voice.state.kind === 'recording'
              ? <><span className="chat-rec" aria-hidden="true" ref={voice.levelDot} />{elapsedText(voice.elapsed)}<span className="chat-voice-max">/ {elapsedText(VOICE_MAX_MS)}</span></>
              : <><span className="chat-pulse" aria-hidden="true" />{voice.state.kind === 'opening' ? 'Starter…' : 'Skriver…'}</>}
          </p>
        )}
        <div className="chat-actions" onMouseDown={(e) => e.preventDefault()}>
          {listening && (
            <button type="button" className="chat-voice-cancel" aria-label="Annullér" onClick={() => (voice.live ? voice.liveInput.cancel() : voice.input.cancel())}>
              <Close />
            </button>
          )}
          {liveNow && (
            <p className="chat-listen" role="status">
              {recording
                ? <><Waveform levels={voice.levels} /><span className="sr-only">Optager</span>{leftMs <= COUNTDOWN_MS && <span className="chat-countdown">{elapsedText(leftMs)}</span>}</>
                : <><span className="chat-pulse" aria-hidden="true" />{voice.state.kind === 'opening' ? 'Starter…' : 'Skriver…'}</>}
            </p>
          )}
          {liveNow && (
            <button type="button" className="chat-stop" aria-label="Stop" disabled={!recording} onClick={() => void finishVoice(false)}>
              <Stop />
            </button>
          )}
          {voice.available && !liveNow && (
            <button
              type="button"
              className={`chat-mic${voice.state.kind === 'recording' ? ' on' : voice.state.kind === 'opening' ? ' starting' : ''}`}
              aria-label={voice.state.kind === 'recording' ? 'Stop' : voice.state.kind === 'opening' ? 'Annullér' : 'Tal'}
              aria-busy={voice.state.kind === 'opening' || undefined}
              disabled={voice.state.kind === 'transcribing' || sending || spent}
              onClick={() => {
                if (voice.state.kind === 'recording') {
                  voice.input.stop()
                  return
                }
                if (voice.state.kind === 'opening') {
                  voice.input.cancel()
                  return
                }
                startVoice()
              }}
            >
              {voice.state.kind === 'recording' ? <Stop /> : <Mic />}
            </button>
          )}
          {(!listening || liveNow) && (
            <button type="submit" className="chat-send" aria-label="Send til Sous" aria-busy={(liveNow && !recording) || undefined} disabled={!text.trim() || sending || spent || (liveNow && !recording)}>
              <Send />
            </button>
          )}
        </div>
      </form>
      {left !== null && !spent && <p className="chat-budget">Kvote i dag: {left} % tilbage</p>}
    </section>
    </>
  )
}
