import { analyzeFile, VoiceDetector } from './dsp.ts'

type Analysis =
  | { kind: 'music' | 'voice'; channels: Float32Array[]; rate: number }
  | { kind: 'mic'; port: MessagePort }

self.onmessage = ({ data }: MessageEvent<Analysis>) => {
  if (data.kind === 'mic') {
    // A dedicated port keeps capture independent of rendering. Recycle each
    // buffer as soon as it has been analyzed and bound pending UI messages.
    const detector = new VoiceDetector()
    let last = -1
    let pending = 0
    self.onmessage = () => {
      pending--
    }
    data.port.onmessage = ({ data: frame }) => {
      if (frame.time - last > 0.015) detector.reset()
      last = frame.time
      const { voice, gate } = detector.process(frame.samples)
      data.port.postMessage(frame.samples, [frame.samples.buffer])
      if (pending < 4) {
        self.postMessage({ time: last, voice, gate })
        pending++
      }
    }
    return
  }

  const { channels, rate, kind } = data
  const mono = channels[0]
  if (channels.length > 1) {
    for (let ch = 1; ch < channels.length; ch++) {
      const channel = channels[ch]
      for (let i = 0; i < mono.length; i++) mono[i] += channel[i]
    }
    for (let i = 0; i < mono.length; i++) mono[i] /= channels.length
  }
  const result = analyzeFile(mono, rate, kind)
  const arrays = [result.voice, result.gate, result.bass, result.mid, result.air]
  self.postMessage(result, { transfer: [...new Set(arrays.map((a) => a.buffer))] })
}
