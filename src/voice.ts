export const VOICE_MAX_MS = 30_000
const VOICE_MIN_MS = 500
const VOICE_BITS_PER_SECOND = 32_000
const MIME_TYPES = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/webm']

export type VoiceState = { kind: 'idle' } | { kind: 'recording'; startedAt: number } | { kind: 'transcribing' }

type Track = { stop(): void }
export type MicStream = { getTracks(): Track[] }
export type Recorder = {
  mimeType: string
  start(): void
  stop(): void
  ondataavailable: ((e: { data: Blob }) => void) | null
  onstop: (() => void) | null
}

export type VoiceDeps = {
  getUserMedia(): Promise<MicStream>
  record(stream: MicStream): Recorder
  transcribe(audio: Blob, seconds: number): Promise<string>
  now(): number
  setTimer(fn: () => void, ms: number): unknown
  clearTimer(id: unknown): void
}

export function pickMimeType(isTypeSupported: (type: string) => boolean): string | undefined {
  return MIME_TYPES.find((t) => isTypeSupported(t))
}

export function appendTranscript(current: string, said: string): string {
  const add = said.trim()
  if (!add) return current
  const before = current.trimEnd()
  return before ? `${before} ${add}` : add
}

export const elapsedText = (ms: number) => {
  const s = Math.min(Math.floor(ms / 1000), VOICE_MAX_MS / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

function micError(e: unknown): string {
  const name = (e as { name?: unknown } | null)?.name
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'Giv adgang til mikrofonen.'
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'Ingen mikrofon fundet.'
  return 'Mikrofonen virker ikke.'
}

const IDLE: VoiceState = { kind: 'idle' }

export class VoiceInput {
  state: VoiceState = IDLE
  private listeners = new Set<() => void>()
  private take = 0
  private opening = false
  private recorder: Recorder | null = null
  private stream: MicStream | null = null
  private timer: unknown = null

  constructor(
    private deps: VoiceDeps,
    private onText: (text: string) => void,
    private onError: (message: string) => void,
  ) {}

  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => void this.listeners.delete(fn)
  }

  getState = () => this.state

  private set(state: VoiceState) {
    this.state = state
    for (const fn of this.listeners) fn()
  }

  async start() {
    if (this.state.kind !== 'idle' || this.opening) return
    this.opening = true
    const take = ++this.take
    let stream: MicStream
    try {
      stream = await this.deps.getUserMedia()
    } catch (e) {
      this.opening = false
      if (take === this.take) this.onError(micError(e))
      return
    }
    this.opening = false
    if (take !== this.take) {
      for (const t of stream.getTracks()) t.stop()
      return
    }
    let recorder: Recorder
    const chunks: Blob[] = []
    try {
      recorder = this.deps.record(stream)
      recorder.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data)
      }
      recorder.onstop = () => void this.finish(take, recorder, chunks)
      recorder.start()
    } catch (e) {
      for (const t of stream.getTracks()) t.stop()
      this.onError(micError(e))
      return
    }
    this.stream = stream
    this.recorder = recorder
    this.set({ kind: 'recording', startedAt: this.deps.now() })
    this.timer = this.deps.setTimer(() => this.stop(), VOICE_MAX_MS)
  }

  stop() {
    if (this.state.kind !== 'recording' || !this.recorder) return
    this.deps.clearTimer(this.timer)
    this.timer = null
    this.recorder.stop()
  }

  cancel() {
    this.take++
    this.stop()
    this.release()
    this.set(IDLE)
  }

  dispose() {
    this.cancel()
    this.listeners.clear()
  }

  private release() {
    if (this.timer !== null) this.deps.clearTimer(this.timer)
    this.timer = null
    for (const t of this.stream?.getTracks() ?? []) t.stop()
    this.stream = null
    this.recorder = null
  }

  private async finish(take: number, recorder: Recorder, chunks: Blob[]) {
    if (take !== this.take) return
    const ms = this.state.kind === 'recording' ? this.deps.now() - this.state.startedAt : 0
    this.release()
    const audio = new Blob(chunks, { type: (chunks[0]?.type || recorder.mimeType || 'audio/webm') })
    if (ms < VOICE_MIN_MS || !audio.size) {
      this.set(IDLE)
      return
    }
    this.set({ kind: 'transcribing' })
    try {
      const text = await this.deps.transcribe(audio, Math.min(ms, VOICE_MAX_MS) / 1000)
      if (take === this.take) this.onText(text)
    } catch (e) {
      if (take === this.take) this.onError(e instanceof Error ? e.message : String(e))
    }
    if (take === this.take) this.set(IDLE)
  }
}

export function voiceSupported(): boolean {
  return typeof window !== 'undefined' && typeof window.MediaRecorder === 'function' && typeof navigator.mediaDevices?.getUserMedia === 'function'
}

export function browserVoiceDeps(transcribe: VoiceDeps['transcribe']): VoiceDeps {
  return {
    getUserMedia: () => navigator.mediaDevices.getUserMedia({ audio: true }),
    record: (stream) => {
      const mimeType = pickMimeType((t) => MediaRecorder.isTypeSupported(t))
      return new MediaRecorder(stream as MediaStream, { audioBitsPerSecond: VOICE_BITS_PER_SECOND, ...(mimeType ? { mimeType } : {}) }) as unknown as Recorder
    },
    transcribe,
    now: () => Date.now(),
    setTimer: (fn, ms) => window.setTimeout(fn, ms),
    clearTimer: (id) => window.clearTimeout(id as number),
  }
}
