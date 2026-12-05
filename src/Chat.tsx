import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { BackCloses } from './Sheet'
import * as api from './api'
import type { Budget, ChatMessage } from './api'
import { Close, Send, Spark } from './icons'
import { budgetLeftPct } from '../supabase/functions/chat/logic'

const suggestions = ['Mere fisk', 'Hurtigere retter i hverdagen', 'Noget asiatisk']

export function Chat({ planId, onChanged }: { planId: string; onChanged: (days: number[]) => Promise<void> }) {
  const [open, setOpen] = useState(false)
  const [messages, setMessages] = useState<ChatMessage[] | null>(null)
  const [budget, setBudget] = useState<Budget | null>(null)
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const field = useRef<HTMLTextAreaElement>(null)
  const list = useRef<HTMLDivElement>(null)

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
        setMessages(m)
        setBudget(b)
      })
      .catch((e) => live && setError(e instanceof Error ? e.message : String(e)))
    return () => {
      live = false
    }
  }, [open, messages, planId])

  useEffect(() => {
    if (open) field.current?.focus()
  }, [open])

  useLayoutEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight })
  }, [messages, sending, open])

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
    setError(null)
    const mine: ChatMessage = { id: `local-${Date.now()}`, role: 'user', content: message, changes: [], created_at: new Date().toISOString() }
    setMessages((m) => [...(m ?? []), mine])
    setText('')
    try {
      const res = await api.chat(planId, message)
      setMessages((m) => [
        ...(m ?? []),
        { id: `local-${Date.now()}-a`, role: 'assistant', content: res.reply, changes: res.changes, created_at: new Date().toISOString() },
      ])
      if (res.budget) setBudget(res.budget)
      await onChanged([...new Set(res.changes.map((c) => c.day))])
    } catch (e) {
      setMessages((m) => (m ?? []).filter((x) => x.id !== mine.id))
      setText(message)
      setError(e instanceof Error ? e.message : String(e))
      if (e instanceof api.ChatError && e.budget) setBudget(e.budget)
    } finally {
      setSending(false)
    }
  }

  if (!open) {
    return (
      <button className="chat-fab" aria-label="Ret planen med Claude" onClick={() => setOpen(true)}>
        <Spark />
      </button>
    )
  }

  return (
    <section className="chat-panel" role="dialog" aria-label="Ret planen med Claude">
      <BackCloses onClose={() => setOpen(false)} />
      <header className="chat-head">
        <Spark />
        <h2>Ret planen med Claude</h2>
        <button className="icon-btn quiet" aria-label="Luk" onClick={() => setOpen(false)}><Close /></button>
      </header>

      <div className="chat-list" ref={list} aria-live="polite">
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
                  <li key={`${c.day}-${c.part}`}>
                    <strong>Dag {c.day}{c.part === 'side' ? ', tilbehør' : ''}:</strong> {c.from ? <><s>{c.from}</s> → </> : null}{c.to}
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
        {sending && (
          <div className="chat-msg assistant typing" aria-label="Claude skriver">
            <span /><span /><span />
          </div>
        )}
      </div>

      {error && <p className="error chat-error">{error}</p>}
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
