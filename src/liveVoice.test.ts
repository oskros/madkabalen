import { describe, expect, it } from 'vitest'
import { LIVE_COMMIT_SILENCE_MS, LIVE_FINISH_TIMEOUT_MS, LiveVoice, Transcript, type LiveDeps, type LiveSocket } from './liveVoice'
import { Pcm16Resampler, PCM_FRAME_SAMPLES } from './pcm'
import { VAD_CALIBRATION_MS, VAD_NO_SPEECH_MS, VOICE_MAX_MS, type MicStream, type Recorder } from './voice'

class FakeSocket implements LiveSocket {
  sent: (string | ArrayBuffer)[] = []
  closed = false
  onopen: (() => void) | null = null
  onmessage: ((e: { data: unknown }) => void) | null = null
  onclose: (() => void) | null = null
  onerror: (() => void) | null = null
  send(data: string | ArrayBuffer) {
    this.sent.push(data)
  }
  close() {
    this.closed = true
  }
  open() {
    this.onopen?.()
  }
  server(event: Record<string, unknown>) {
    this.onmessage?.({ data: JSON.stringify(event) })
  }
  get json() {
    return this.sent.filter((d): d is string => typeof d === 'string').map((d) => JSON.parse(d) as { type: string })
  }
  get audio() {
    return this.sent.filter((d): d is ArrayBuffer => d instanceof ArrayBuffer)
  }
}

const settle = async () => {
  for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0))
}

function setup(opts: { connect?: Error; capture?: Error; transcript?: string | Error; mic?: Error } = {}) {
  let clock = 1000
  const timers = new Map<number, { fn: () => void; ms: number }>()
  let nextTimer = 0
  const sockets: FakeSocket[] = []
  const stopped: string[] = []
  const uploads: { size: number; seconds: number }[] = []
  const capture = { onPcm: null as ((pcm: ArrayBuffer) => void) | null, onLevel: null as ((level: number) => void) | null, closed: 0 }
  const stream: MicStream = { getTracks: () => [{ stop: () => stopped.push('track') }] }
  const deps: LiveDeps = {
    getUserMedia: async () => {
      if (opts.mic) throw opts.mic
      return stream
    },
    capture: () => ({
      start: async (_s, onPcm, onLevel) => {
        if (opts.capture) throw opts.capture
        capture.onPcm = onPcm
        capture.onLevel = onLevel
      },
      close: () => void capture.closed++,
    }),
    record: () => {
      const r: Recorder = {
        mimeType: 'audio/webm;codecs=opus',
        ondataavailable: null,
        onstop: null,
        start() {},
        stop() {
          queueMicrotask(() => {
            r.ondataavailable?.({ data: new Blob(['lyd'], { type: 'audio/webm;codecs=opus' }) })
            r.onstop?.()
          })
        },
      }
      return r
    },
    connect: async () => {
      if (opts.connect) throw opts.connect
      const s = new FakeSocket()
      sockets.push(s)
      return s
    },
    transcribe: async (audio, seconds) => {
      uploads.push({ size: audio.size, seconds })
      if (opts.transcript instanceof Error) throw opts.transcript
      return opts.transcript ?? 'vi mangler rødkål'
    },
    now: () => clock,
    setTimer: (fn, ms) => {
      timers.set(++nextTimer, { fn, ms })
      return nextTimer
    },
    clearTimer: (id) => void timers.delete(id as number),
  }
  const live: string[] = []
  const errors: string[] = []
  const budgets: unknown[] = []
  let nothing = 0
  const voice = new LiveVoice(deps, {
    onLive: (t) => live.push(t),
    onError: (m) => errors.push(m),
    onNothing: () => void nothing++,
    onBudget: (b) => budgets.push(b),
  })
  const states: string[] = []
  voice.subscribe(() => states.push(voice.state.kind))
  const fire = (ms: number) => {
    for (const [id, t] of [...timers]) {
      if (t.ms !== ms) continue
      timers.delete(id)
      t.fn()
    }
  }
  return {
    voice, live, errors, budgets, states, sockets, stopped, uploads, capture, timers, fire,
    nothing: () => nothing,
    socket: () => sockets[0],
    frame: (n = 1) => {
      for (let i = 0; i < n; i++) capture.onPcm?.(new Int16Array(PCM_FRAME_SAMPLES).buffer)
    },
    hear: (level: number, ms: number) => {
      for (let t = 0; t < ms; t += 50) {
        clock += 50
        capture.onLevel?.(level)
      }
    },
    tick: (ms: number) => void (clock += ms),
  }
}

async function recording(opts: Parameters<typeof setup>[0] = {}) {
  const v = setup(opts)
  await v.voice.start()
  await settle()
  return v
}

