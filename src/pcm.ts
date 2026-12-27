export const PCM_RATE = 24_000
export const PCM_FRAME_SAMPLES = 2_400
export const LEVEL_SECONDS = 0.05

const toInt16 = (x: number) => {
  const s = x > 1 ? 1 : x < -1 ? -1 : x
  return s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff)
}

/** Turns microphone blocks at any rate into 100 ms frames of 24 kHz mono PCM16, as OpenAI's live transcription takes them. */
export class Pcm16Resampler {
  private readonly step: number
  private t = 0
  private last = 0
  private frame = new Int16Array(PCM_FRAME_SAMPLES)
  private filled = 0

  constructor(inputRate: number) {
    this.step = inputRate / PCM_RATE
  }

  push(input: Float32Array): Int16Array[] {
    const frames: Int16Array[] = []
    if (!input.length) return frames
    let t = this.t
    while (t < input.length - 1 || (Number.isInteger(t) && t < input.length)) {
      const i = Math.floor(t)
      const frac = t - i
      const a = i < 0 ? this.last : input[i]
      const b = frac === 0 ? a : input[i + 1]
      this.frame[this.filled++] = toInt16(a + (b - a) * frac)
      if (this.filled === PCM_FRAME_SAMPLES) {
        frames.push(this.frame)
        this.frame = new Int16Array(PCM_FRAME_SAMPLES)
        this.filled = 0
      }
      t += this.step
    }
    this.t = t - input.length
    this.last = input[input.length - 1]
    return frames
  }
}

export const rms = (samples: Float32Array) => {
  let sum = 0
  for (const x of samples) sum += x * x
  return samples.length ? Math.sqrt(sum / samples.length) : 0
}
