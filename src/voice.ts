export const VOICE_MAX_MS = 30_000
const VOICE_MIN_MS = 500
const VOICE_BITS_PER_SECOND = 32_000
const MIME_TYPES = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/webm']
export const VAD_CALIBRATION_MS = 300
export const VAD_SILENCE_MS = 1500
export const VAD_NO_SPEECH_MS = 4000
export const VAD_MARGIN = 3
export const VAD_SPEECH_MIN_MS = 120
const VAD_MIN_LEVEL = 0.006
const VAD_FLOOR_RISE_MS = 2000
const VAD_TICK_MS = 50
const VAD_FFT_SIZE = 1024

export type VoiceState = { kind: 'idle' } | { kind: 'opening' } | { kind: 'recording'; startedAt: number } | { kind: 'transcribing' }

type Track = { stop(): void }
export type MicStream = { getTracks(): Track[] }
export type Recorder = {
  mimeType: string
  start(): void
  stop(): void
  ondataavailable: ((e: { data: Blob }) => void) | null
  onstop: (() => void) | null
}

export type LevelMeter = {
  listen(stream: MicStream, onLevel: (level: number) => void): void
  close(): void
}

export type VoiceDeps = {
  getUserMedia(): Promise<MicStream>
  meter(): LevelMeter | null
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

export type SilenceVerdict = 'stop' | 'nothing' | null

export class SilenceDetector {
  private floor = Infinity
  private loudSince: number | null = null
  private lastSpeech: number | null = null
  private live = false

  constructor(private startedAt: number, private silenceMs = VAD_SILENCE_MS) {}

  get threshold() {
    return Math.max(VAD_MIN_LEVEL, (Number.isFinite(this.floor) ? this.floor : 0) * VAD_MARGIN)
  }

  get heard() {
    return this.lastSpeech !== null
  }

  get lastSpeechAt() {
    return this.lastSpeech
  }

  push(level: number, t: number, dt = VAD_TICK_MS): SilenceVerdict {
    if (level > 0) this.live = true
    if (t - this.startedAt < VAD_CALIBRATION_MS) {
      this.floor = Math.min(this.floor, level)
      return null
    }
    const loud = level > this.threshold
    if (loud) {
      this.loudSince ??= t
      if (t - this.loudSince >= VAD_SPEECH_MIN_MS) this.lastSpeech = t
    } else {
      this.loudSince = null
      this.floor = level < this.floor ? level : this.floor + (level - this.floor) * Math.min(1, dt / VAD_FLOOR_RISE_MS)
    }
    if (this.lastSpeech !== null) return !loud && t - this.lastSpeech >= this.silenceMs ? 'stop' : null
    return this.live && t - this.startedAt >= VAD_NO_SPEECH_MS ? 'nothing' : null
  }
}

const IDLE: VoiceState = { kind: 'idle' }

export class VoiceInput {
  state: VoiceState = IDLE
  private listeners = new Set<() => void>()
  private take = 0
  private recorder: Recorder | null = null
  private stream: MicStream | null = null
  private timer: unknown = null
  private meter: LevelMeter | null = null
  onLevel: ((level: number) => void) | null = null

  constructor(
    private deps: VoiceDeps,
    private onText: (text: string) => void,
    private onError: (message: string) => void,
    private onNothing: () => void,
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
    if (this.state.kind !== 'idle') return
    const take = ++this.take
    this.set({ kind: 'opening' })
    let meter: LevelMeter | null = null
    try {
      meter = this.deps.meter()
    } catch {
      meter = null
    }
    let stream: MicStream
    try {
      stream = await this.deps.getUserMedia()
    } catch (e) {
      meter?.close()
      if (take !== this.take) return
      this.set(IDLE)
      this.onError(micError(e))
      return
    }
    if (take !== this.take) {
      meter?.close()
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
      meter?.close()
      for (const t of stream.getTracks()) t.stop()
      this.set(IDLE)
      this.onError(micError(e))
      return
    }
    this.stream = stream
    this.recorder = recorder
    const startedAt = this.deps.now()
    this.set({ kind: 'recording', startedAt })
    this.timer = this.deps.setTimer(() => this.stop(), VOICE_MAX_MS)
    if (meter) this.listen(meter, stream, startedAt)
  }

  private listen(meter: LevelMeter, stream: MicStream, startedAt: number) {
    const detector = new SilenceDetector(startedAt)
    let last = startedAt
    this.meter = meter
    try {
      meter.listen(stream, (level) => {
        if (this.meter !== meter) return
        const t = this.deps.now()
        const verdict = detector.push(level, t, t - last)
        last = t
        this.onLevel?.(Math.min(1, level / (detector.threshold * VAD_MARGIN)))
        if (verdict === 'stop') this.stop()
        if (verdict === 'nothing') {
          this.cancel()
          this.onNothing()
        }
      })
    } catch {
      this.closeMeter()
    }
  }

  private closeMeter() {
    this.meter?.close()
    this.meter = null
    this.onLevel?.(0)
  }

  stop() {
    if (this.state.kind !== 'recording' || !this.recorder) return
    this.deps.clearTimer(this.timer)
    this.timer = null
    this.closeMeter()
    const recorder = this.recorder
    this.recorder = null
    recorder.stop()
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
    this.closeMeter()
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
    meter: browserMeter,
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

function browserMeter(): LevelMeter | null {
  const Context = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (typeof Context !== 'function') return null
  const ctx = new Context()
  void ctx.resume().catch(() => {})
  let tick = 0
  let source: MediaStreamAudioSourceNode | null = null
  return {
    listen(stream, onLevel) {
      source = ctx.createMediaStreamSource(stream as MediaStream)
      const analyser = ctx.createAnalyser()
      analyser.fftSize = VAD_FFT_SIZE
      source.connect(analyser)
      const samples = new Float32Array(analyser.fftSize)
      tick = window.setInterval(() => {
        if (ctx.state !== 'running') return
        analyser.getFloatTimeDomainData(samples)
        let sum = 0
        for (const x of samples) sum += x * x
        onLevel(Math.sqrt(sum / samples.length))
      }, VAD_TICK_MS)
    },
    close() {
      window.clearInterval(tick)
      source?.disconnect()
      if (ctx.state !== 'closed') void ctx.close().catch(() => {})
    },
  }
}
