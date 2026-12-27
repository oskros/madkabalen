import { LEVEL_SECONDS, Pcm16Resampler, rms } from './pcm'

declare const sampleRate: number
declare function registerProcessor(name: string, processor: unknown): void
declare class AudioWorkletProcessor {
  readonly port: MessagePort
}

class PcmCapture extends AudioWorkletProcessor {
  private resampler = new Pcm16Resampler(sampleRate)
  private levelBlock = new Float32Array(Math.round(sampleRate * LEVEL_SECONDS))
  private levelFilled = 0

  process(inputs: Float32Array[][]) {
    const channel = inputs[0]?.[0]
    if (!channel) return true
    for (const frame of this.resampler.push(channel)) this.port.postMessage({ pcm: frame.buffer }, [frame.buffer])
    for (let i = 0; i < channel.length; i++) {
      this.levelBlock[this.levelFilled++] = channel[i]
      if (this.levelFilled === this.levelBlock.length) {
        this.port.postMessage({ level: rms(this.levelBlock) })
        this.levelFilled = 0
      }
    }
    return true
  }
}

registerProcessor('pcm-capture', PcmCapture)