describe('live transcript', () => {
  it('shows the words of a phrase while it is spoken and its final text once it is done', () => {
    const t = new Transcript()
    t.delta('a', 'Vi mangler ')
    t.delta('a', 'rødkål')
    expect(t.text()).toBe('Vi mangler rødkål')
    t.final('a', 'Vi mangler rødkål og flæskesteg.')
    expect(t.text()).toBe('Vi mangler rødkål og flæskesteg.')
  })

  it('keeps phrases in spoken order when their final texts arrive out of order', () => {
    const t = new Transcript()
    t.committed('a', null)
    t.committed('b', 'a')
    t.delta('c', 'og to liter')
    t.final('b', 'Og flæskesteg.')
    t.final('a', 'Rødkål.')
    expect(t.text()).toBe('Rødkål. Og flæskesteg. og to liter')
  })

  it('puts a phrase first heard by its commit after the one before it', () => {
    const t = new Transcript()
    t.delta('a', 'en')
    t.delta('c', 'tre')
    t.committed('b', 'a')
    t.delta('b', 'to')
    expect(t.text()).toBe('en to tre')
  })

  it('keeps the heard words of a phrase whose transcription failed', () => {
    const t = new Transcript()
    t.delta('a', 'rødkål')
    t.failed('a')
    expect(t.text()).toBe('rødkål')
  })
})

describe('pcm resampler', () => {
  it('turns 48 kHz into 24 kHz frames of 100 ms', () => {
    const r = new Pcm16Resampler(48_000)
    const frames = r.push(new Float32Array(9_600).fill(0.5))
    expect(frames).toHaveLength(2)
    expect(frames[0]).toHaveLength(PCM_FRAME_SAMPLES)
    expect(frames[0][0]).toBe(Math.round(0.5 * 0x7fff))
  })

  it('carries the position across blocks, so 44.1 kHz in 128-sample blocks gives 24,000 samples a second', () => {
    const r = new Pcm16Resampler(44_100)
    let samples = 0
    for (let i = 0; i < 44_100 / 128 * 2; i++) samples += r.push(new Float32Array(128).fill(0.1)).length * PCM_FRAME_SAMPLES
    expect(Math.abs(samples - 48_000)).toBeLessThanOrEqual(PCM_FRAME_SAMPLES)
  })

  it('clamps and scales to 16 bits', () => {
    const r = new Pcm16Resampler(24_000)
    const input = new Float32Array(PCM_FRAME_SAMPLES)
    input[0] = 2
    input[1] = -2
    input[2] = -0.5
    const [frame] = r.push(input)
    expect([...frame.slice(0, 3)]).toEqual([32767, -32768, -16384])
  })
})

