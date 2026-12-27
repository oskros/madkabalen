import * as api from './api'
import type { Capture, LiveDeps, LiveSocket } from './liveVoice'
import { browserVoiceDeps } from './voice'

function browserCapture(): Capture {
  const Context = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  const ctx = new Context()
  void ctx.resume().catch(() => {})
  let source: MediaStreamAudioSourceNode | null = null
  let node: AudioWorkletNode | null = null
  let closed = false
  return {
    async start(stream, onPcm, onLevel) {
      const { default: url } = await import('./pcmWorklet.ts?worker&url')
      await ctx.audioWorklet.addModule(url)
      if (closed) return
      source = ctx.createMediaStreamSource(stream as MediaStream)
      node = new AudioWorkletNode(ctx, 'pcm-capture', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1, channelCountMode: 'explicit' })
      node.port.onmessage = (e: MessageEvent<{ pcm?: ArrayBuffer; level?: number }>) => {
        if (e.data.pcm) onPcm(e.data.pcm)
        if (typeof e.data.level === 'number') onLevel(e.data.level)
      }
      source.connect(node)
      node.connect(ctx.destination)
    },
    close() {
      closed = true
      if (node) node.port.onmessage = null
      source?.disconnect()
      node?.disconnect()
      if (ctx.state !== 'closed') void ctx.close().catch(() => {})
    },
  }
}

export function browserLiveDeps(transcribe: LiveDeps['transcribe']): LiveDeps {
  const base = browserVoiceDeps(transcribe)
  return {
    getUserMedia: () => navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }),
    capture: browserCapture,
    record: base.record,
    connect: async () => (await api.openListen()) as unknown as LiveSocket,
    transcribe,
    now: base.now,
    setTimer: base.setTimer,
    clearTimer: base.clearTimer,
  }
}
