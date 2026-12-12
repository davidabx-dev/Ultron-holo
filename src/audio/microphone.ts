import { createWorker } from './analysis.ts'
import { VoiceDetector } from './dsp.ts'

type VoiceFrame = { time: number; voice: number; gate: number }
const modules = new WeakMap<AudioContext, Promise<void>>()

// Signal ownership covers a pending permission prompt, stream, nodes, worker
// and timer. There is deliberately no connection to context.destination.
export async function listen(context: AudioContext, signal: AbortSignal, lost: () => void) {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('O microfone precisa de HTTPS ou localhost. Você também pode abrir um arquivo.')
  }
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
  const stop = () => stream.getTracks().forEach((track) => track.stop())
  if (signal.aborted) stop()
  signal.throwIfAborted()
  signal.addEventListener('abort', stop, { once: true })
  const input = context.createMediaStreamSource(stream)
  signal.addEventListener('abort', () => input.disconnect(), { once: true })
  for (const track of stream.getTracks()) track.addEventListener('ended', lost, { signal })

  // Retain ~400 ms of timestamped envelopes for the positive A/V delay.
  const history: VoiceFrame[] = []
  const push = (frame: VoiceFrame) => {
    history.push(frame)
    if (history.length > 40) history.shift()
  }
  const sample = (time: number) => {
    for (let i = history.length - 1; i >= 0; i--) {
      if (history[i].time <= time) return time - history[i].time < 0.1 ? history[i] : undefined
    }
  }

  try {
    if (!modules.has(context)) {
      modules.set(
        context,
        context.audioWorklet.addModule(new URL('./capture.js?no-inline', import.meta.url)),
      )
    }
    await modules.get(context)
    signal.throwIfAborted()
    const tap = new AudioWorkletNode(context, 'voice-capture', {
      numberOfOutputs: 0,
      channelCount: 1,
      channelCountMode: 'explicit',
    })
    const worker = createWorker()
    const channel = new MessageChannel()
    worker.onmessage = (event) => {
      push(event.data)
      worker.postMessage('ack')
    }
    worker.onerror = tap.onprocessorerror = lost
    worker.postMessage({ kind: 'mic', port: channel.port1 }, [channel.port1])
    tap.port.postMessage(channel.port2, [channel.port2])
    signal.addEventListener(
      'abort',
      () => {
        tap.port.postMessage(null)
        tap.port.close()
        tap.disconnect()
        worker.terminate()
      },
      { once: true },
    )
    input.connect(tap)
  } catch {
    signal.throwIfAborted()
    // Playback never needs this path. Both files have precomputed spectra.
    const analyser = context.createAnalyser()
    const size = Math.round(0.02 * context.sampleRate)
    analyser.fftSize = 2 ** Math.ceil(Math.log2(size))
    analyser.smoothingTimeConstant = 0
    input.connect(analyser)
    const waveform = new Float32Array(analyser.fftSize)
    const windowSamples = waveform.subarray(waveform.length - size)
    const spectrum = new Float32Array(analyser.frequencyBinCount)
    const detector = new VoiceDetector()
    const timer = window.setInterval(() => {
      analyser.getFloatTimeDomainData(waveform)
      analyser.getFloatFrequencyData(spectrum)
      let power = 0
      for (let i = 1; i < spectrum.length; i++) {
        if (Number.isFinite(spectrum[i])) power += 10 ** (spectrum[i] / 10)
      }
      if (power === 0) windowSamples.fill(0)
      push({ time: context.currentTime - 0.01, ...detector.process(windowSamples) })
    }, 10)
    signal.addEventListener(
      'abort',
      () => {
        clearInterval(timer)
        analyser.disconnect()
      },
      { once: true },
    )
  }
  return sample
}