describe('live voice', () => {
  it('streams audio once the socket opens, frames made before it included', async () => {
    const v = await recording()
    expect(v.voice.state).toEqual({ kind: 'recording', startedAt: 1000 })
    v.frame(2)
    expect(v.socket().audio).toHaveLength(0)
    v.socket().open()
    v.frame(1)
    expect(v.socket().audio).toHaveLength(3)
  })

  it('fills the field as words arrive, a final text replacing its words', async () => {
    const v = await recording()
    v.socket().open()
    v.socket().server({ type: 'delta', item: 'a', text: 'Vi mangler ' })
    v.socket().server({ type: 'delta', item: 'a', text: 'rødkål' })
    v.socket().server({ type: 'final', item: 'a', text: 'Vi mangler rødkål.' })
    expect(v.live).toEqual(['Vi mangler', 'Vi mangler rødkål', 'Vi mangler rødkål.'])
  })

  it('marks the end of a phrase after a short pause, keeps recording, and does not stop on silence', async () => {
    const v = await recording()
    v.socket().open()
    v.hear(0.001, VAD_CALIBRATION_MS)
    v.hear(0.2, 500)
    v.hear(0.001, LIVE_COMMIT_SILENCE_MS + 100)
    expect(v.socket().json).toEqual([{ type: 'commit' }])
    v.hear(0.001, 3000)
    expect(v.socket().json).toEqual([{ type: 'commit' }])
    expect(v.voice.state.kind).toBe('recording')
    v.hear(0.2, 500)
    v.hear(0.001, LIVE_COMMIT_SILENCE_MS + 100)
    expect(v.socket().json).toEqual([{ type: 'commit' }, { type: 'commit' }])
  })

  it('cancels quietly when nothing is said', async () => {
    const v = await recording()
    v.socket().open()
    v.hear(0.001, VAD_NO_SPEECH_MS + 100)
    expect(v.nothing()).toBe(1)
    expect(v.voice.state.kind).toBe('idle')
    expect(v.socket().json).toEqual([{ type: 'cancel' }])
    expect(v.live).toEqual([''])
  })

  it('sends mid-recording: stops the mic, waits for the last words and resolves with everything said', async () => {
    const v = await recording()
    v.socket().open()
    v.socket().server({ type: 'final', item: 'a', text: 'Vi mangler rødkål,' })
    v.socket().server({ type: 'delta', item: 'b', text: 'flæske' })
    const said = v.voice.finish()
    expect(v.voice.state.kind).toBe('finishing')
    expect(v.capture.closed).toBe(1)
    expect(v.stopped).toEqual(['track'])
    expect(v.socket().json.at(-1)).toEqual({ type: 'finish' })
    v.socket().server({ type: 'final', item: 'b', text: 'flæskesteg og to liter letmælk.' })
    v.socket().server({ type: 'done', budget: { spent: 5250, budget: 150000 } })
    expect(await said).toBe('Vi mangler rødkål, flæskesteg og to liter letmælk.')
    expect(v.budgets).toEqual([{ spent: 5250, budget: 150000 }])
    expect(v.voice.state.kind).toBe('idle')
    expect(v.socket().closed).toBe(true)
    expect(v.uploads).toEqual([])
  })

  it('sends what it has when the last words take too long', async () => {
    const v = await recording()
    v.socket().open()
    v.socket().server({ type: 'delta', item: 'a', text: 'to løg' })
    const said = v.voice.finish()
    await settle()
    v.fire(LIVE_FINISH_TIMEOUT_MS)
    expect(await said).toBe('to løg')
  })

  it('stops by itself at the cap and keeps the text', async () => {
    const v = await recording()
    v.socket().open()
    v.socket().server({ type: 'delta', item: 'a', text: 'to løg' })
    v.fire(VOICE_MAX_MS)
    expect(v.voice.state.kind).toBe('finishing')
    v.socket().server({ type: 'done', budget: null })
    await settle()
    expect(v.voice.state.kind).toBe('idle')
    expect(v.live.at(-1)).toBe('to løg')
  })

  it('stops when the server says the cap is reached', async () => {
    const v = await recording()
    v.socket().open()
    v.socket().server({ type: 'cap' })
    expect(v.voice.state.kind).toBe('finishing')
  })

  it('cancel drops the dictation, tells the server and gives the field back', async () => {
    const v = await recording()
    v.socket().open()
    v.socket().server({ type: 'delta', item: 'a', text: 'to løg' })
    v.voice.cancel()
    expect(v.voice.state.kind).toBe('idle')
    expect(v.socket().json.at(-1)).toEqual({ type: 'cancel' })
    expect(v.socket().closed).toBe(true)
    expect(v.live.at(-1)).toBe('')
    expect(v.stopped).toEqual(['track'])
  })

  it('falls back to the upload when the stream cannot be opened', async () => {
    const v = await recording({ connect: new Error('offline') })
    v.tick(4200)
    const said = await v.voice.finish()
    expect(said).toBe('vi mangler rødkål')
    expect(v.uploads).toEqual([{ size: 3, seconds: 4.2 }])
    expect(v.states).toEqual(['opening', 'recording', 'finishing', 'transcribing', 'idle'])
    expect(v.live).toEqual(['vi mangler rødkål'])
  })

  it('falls back to the upload when the server reports an error, replacing streamed words with the file transcript', async () => {
    const v = await recording()
    v.socket().open()
    v.socket().server({ type: 'delta', item: 'a', text: 'vi mang' })
    v.socket().server({ type: 'error' })
    expect(v.socket().json.at(-1)).toEqual({ type: 'cancel' })
    v.frame(1)
    expect(v.socket().audio).toHaveLength(0)
    v.tick(3000)
    const said = v.voice.finish()
    v.socket().server({ type: 'done', budget: null })
    expect(await said).toBe('vi mangler rødkål')
    expect(v.uploads).toHaveLength(1)
    expect(v.live.at(-1)).toBe('vi mangler rødkål')
  })

  it('waits for the relay to free the Sous slot before uploading', async () => {
    const v = await recording()
    v.socket().open()
    v.socket().server({ type: 'error' })
    v.tick(3000)
    const said = v.voice.finish()
    await settle()
    expect(v.uploads).toHaveLength(0)
    v.socket().onclose?.()
    await said
    expect(v.uploads).toHaveLength(1)
  })

  it('falls back when the audio worklet does not load', async () => {
    const v = await recording({ capture: new Error('no worklet') })
    expect(v.socket()?.closed ?? true).toBe(true)
    v.tick(2000)
    expect(await v.voice.finish()).toBe('vi mangler rødkål')
  })

  it('stops with the message when the day budget is spent, without uploading', async () => {
    const v = await recording()
    v.socket().open()
    v.socket().server({ type: 'refused', status: 429, error: 'Sous har fri resten af dagen.', budget: { spent: 150000, budget: 150000 } })
    expect(v.voice.state.kind).toBe('idle')
    expect(v.errors).toEqual(['Sous har fri resten af dagen.'])
    expect(v.budgets).toEqual([{ spent: 150000, budget: 150000 }])
    expect(v.uploads).toEqual([])
  })

  it('reports a denied microphone in Danish and closes the socket', async () => {
    const v = setup({ mic: Object.assign(new Error('x'), { name: 'NotAllowedError' }) })
    await v.voice.start()
    await settle()
    expect(v.errors).toEqual(['Giv adgang til mikrofonen.'])
    expect(v.voice.state.kind).toBe('idle')
    expect(v.sockets.every((s) => s.closed)).toBe(true)
  })

  it('reports a failed upload and goes back to idle', async () => {
    const v = await recording({ connect: new Error('offline'), transcript: new Error('Talen blev ikke til tekst. Prøv igen.') })
    v.tick(2000)
    expect(await v.voice.finish()).toBeNull()
    expect(v.errors).toEqual(['Talen blev ikke til tekst. Prøv igen.'])
    expect(v.voice.state.kind).toBe('idle')
  })
})
