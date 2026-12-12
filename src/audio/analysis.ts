import type { Timeline } from './dsp.ts'

export type Kind = 'voice' | 'music'
export type Track = { buffer: AudioBuffer; timeline: Timeline }

export function createWorker() {
  return new Worker(new URL('./analysis.worker.ts', import.meta.url), { type: 'module' })
}

export async function analyze(file: File, kind: Kind, signal: AbortSignal): Promise<Track> {
  // May run before a gesture (e.g. a built-in sample). No live context or
  // audio output is necessary for decoding.
  const bytes = await file.arrayBuffer()
  signal.throwIfAborted()
  const decoder = new OfflineAudioContext(1, 1, 48000)
  const buffer = await decoder.decodeAudioData(bytes)
  signal.throwIfAborted()
  const worker = createWorker()
  try {
    const timeline = await new Promise<Timeline>((resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true })
      worker.onmessage = (event) => resolve(event.data)
      worker.onerror = reject
      // Keep the original decoded channels intact for playback. The worker
      // mixes its own copy down to mono, including multichannel audio.
      const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i))
      worker.postMessage({ kind, channels, rate: buffer.sampleRate })
    })
    return { buffer, timeline }
  } finally {
    worker.terminate()
  }
}
