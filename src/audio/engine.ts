import { analyze, type Track, type Kind } from './analysis.ts'
import { FileMotion, type Motion } from './motion.ts'
import { listen } from './microphone.ts'

export type { Kind, Motion }
export type Source = Kind | 'mix' | 'mic'

const files: Record<Source, Kind[]> = {
  music: ['music'],
  voice: ['voice'],
  mix: ['music', 'voice'],
  mic: [],
}

// Output timestamps already refer to the sound card. Subtract a latency
// estimate only on browsers that lack a usable timestamp.
function audibleAt(context: AudioContext, time: number) {
  const stamp = context.getOutputTimestamp?.()
  const now = context.currentTime
  if (context.state === 'running' && stamp?.performanceTime && stamp.contextTime) {
    const elapsed = time - stamp.performanceTime / 1000
    if (Math.abs(elapsed) < 0.25) return Math.min(now, stamp.contextTime + elapsed)
  }
  return now - (context.baseLatency || 0) - (context.outputLatency || 0)
}

function micError(error: unknown) {
  if (error instanceof DOMException) {
    if (error.name === 'NotAllowedError') {
      return 'Acesso ao microfone negado. Libere a permissão no navegador ou abra um arquivo.'
    }
    if (error.name === 'NotFoundError') return 'Nenhum microfone encontrado. Conecte um ou abra um arquivo.'
  }
  if (!navigator.mediaDevices?.getUserMedia)
    return 'O microfone precisa de HTTPS ou localhost. Você também pode abrir um arquivo.'
  return 'Não foi possível iniciar o microfone. Confira o dispositivo ou abra um arquivo.'
}

export class AudioEngine {
  sensitivity = 1
  offset = 0

  private context?: AudioContext
  private mode: Source = 'music'
  private tracks: Partial<Record<Kind, Track>> = {}
  private pending: Partial<Record<Kind, AbortController>> = {}
  private nodes: AudioBufferSourceNode[] = []
  private session?: AbortController
  private mic?: Awaited<ReturnType<typeof listen>>
  private running = false
  private position = 0
  private startedAt = 0
  private motion = new FileMotion()
  private disposed = false
  private changed: () => void
  private error: (message: string) => void

  constructor(onChange: () => void, onError: (message: string) => void) {
    this.changed = onChange
    this.error = onError
  }

  get source() {
    return this.mode
  }
  get playing() {
    return this.running
  }
  get loading() {
    return (!!this.session && !this.running) || files[this.mode].some((kind) => !!this.pending[kind])
  }
  has(kind: Kind) {
    return !!this.tracks[kind]
  }

  get duration() {
    let end = 0
    for (const kind of files[this.mode]) end = Math.max(end, this.tracks[kind]?.buffer.duration ?? 0)
    return end
  }

  get currentTime() {
    if (!this.running || !this.context) return this.position
    if (this.mic) return this.context.currentTime - this.startedAt
    const elapsed = audibleAt(this.context, performance.now() / 1000) - this.startedAt
    return Math.min(this.duration, this.position + Math.max(0, elapsed))
  }

  setSource(mode: Source) {
    if (this.mode === mode) return
    this.detach()
    this.mode = mode
    this.position = 0
    this.motion = new FileMotion()
    this.changed()
  }

  async load(kind: Kind, file: File) {
    if (this.disposed) return false
    this.pending[kind]?.abort()
    const job = (this.pending[kind] = new AbortController())
    if (files[this.mode].includes(kind)) this.stop()
    try {
      const track = await analyze(file, kind, job.signal)
      if (job.signal.aborted) return false
      this.tracks[kind] = track
      if (files[this.mode].includes(kind)) this.motion = new FileMotion()
      return true
    } catch {
      if (!job.signal.aborted)
        this.error('Não foi possível ler este áudio. Tente outro arquivo, como MP3 ou WAV.')
      return false
    } finally {
      if (!job.signal.aborted) {
        delete this.pending[kind]
        this.changed()
      }
    }
  }

