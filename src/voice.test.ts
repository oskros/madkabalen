import { describe, expect, it } from 'vitest'
import { appendTranscript, elapsedText, pickMimeType, VOICE_MAX_MS, VoiceInput, type MicStream, type Recorder, type VoiceDeps } from './voice'

function setup(opts: { mic?: Error; transcript?: string | Error } = {}) {
  let clock = 1000
  const timers = new Map<number, () => void>()
  let nextTimer = 0
  const stopped: string[] = []
  const sent: { size: number; type: string; seconds: number }[] = []
  let finishTranscribe: (() => void) | null = null
  let recorder: (Recorder & { fire(): void }) | null = null
  const stream: MicStream = { getTracks: () => [{ stop: () => stopped.push('track') }] }
  const deps: VoiceDeps = {
    getUserMedia: async () => {
      if (opts.mic) throw opts.mic
      return stream
    },
    record: () => {
      const r = {
        mimeType: 'audio/webm;codecs=opus',
        ondataavailable: null as Recorder['ondataavailable'],
        onstop: null as Recorder['onstop'],
        start() {},
        stop() {
          queueMicrotask(() => r.fire())
        },
        fire() {
          r.ondataavailable?.({ data: new Blob(['lyd'], { type: 'audio/webm;codecs=opus' }) })
          r.onstop?.()
        },
      }
      recorder = r
      return r
    },
    transcribe: (audio, seconds) => new Promise((resolve, reject) => {
      sent.push({ size: audio.size, type: audio.type, seconds })
      finishTranscribe = () => (opts.transcript instanceof Error ? reject(opts.transcript) : resolve(opts.transcript ?? 'to løg'))
    }),
    now: () => clock,
    setTimer: (fn, ms) => {
      timers.set(++nextTimer, fn)
      expect(ms).toBe(VOICE_MAX_MS)
      return nextTimer
    },
    clearTimer: (id) => void timers.delete(id as number),
  }
  const texts: string[] = []
  const errors: string[] = []
  const input = new VoiceInput(deps, (t) => texts.push(t), (m) => errors.push(m))
  const states: string[] = []
  input.subscribe(() => states.push(input.state.kind))
  const settle = () => new Promise((r) => setTimeout(r, 0))
  return {
    input, texts, errors, states, sent, stopped, timers, settle,
    tick: (ms: number) => void (clock += ms),
    answer: async () => {
      finishTranscribe?.()
      await settle()
    },
    recorder: () => recorder,
  }
}

describe('voice input', () => {
  it('records, transcribes and hands the text over without sending it', async () => {
    const v = setup()
    await v.input.start()
    expect(v.input.state).toEqual({ kind: 'recording', startedAt: 1000 })
    v.tick(4200)
    v.input.stop()
    await v.settle()
    expect(v.input.state.kind).toBe('transcribing')
    expect(v.sent).toEqual([{ size: 3, type: 'audio/webm;codecs=opus', seconds: 4.2 }])
    expect(v.stopped).toEqual(['track'])
    await v.answer()
    expect(v.texts).toEqual(['to løg'])
    expect(v.states).toEqual(['recording', 'transcribing', 'idle'])
    expect(v.errors).toEqual([])
  })

  it('stops by itself at the cap', async () => {
    const v = setup()
    await v.input.start()
    v.tick(VOICE_MAX_MS)
    expect(v.timers.size).toBe(1)
    for (const fn of v.timers.values()) fn()
    await v.settle()
    expect(v.input.state.kind).toBe('transcribing')
    expect(v.sent[0].seconds).toBe(30)
  })

  it('cancels a recording without sending anything', async () => {
    const v = setup()
    await v.input.start()
    v.tick(3000)
    v.input.cancel()
    await v.settle()
    expect(v.input.state.kind).toBe('idle')
    expect(v.sent).toEqual([])
    expect(v.stopped).toEqual(['track'])
    expect(v.timers.size).toBe(0)
  })

  it('drops a transcript that arrives after cancel', async () => {
    const v = setup()
    await v.input.start()
    v.tick(3000)
    v.input.stop()
    await v.settle()
    v.input.cancel()
    await v.answer()
    expect(v.texts).toEqual([])
    expect(v.input.state.kind).toBe('idle')
  })

  it('ignores a tap too short to say anything', async () => {
    const v = setup()
    await v.input.start()
    v.tick(200)
    v.input.stop()
    await v.settle()
    expect(v.sent).toEqual([])
    expect(v.input.state.kind).toBe('idle')
  })

  it('reports a denied microphone in Danish', async () => {
    const v = setup({ mic: Object.assign(new Error('denied'), { name: 'NotAllowedError' }) })
    await v.input.start()
    expect(v.errors).toEqual(['Giv adgang til mikrofonen.'])
    expect(v.input.state.kind).toBe('idle')
  })

  it('reports a failed transcription and goes back to idle', async () => {
    const v = setup({ transcript: new Error('Optagelsen er for lang.') })
    await v.input.start()
    v.tick(2000)
    v.input.stop()
    await v.settle()
    await v.answer()
    expect(v.errors).toEqual(['Optagelsen er for lang.'])
    expect(v.texts).toEqual([])
    expect(v.input.state.kind).toBe('idle')
  })

  it('ignores a second tap while the microphone opens', async () => {
    const v = setup()
    const first = v.input.start()
    await v.input.start()
    await first
    expect(v.states).toEqual(['recording'])
  })
})

describe('voice helpers', () => {
  it('appends the transcript to what is already written', () => {
    expect(appendTranscript('', ' to løg ')).toBe('to løg')
    expect(appendTranscript('Sæt mælk på  ', 'og to løg')).toBe('Sæt mælk på og to løg')
    expect(appendTranscript('Hej', '')).toBe('Hej')
  })

  it('picks the first recording format the browser supports', () => {
    expect(pickMimeType((t) => t.startsWith('audio/webm'))).toBe('audio/webm;codecs=opus')
    expect(pickMimeType((t) => t === 'audio/mp4')).toBe('audio/mp4')
    expect(pickMimeType(() => false)).toBeUndefined()
  })

  it('shows elapsed time as minutes and seconds, never past the cap', () => {
    expect(elapsedText(7400)).toBe('0:07')
    expect(elapsedText(45_000)).toBe('0:30')
  })
})
