import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import * as api from './api'
import type { Budget } from './api'
import { browserLiveDeps } from './liveBrowser'
import { LiveVoice, liveSupported } from './liveVoice'
import { browserVoiceDeps, VoiceInput, voiceSupported } from './voice'

type Handlers = { onText(text: string): void; onLive(transcript: string): void; onError(message: string): void; onNothing(): void; onBudget(budget: Budget): void }

export function useVoice(open: boolean, handlers: Handlers) {
  const latest = useRef(handlers)
  useEffect(() => {
    latest.current = handlers
  })
  const [support, setSupport] = useState<api.VoiceSupport>({ voice: false, live: false })
  const [transcribe] = useState(() => async (audio: Blob, seconds: number) => {
    try {
      const res = await api.transcribe(audio, seconds)
      if (res.budget) latest.current.onBudget(res.budget)
      return res.text
    } catch (e) {
      if (e instanceof api.ChatError && e.budget) latest.current.onBudget(e.budget)
      throw e
    }
  })
  const [input] = useState(() => new VoiceInput(
    browserVoiceDeps(transcribe),
    (text) => latest.current.onText(text),
    (message) => latest.current.onError(message),
    () => latest.current.onNothing(),
  ))
  const [live] = useState(() => new LiveVoice(browserLiveDeps(transcribe), {
    onLive: (text) => latest.current.onLive(text),
    onError: (message) => latest.current.onError(message),
    onNothing: () => latest.current.onNothing(),
    onBudget: (budget) => latest.current.onBudget(budget),
  }))
  const isLive = support.live && liveSupported()
  const uploadState = useSyncExternalStore(input.subscribe, input.getState)
  const liveState = useSyncExternalStore(live.subscribe, live.getState)
  const state = isLive ? liveState : uploadState
  const [now, setNow] = useState(0)

  useEffect(() => {
    if (!open || !voiceSupported()) return
    let current = true
    api.voiceAvailable().then((s) => current && setSupport(s))
    return () => {
      current = false
    }
  }, [open])

  useEffect(() => {
    if (open) return
    input.cancel()
    live.cancel()
  }, [open, input, live])

  useEffect(() => () => {
    input.cancel()
    live.cancel()
  }, [input, live])

  useEffect(() => {
    if (state.kind !== 'recording') return
    setNow(Date.now())
    const id = window.setInterval(() => setNow(Date.now()), 250)
    return () => window.clearInterval(id)
  }, [state])

  const levelDot = useCallback((el: HTMLElement | null) => {
    input.onLevel = el ? (level) => el.style.setProperty('--level', level.toFixed(2)) : null
  }, [input])

  const levels = useCallback((push: ((level: number) => void) | null) => {
    live.onLevel = push
  }, [live])

  return {
    available: support.voice,
    live: isLive,
    state,
    levelDot,
    levels,
    elapsed: state.kind === 'recording' ? Math.max(0, now - state.startedAt) : 0,
    input,
    liveInput: live,
  }
}