  async play() {
    if (this.disposed || this.running || this.loading) return
    if (files[this.mode].some((kind) => !this.has(kind))) {
      this.error(
        this.mode === 'mix' ? 'Escolha uma música e um arquivo de voz.' : 'Escolha um arquivo de áudio.',
      )
      return
    }
    const session = (this.session = new AbortController())
    this.changed()
    try {
      const context = (this.context ??= new AudioContext({ latencyHint: 'interactive' }))
      await context.resume()
      if (session.signal.aborted) return
      if (this.mode === 'mic') {
        const mic = await listen(context, session.signal, () => {
          if (session.signal.aborted) return
          this.stop()
          this.error('O microfone foi desconectado. Confira o dispositivo e tente novamente.')
        })
        if (session.signal.aborted) return
        this.mic = mic
        this.startedAt = context.currentTime
      } else {
        if (this.position >= this.duration) this.position = 0
        this.schedule(context)
      }
      this.running = true
      this.changed()
    } catch (error) {
      if (session.signal.aborted) return
      this.stop()
      this.error(this.mode === 'mic' ? micError(error) : 'Não foi possível iniciar a reprodução de áudio.')
    }
  }

  private schedule(context: AudioContext) {
    const kinds = files[this.mode]
    const output = context.createGain()
    output.gain.value = 1 / kinds.length
    output.connect(context.destination)
    const signal = this.session!.signal
    signal.addEventListener('abort', () => output.disconnect(), { once: true })
    // Both tracks start at exactly the same context time, with no media
    // element polling. The shorter one naturally becomes silent in the mix.
    this.startedAt = context.currentTime + 0.012
    for (const kind of kinds) {
      const { buffer } = this.tracks[kind]!
      if (buffer.duration <= this.position) continue
      const node = context.createBufferSource()
      node.buffer = buffer
      node.connect(output)
      this.nodes.push(node)
      if (buffer.duration === this.duration) {
        node.onended = () => {
          // 'ended' can precede presentation on the device. Retain delayed
          // visual frames until the output clock has crossed the last sample.
          const wait =
            Math.max(0, this.offset) + 1000 * ((context.baseLatency || 0) + (context.outputLatency || 0))
          const timer = window.setTimeout(() => {
            this.detach()
            this.position = this.duration
            this.changed()
          }, wait + 20)
          signal.addEventListener('abort', () => clearTimeout(timer), { once: true })
        }
      }
      node.start(this.startedAt, this.position)
    }
  }

  private detach() {
    this.session?.abort()
    this.session = undefined
    this.running = false
    this.mic = undefined
    for (const node of this.nodes) {
      node.onended = null
      node.stop()
      node.disconnect()
    }
    this.nodes.length = 0
  }

  pause() {
    this.position = this.mic ? 0 : this.currentTime
    this.detach()
    this.changed()
  }

  stop() {
    this.detach()
    this.position = 0
    this.changed()
  }

  seek(seconds: number) {
    if (this.mode === 'mic' || !Number.isFinite(seconds)) return
    // Preserve the intent to play across rapid scrubbing, even while the
    // previous seek is still waiting for AudioContext.resume().
    const resume = !!this.session
    this.detach()
    this.position = Math.max(0, Math.min(seconds, this.duration))
    this.motion = new FileMotion()
    if (resume && this.position < this.duration) void this.play()
    else this.changed()
  }

  sample(time: number, reduced: boolean): Motion {
    const ctx = this.context
    if (!ctx || !this.running || ctx.state !== 'running') {
      return this.motion.sample(time, reduced, this.sensitivity, 0, 0)
    }
    const delay = Math.max(-200, Math.min(this.offset, 200)) / 1000
    if (this.mic) {
      // A live input cannot predict future speech. Negative offsets select
      // the newest available sample without adding a look-ahead buffer.
      const frame = this.mic(ctx.currentTime - Math.max(0, delay))
      return this.motion.sample(time, reduced, this.sensitivity, 0, 0, undefined, undefined, frame)
    }
    const t = this.position + audibleAt(ctx, time) - this.startedAt - delay
    const music = this.mode === 'voice' ? undefined : this.tracks.music
    const speech = this.mode === 'music' ? undefined : this.tracks.voice
    return this.motion.sample(
      time,
      reduced,
      this.sensitivity,
      t,
      this.position,
      music && t < music.buffer.duration ? music.timeline : undefined,
      speech && t < speech.buffer.duration ? speech.timeline : undefined,
    )
  }

  dispose() {
    this.disposed = true
    this.detach()
    this.pending.music?.abort()
    this.pending.voice?.abort()
    this.tracks = {}
    void this.context?.close()
  }
}
