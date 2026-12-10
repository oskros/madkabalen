import { describe, expect, it } from 'vitest'
import {
  appendTranscript, elapsedText, pickMimeType, SilenceDetector, VAD_CALIBRATION_MS, VAD_NO_SPEECH_MS, VAD_SILENCE_MS, VOICE_MAX_MS, VoiceInput,
  type MicStream, type Recorder, type VoiceDeps,
} from './voice'

function setup(opts: { mic?: Error; transcript?: string | Error; noAudioContext?: boolean; slowMic?: boolean } = {}) {
  let clock = 1000
  const timers = new Map<number, () => void>()
  let nextTimer = 0
  const stopped: string[] = []
  const sent: { size: number; type: string; seconds: number }[] = []
  let finishTranscribe: (() => void) | null = null
  let recorder: (Recorder & { fire(): void }) | null = null
  const stream: MicStream = { getTracks: () => [{ stop: () => stopped.push('track') }] }
  const meter = { made: 0, closed: 0, onLevel: null as ((level: number) => void) | null }
  let grant: (() => void) | null = null
  const deps: VoiceDeps = {
    meter: () => {
      if (opts.noAudioContext) return null
      meter.made++
      return {
        listen: (_s, onLevel) => void (meter.onLevel = onLevel),
        close: () => void meter.closed++,
      }
    },
    getUserMedia: async () => {
      if (opts.slowMic) await new Promise<void>((resolve) => void (grant = resolve))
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
  let nothing = 0
  const input = new VoiceInput(deps, (t) => texts.push(t), (m) => errors.push(m), () => void nothing++)
  const states: string[] = []
  input.subscribe(() => states.push(input.state.kind))
  const settle = () => new Promise((r) => setTimeout(r, 0))
  return {
    input, texts, errors, states, nothing: () => nothing, sent, stopped, timers, settle, meter,
    tick: (ms: number) => void (clock += ms),
    hear: (level: number, ms: number) => {
      for (let t = 0; t < ms; t += 50) {
        clock += 50
        meter.onLevel?.(level)
      }
    },
    answer: async () => {
      finishTranscribe?.()
      await settle()
    },
    recorder: () => recorder,
    grant: async () => {
      grant?.()
      await settle()
    },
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
    expect(v.states).toEqual(['opening', 'recording', 'transcribing', 'idle'])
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

  it('shows the microphone opening until it is ready', async () => {
    const v = setup({ slowMic: true })
    const started = v.input.start()
    expect(v.input.state.kind).toBe('opening')
    await v.input.start()
    expect(v.input.state.kind).toBe('opening')
    await v.grant()
    await started
    expect(v.input.state.kind).toBe('recording')
    expect(v.states).toEqual(['opening', 'recording'])
  })

  it('cancels while opening and stops the microphone once it arrives', async () => {
    const v = setup({ slowMic: true })
    const started = v.input.start()
    v.input.cancel()
    expect(v.input.state.kind).toBe('idle')
    await v.grant()
    await started
    expect(v.input.state.kind).toBe('idle')
    expect(v.stopped).toEqual(['track'])
    expect(v.recorder()).toBeNull()
    expect(v.meter.closed).toBe(v.meter.made)
    expect(v.errors).toEqual([])
    expect(v.states).toEqual(['opening', 'idle'])
  })

  it('goes back to idle with a hint when the microphone is denied while opening', async () => {
    const v = setup({ slowMic: true, mic: Object.assign(new Error('denied'), { name: 'NotAllowedError' }) })
    const started = v.input.start()
    expect(v.input.state.kind).toBe('opening')
    await v.grant()
    await started
    expect(v.input.state.kind).toBe('idle')
    expect(v.errors).toEqual(['Giv adgang til mikrofonen.'])
    expect(v.states).toEqual(['opening', 'idle'])
  })

  it('stays quiet about a denial that arrives after cancel', async () => {
    const v = setup({ slowMic: true, mic: Object.assign(new Error('denied'), { name: 'NotAllowedError' }) })
    const started = v.input.start()
    v.input.cancel()
    await v.grant()
    await started
    expect(v.errors).toEqual([])
    expect(v.input.state.kind).toBe('idle')
  })
})

describe('voice input stopping on silence', () => {
  it('stops by itself once the speaker goes quiet and transcribes', async () => {
    const v = setup()
    await v.input.start()
    v.hear(0.001, 400)
    v.hear(0.2, 2000)
    v.hear(0.001, VAD_SILENCE_MS - 100)
    expect(v.input.state.kind).toBe('recording')
    v.hear(0.001, 150)
    await v.settle()
    expect([v.states, v.errors]).toEqual([['opening', 'recording', 'transcribing'], []])
    expect(v.meter.closed).toBe(1)
    expect(v.timers.size).toBe(0)
    await v.answer()
    expect(v.texts).toEqual(['to løg'])
  })

  it('cancels quietly when nothing is said, sending nothing', async () => {
    const v = setup()
    await v.input.start()
    v.hear(0.001, VAD_NO_SPEECH_MS + 50)
    await v.settle()
    expect(v.input.state.kind).toBe('idle')
    expect(v.sent).toEqual([])
    expect(v.errors).toEqual([])
    expect(v.nothing()).toBe(1)
    expect(v.stopped).toEqual(['track'])
    expect(v.meter.closed).toBe(1)
    expect(v.timers.size).toBe(0)
  })

  it('still stops at the cap while someone keeps talking', async () => {
    const v = setup()
    await v.input.start()
    v.hear(0.001, 300)
    v.hear(0.2, VOICE_MAX_MS - 400)
    expect(v.input.state.kind).toBe('recording')
    for (const fn of v.timers.values()) fn()
    await v.settle()
    expect(v.input.state.kind).toBe('transcribing')
    expect(v.meter.closed).toBe(1)
  })

  it('closes the meter on tap, cancel, mic error and dispose', async () => {
    const tap = setup()
    await tap.input.start()
    tap.input.stop()
    expect(tap.meter.closed).toBe(1)

    const cancel = setup()
    await cancel.input.start()
    cancel.input.cancel()
    expect(cancel.meter.closed).toBe(1)

    const denied = setup({ mic: Object.assign(new Error('denied'), { name: 'NotAllowedError' }) })
    await denied.input.start()
    expect(denied.meter).toMatchObject({ made: 1, closed: 1 })

    const gone = setup()
    await gone.input.start()
    gone.input.dispose()
    expect(gone.meter.closed).toBe(1)
    gone.hear(0.001, VAD_NO_SPEECH_MS + 50)
    expect(gone.errors).toEqual([])
  })

  it('falls back to tap to stop without an audio context', async () => {
    const v = setup({ noAudioContext: true })
    await v.input.start()
    v.tick(10_000)
    expect(v.input.state.kind).toBe('recording')
    v.input.stop()
    await v.settle()
    expect(v.input.state.kind).toBe('transcribing')
  })
})

describe('silence detector', () => {
  const run = (d: SilenceDetector, from: number, ms: number, level: number) => {
    let verdict = null
    for (let t = from; t < from + ms && !verdict; t += 50) verdict = d.push(level, t) ?? null
    return verdict
  }

  it('stops after silence that follows speech', () => {
    const d = new SilenceDetector(0)
    expect(run(d, 0, 500, 0.002)).toBeNull()
    expect(run(d, 500, 1500, 0.1)).toBeNull()
    expect(d.heard).toBe(true)
    expect(d.push(0.002, 1950 + VAD_SILENCE_MS - 50)).toBeNull()
    expect(d.push(0.002, 1950 + VAD_SILENCE_MS)).toBe('stop')
  })

  it('keeps going through a pause shorter than the silence threshold', () => {
    const d = new SilenceDetector(0)
    run(d, 0, 500, 0.002)
    run(d, 500, 1000, 0.1)
    expect(run(d, 1500, VAD_SILENCE_MS - 300, 0.002)).toBeNull()
    expect(run(d, 1500 + VAD_SILENCE_MS - 300, 1000, 0.1)).toBeNull()
  })

  it('reports nothing heard after the grace period without speech', () => {
    const d = new SilenceDetector(0)
    expect(run(d, 0, VAD_NO_SPEECH_MS, 0.003)).toBeNull()
    expect(d.push(0.003, VAD_NO_SPEECH_MS)).toBe('nothing')
  })

  it('ignores a short knock before anyone speaks', () => {
    const d = new SilenceDetector(0)
    run(d, 0, 1000, 0.002)
    d.push(0.3, 1000)
    expect(d.heard).toBe(false)
  })

  it('hears speech over a noisy kitchen and not the noise itself', () => {
    const d = new SilenceDetector(0)
    const noise = (t: number) => 0.05 + 0.015 * Math.sin(t / 37)
    for (let t = 0; t < 3000; t += 50) expect(d.push(noise(t), t)).toBeNull()
    expect(d.heard).toBe(false)
    for (let t = 3000; t < 4000; t += 50) d.push(0.3, t)
    expect(d.heard).toBe(true)
    let verdict = null
    let t = 4000
    for (; !verdict; t += 50) verdict = d.push(noise(t), t)
    expect(verdict).toBe('stop')
    expect(t - 4000).toBeLessThanOrEqual(VAD_SILENCE_MS + 100)
  })

  it('does not give up on a meter that only ever reads zero', () => {
    const d = new SilenceDetector(0)
    expect(run(d, 0, VAD_NO_SPEECH_MS + 1000, 0)).toBeNull()
  })

  it('learns the floor during calibration, not from speech after it', () => {
    const d = new SilenceDetector(0)
    run(d, 0, VAD_CALIBRATION_MS, 0.02)
    expect(d.threshold).toBeCloseTo(0.06)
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
