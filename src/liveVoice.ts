import type { Budget } from '../supabase/functions/chat/context'
import { VOICE_MAX_MS, SilenceDetector, VAD_MARGIN, type MicStream, type Recorder } from './voice'

export const LIVE_COMMIT_SILENCE_MS = 700
export const LIVE_FINISH_TIMEOUT_MS = 2_500
const VOICE_MIN_MS = 500
const BUFFER_MAX_FRAMES = 400

export type LiveState = { kind: 'idle' } | { kind: 'opening' } | { kind: 'recording'; startedAt: number } | { kind: 'finishing' } | { kind: 'transcribing' }

export type LiveSocket = {
  send(data: string | ArrayBuffer): void
  close(): void
  onopen: (() => void) | null
  onmessage: ((e: { data: unknown }) => void) | null
  onclose: (() => void) | null
  onerror: (() => void) | null
}

export type Capture = {
  start(stream: MicStream, onPcm: (pcm: ArrayBuffer) => void, onLevel: (level: number) => void): Promise<void>
  close(): void
}

export type LiveDeps = {
  getUserMedia(): Promise<MicStream>
  capture(): Capture
  record(stream: MicStream): Recorder
  connect(): Promise<LiveSocket>
  transcribe(audio: Blob, seconds: number): Promise<string>
  now(): number
  setTimer(fn: () => void, ms: number): unknown
  clearTimer(id: unknown): void
}

export type LiveHandlers = {
  onLive(transcript: string): void
  onError(message: string): void
  onNothing(): void
  onBudget(budget: Budget): void
}

type Item = { interim: string; final: string | null }

/** What has been said so far: one entry per spoken phrase, its final text replacing the words heard while it was spoken. */
export class Transcript {
  private order: string[] = []
  private items = new Map<string, Item>()

  private item(id: string, after: string | null = null): Item {
    let item = this.items.get(id)
    if (!item) {
      item = { interim: '', final: null }
      this.items.set(id, item)
      const at = after ? this.order.indexOf(after) : -1
      if (at >= 0) this.order.splice(at + 1, 0, id)
      else this.order.push(id)
    }
    return item
  }

  committed(id: string, previous: string | null) {
    this.item(id, previous)
  }

  delta(id: string, text: string) {
    this.item(id).interim += text
  }

  final(id: string, text: string) {
    this.item(id).final = text
  }

  failed(id: string) {
    const item = this.item(id)
    item.final ??= item.interim
  }

  get heard() {
    return this.order.length > 0
  }

  text() {
    return this.order.map((id) => {
      const item = this.items.get(id)!
      return (item.final ?? item.interim).trim()
    }).filter(Boolean).join(' ')
  }
}

function micError(e: unknown): string {
  const name = (e as { name?: unknown } | null)?.name
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'Giv adgang til mikrofonen.'
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'Ingen mikrofon fundet.'
  return 'Mikrofonen virker ikke.'
}

type Mode = 'connecting' | 'live' | 'upload'
type Waiter = { resolve(): void }

/**
 * Dictation that shows the words while they are spoken. Audio streams through our `listen` function; a recording
 * made alongside it is uploaded the old way when the stream fails.
 */
export class LiveVoice {
  state: LiveState = { kind: 'idle' }
  onLevel: ((level: number) => void) | null = null
  private listeners = new Set<() => void>()
  private take = 0
  private mode: Mode = 'connecting'
  private stream: MicStream | null = null
  private capture: Capture | null = null
  private recorder: Recorder | null = null
  private chunks: Blob[] = []
  private recorded: Promise<Blob> | null = null
  private socket: LiveSocket | null = null
  private buffered: ArrayBuffer[] = []
  private transcript = new Transcript()
  private capTimer: unknown = null
  private waiter: Waiter | null = null
  private closed = false
  private finishing: Promise<string | null> | null = null

