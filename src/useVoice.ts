import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import * as api from './api'
import type { Budget } from './api'
import { browserVoiceDeps, VoiceInput, voiceSupported } from './voice'

type Handlers = { onText(text: string): void; onError(message: string): void; onNothing(): void; onBudget(budget: Budget): void }

export function useVoice(open: boolean, handlers: Handlers) {
  const latest = useRef(handlers)
  useEffect(() => {
    latest.current = handlers
  })
  const [available, setAvailable] = useState(false)
  const [input] = useState(() => new VoiceInput(
    browserVoiceDeps(async (audio, seconds) => {
      try {
        const res = await api.transcribe(audio, seconds)
        if (res.budget) latest.current.onBudget(res.budget)
        return res.text
      } catch (e) {
        if (e instanceof api.ChatError && e.budget) latest.current.onBudget(e.budget)
        throw e
      }
    }),
    (text) => latest.current.onText(text),
    (message) => latest.current.onError(message),
    () => latest.current.onNothing(),
  ))
  const state = useSyncExternalStore(input.subscribe, input.getState)
  const [now, setNow] = useState(0)

  useEffect(() => {
    if (!open || !voiceSupported()) return
    let live = true
    api.voiceAvailable().then((ok) => live && setAvailable(ok))
    return () => {
      live = false
    }
  }, [open])

  useEffect(() => {
    if (!open) input.cancel()
  }, [open, input])

  useEffect(() => () => input.cancel(), [input])

  useEffect(() => {
    if (state.kind !== 'recording') return
    setNow(Date.now())
    const id = window.setInterval(() => setNow(Date.now()), 250)
    return () => window.clearInterval(id)
  }, [state])

  const levelDot = useCallback((el: HTMLElement | null) => {
    input.onLevel = el ? (level) => el.style.setProperty('--level', level.toFixed(2)) : null
  }, [input])

  return { available, state, levelDot, elapsed: state.kind === 'recording' ? Math.max(0, now - state.startedAt) : 0, input }
}
