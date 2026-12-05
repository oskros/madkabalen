import { useLayoutEffect, useRef, useState } from 'react'
import { Loader, Send, Spark } from './icons'

const suggestions = ['Mere fisk', 'Hurtigere retter i hverdagen', 'Noget asiatisk']

export function ClaudePrompt({ onSend, busy, error, left }: {
  onSend: (text: string) => Promise<boolean> | null
  busy: boolean
  error: string | null
  left: number | null
}) {
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [failed, setFailed] = useState(false)
  const field = useRef<HTMLTextAreaElement>(null)

  useLayoutEffect(() => {
    const el = field.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [text])

  const send = async () => {
    const wish = text.trim()
    if (!wish || busy) return
    setSending(true)
    setFailed(false)
    const ok = await onSend(wish)
    setSending(false)
    if (ok) setText('')
    else setFailed(true)
  }

  return (
    <div className="claude-prompt">
      <div className="claude-head">
        <Spark />
        <h3>Ret planen med Claude</h3>
        {left !== null && <span className="claude-left">{left} {left === 1 ? 'forespørgsel' : 'forespørgsler'} tilbage i dag</span>}
      </div>
      <form
        className="claude-field"
        onSubmit={(e) => {
          e.preventDefault()
          send()
        }}
      >
        <textarea
          ref={field}
          rows={1}
          value={text}
          maxLength={300}
          disabled={sending}
          aria-label="Hvad skal Claude ændre i planen?"
          placeholder="Skriv hvad der skal ændres, fx noget asiatisk på dag 3"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              send()
            }
          }}
        />
        <button type="submit" className="claude-send" aria-label="Send til Claude" disabled={!text.trim() || busy}>
          {sending ? <Loader /> : <Send />}
        </button>
      </form>
      {sending ? (
        <p className="claude-status" role="status"><Loader />Claude retter planen…</p>
      ) : (
        <div className="claude-chips">
          {suggestions.map((s) => (
            <button key={s} type="button" className="chip" onClick={() => {
              setText(s)
              field.current?.focus()
            }}>{s}</button>
          ))}
        </div>
      )}
      {failed && error && <p className="error">{error}</p>}
    </div>
  )
}