  constructor(private deps: LiveDeps, private handlers: LiveHandlers) {}

  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => void this.listeners.delete(fn)
  }

  getState = () => this.state

  private set(state: LiveState) {
    this.state = state
    for (const fn of this.listeners) fn()
  }

  async start() {
    if (this.state.kind !== 'idle') return
    const take = ++this.take
    this.set({ kind: 'opening' })
    this.mode = 'connecting'
    this.transcript = new Transcript()
    this.buffered = []
    this.chunks = []
    this.closed = false
    this.finishing = null
    let capture: Capture | null = null
    try {
      capture = this.deps.capture()
    } catch {
      capture = null
    }
    this.capture = capture
    this.open(take)
    let stream: MicStream
    try {
      stream = await this.deps.getUserMedia()
    } catch (e) {
      if (take !== this.take) return
      this.take++
      this.drop()
      this.set({ kind: 'idle' })
      this.handlers.onError(micError(e))
      return
    }
    if (take !== this.take) {
      for (const t of stream.getTracks()) t.stop()
      return
    }
    this.stream = stream
    try {
      const recorder = this.deps.record(stream)
      this.recorded = new Promise<Blob>((resolve) => {
        recorder.ondataavailable = (e) => {
          if (e.data.size) this.chunks.push(e.data)
        }
        recorder.onstop = () => resolve(new Blob(this.chunks, { type: this.chunks[0]?.type || recorder.mimeType || 'audio/webm' }))
      })
      recorder.start()
      this.recorder = recorder
    } catch (e) {
      this.take++
      this.drop()
      this.set({ kind: 'idle' })
      this.handlers.onError(micError(e))
      return
    }
    const startedAt = this.deps.now()
    const detector = new SilenceDetector(startedAt, LIVE_COMMIT_SILENCE_MS)
    let committedSpeech: number | null = null
    let last = startedAt
    try {
      if (!capture) throw new Error('no capture')
      await capture.start(stream, (pcm) => this.pcm(take, pcm), (level) => {
        if (take !== this.take || this.state.kind !== 'recording') return
        const t = this.deps.now()
        const verdict = detector.push(level, t, t - last)
        last = t
        this.onLevel?.(Math.min(1, level / (detector.threshold * VAD_MARGIN)))
        if (verdict === 'stop' && detector.lastSpeechAt !== committedSpeech) {
          committedSpeech = detector.lastSpeechAt
          this.sendJson({ type: 'commit' })
        }
        if (verdict === 'nothing' && !this.transcript.heard) {
          this.cancel()
          this.handlers.onNothing()
        }
      })
    } catch {
      this.fallBack()
    }
    if (take !== this.take) return
    this.set({ kind: 'recording', startedAt })
    this.capTimer = this.deps.setTimer(() => void this.finish(), VOICE_MAX_MS)
  }

  private open(take: number) {
    this.deps.connect().then((socket) => {
      if (take !== this.take || this.mode === 'upload' || this.finishing) {
        socket.close()
        return
      }
      this.socket = socket
      socket.onopen = () => {
        if (take !== this.take || this.mode === 'upload') return
        this.mode = 'live'
        for (const pcm of this.buffered) socket.send(pcm)
        this.buffered = []
      }
      socket.onmessage = (e) => this.message(take, e.data)
      socket.onclose = () => this.socketGone(take)
      socket.onerror = () => this.socketGone(take)
    }, () => {
      if (take === this.take) this.fallBack()
    })
  }

  private pcm(take: number, pcm: ArrayBuffer) {
    if (take !== this.take || this.finishing) return
    if (this.mode === 'live' && this.socket) this.socket.send(pcm)
    else if (this.mode === 'connecting' && this.buffered.length < BUFFER_MAX_FRAMES) this.buffered.push(pcm)
  }

  private sendJson(event: Record<string, unknown>) {
    if (this.mode !== 'live' || !this.socket) return
    try {
      this.socket.send(JSON.stringify(event))
    } catch {
      this.fallBack()
    }
  }

  private message(take: number, data: unknown) {
    if (take !== this.take || typeof data !== 'string') return
    let e: { type?: unknown; item?: unknown; previous?: unknown; text?: unknown; status?: unknown; error?: unknown; budget?: unknown }
    try {
      e = JSON.parse(data)
    } catch {
      return
    }
    const item = typeof e.item === 'string' ? e.item : null
    const text = typeof e.text === 'string' ? e.text : ''
    if (e.budget) this.handlers.onBudget(e.budget as Budget)
    if (this.mode === 'upload' && e.type !== 'done') return
    switch (e.type) {
      case 'committed':
        if (item) this.transcript.committed(item, typeof e.previous === 'string' ? e.previous : null)
        break
      case 'delta':
        if (item) this.transcript.delta(item, text)
        break
      case 'final':
        if (item) this.transcript.final(item, text)
        break
      case 'failed':
        if (item) this.transcript.failed(item)
        break
      case 'cap':
        void this.finish()
        return
      case 'error':
        this.fallBack()
        return
      case 'refused':
        if (e.status === 429 || e.status === 403 || e.status === 409) {
          this.cancel()
          this.handlers.onError(typeof e.error === 'string' ? e.error : 'Det gik galt. Prøv igen.')
        } else {
          this.fallBack()
        }
        return
      case 'done':
        this.closed = true
        this.waiter?.resolve()
        return
      default:
        return
    }
    if (this.mode !== 'upload') this.handlers.onLive(this.transcript.text())
  }

  private socketGone(take: number) {
    if (take !== this.take) return
    this.closed = true
    this.waiter?.resolve()
    if (this.mode !== 'upload' && !this.finishing) this.fallBack()
  }

  private fallBack() {
    if (this.mode === 'upload') return
    const wasLive = this.mode === 'live'
    this.mode = 'upload'
    this.buffered = []
    if (wasLive && this.socket && !this.closed) {
      try {
        this.socket.send(JSON.stringify({ type: 'cancel' }))
      } catch {}
    } else {
      this.closeSocket()
    }
    this.waiter?.resolve()
  }

  private closeSocket() {
    const socket = this.socket
    this.socket = null
    if (!socket) return
    socket.onmessage = null
    socket.onclose = null
    socket.onerror = null
    try {
      socket.close()
    } catch {}
  }

  /** Ends the recording and resolves with everything said, or null when nothing came through. */
  finish(): Promise<string | null> {
    if (this.state.kind === 'opening') {
      this.cancel()
      return Promise.resolve(null)
    }
    if (this.state.kind !== 'recording') return this.finishing ?? Promise.resolve(null)
    this.finishing = this.finishTake(this.take, this.state.startedAt)
    return this.finishing
  }

  private async finishTake(take: number, startedAt: number): Promise<string | null> {
    const ms = this.deps.now() - startedAt
    this.set({ kind: 'finishing' })
    this.deps.clearTimer(this.capTimer)
    this.capTimer = null
    this.stopMic()
    if (this.mode === 'live') {
      this.sendJson({ type: 'finish' })
      await this.settle()
    }
    if (take !== this.take) return null
    if (this.mode === 'upload') await this.settle()
    if (take !== this.take) return null
    if (this.mode !== 'upload') {
      const said = this.transcript.text()
      this.closeSocket()
      this.release()
      this.set({ kind: 'idle' })
      return said
    }
    this.closeSocket()
    const audio = await (this.recorded ?? Promise.resolve(new Blob()))
    if (take !== this.take) return null
    this.release()
    if (ms < VOICE_MIN_MS || !audio.size) {
      this.set({ kind: 'idle' })
      return null
    }
    this.set({ kind: 'transcribing' })
    try {
      const said = await this.deps.transcribe(audio, Math.min(ms, VOICE_MAX_MS) / 1000)
      if (take !== this.take) return null
      this.handlers.onLive(said)
      this.set({ kind: 'idle' })
      return said
    } catch (e) {
      if (take !== this.take) return null
      this.set({ kind: 'idle' })
      this.handlers.onError(e instanceof Error ? e.message : String(e))
      return null
    }
  }

  private settle() {
    if (this.closed || !this.socket) return Promise.resolve()
    return new Promise<void>((resolve) => {
      const timer = this.deps.setTimer(() => done(), LIVE_FINISH_TIMEOUT_MS)
      const done = () => {
        this.deps.clearTimer(timer)
        this.waiter = null
        resolve()
      }
      this.waiter = { resolve: done }
    })
  }

  private stopMic() {
    this.capture?.close()
    this.capture = null
    this.onLevel?.(0)
    try {
      this.recorder?.stop()
    } catch {}
    this.recorder = null
    for (const t of this.stream?.getTracks() ?? []) t.stop()
    this.stream = null
  }

  private release() {
    this.stopMic()
    this.buffered = []
    this.recorded = null
    this.chunks = []
  }

  private drop() {
    this.deps.clearTimer(this.capTimer)
    this.capTimer = null
    if (this.mode === 'live') this.sendJson({ type: 'cancel' })
    this.closeSocket()
    this.release()
  }

  cancel() {
    if (this.state.kind === 'idle') return
    this.take++
    this.drop()
    this.waiter?.resolve()
    this.finishing = null
    this.set({ kind: 'idle' })
    this.handlers.onLive('')
  }

  dispose() {
    this.cancel()
    this.listeners.clear()
  }
}

export function liveSupported(): boolean {
  return typeof window !== 'undefined' && typeof window.AudioWorkletNode === 'function' && typeof window.WebSocket === 'function'
}
