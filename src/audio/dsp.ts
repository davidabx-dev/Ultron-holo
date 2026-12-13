import { Levels, Spectrum } from './spectrum.ts'
import type { Vocals } from './vocals.ts'

export type Hit = { time: number; strength: number }

// Tempos em segundos da mídia. A amostra k de cada curva fica em k * hop.
export type Timeline = {
  hop: number
  voice: Float32Array
  gate: Float32Array
  bass: Float32Array
  mid: Float32Array
  air: Float32Array
  hits: Hit[]
  accents: Hit[]
  beats: Hit[]
}

const unit = (x: number) => Math.max(0, Math.min(1, x))

export class VoiceDetector {
  private noise = new Levels(500)
  private loud = new Levels(400)
  private floor: number
  private ceiling = -14
  private hold = 0
  private live: boolean

  constructor(live = true) {
    this.live = live
    this.floor = live ? -52 : -68
  }

  reset() {
    this.floor = this.live ? -52 : -68
    this.ceiling = -14
    this.hold = 0
    this.noise = new Levels(500)
    this.loud = new Levels(400)
  }

  // Janela de 20 ms, avanço de 10 ms. Operação local, sem passar o microfone
  // pelos alto-falantes. O piso só aprende com trechos fora da fala.
  process(samples: Float32Array) {
    const n = Math.max(1, samples.length)
    let sum = 0,
      energy = 0
    for (let i = 0; i < samples.length; i++) {
      sum += samples[i]
      energy += samples[i] ** 2
    }
    const variance = Math.max(0, energy / n - (sum / n) ** 2)
    const db = 20 * Math.log10(Math.max(1e-6, Math.sqrt(variance)))
    if (db > this.floor + (this.hold ? 5 : 10)) this.hold = 8
    else if (this.hold) this.hold--

    if (!this.hold) {
      this.noise.add(db)
      this.floor += 0.12 * (Math.max(this.live ? -62 : -72, this.noise.percentile(0.2)) - this.floor)
      return { voice: 0, gate: 0 }
    }
    if (db > this.floor + 10) {
      this.loud.add(db)
      this.ceiling += 0.012 * (Math.max(-26, this.loud.percentile(0.95)) - this.ceiling)
    }
    const bottom = this.floor + 5
    return { voice: unit((db - bottom) / Math.max(18, this.ceiling - bottom)) ** 1.4, gate: 1 }
  }
}

// Máximo local acima da mediana mais 2,5 desvios absolutos medianos.
// O início tem histórico parcial e também precisa superar o piso absoluto.
function isPeak(flux: Float32Array, i: number, min: number, work: Float32Array) {
  const x = flux[i]
  if (x < min || x <= (flux[i - 1] ?? 0) || x < (flux[i + 1] ?? 0)) return false
  const n = Math.min(work.length, i)
  if (n < 4) return true
  const window = work.subarray(0, n)
  window.set(flux.subarray(i - n, i))
  const median = window.sort()[n >> 1]
  for (let j = 0; j < n; j++) window[j] = Math.abs(window[j] - median)
  return x > median + 2.5 * window.sort()[n >> 1]
}

// O pico de fluxo pode preceder o ataque por causa da janela Hann centrada.
// Em entradas isoladas, localiza a transição pelo PCM com precisão de amostra.
// Com sobreposição, usa o primeiro aumento local no valor de pico da forma de onda.
function onset(pcm: Float32Array, center: number, hop: number, rate: number) {
  const start = Math.max(0, center - hop)
  const end = Math.min(pcm.length, center + 2 * hop)
  let floor = 0,
    max = 0,
    slope = 0
  for (let i = Math.max(0, start - 2 * hop); i < start; i++) {
    floor = Math.max(floor, Math.abs(pcm[i]))
    slope = Math.max(slope, Math.abs(pcm[i] - (pcm[i - 1] ?? 0)))
  }
  for (let i = start; i < end; i++) max = Math.max(max, Math.abs(pcm[i]))
  const threshold = Math.max(floor * 1.5, max * (floor > max * 0.02 ? 0.32 : 0.002))
  const slopeThreshold = Math.max(slope * 1.32, max * 0.045)
  for (let i = start; i < end; i++) {
    if (Math.abs(pcm[i]) > threshold || Math.abs(pcm[i] - (pcm[i - 1] ?? 0)) > slopeThreshold) {
      return Math.max(0, i - 1) / rate
    }
  }
  return Math.min(end - 1, center + 0.6 * hop) / rate
}

function after(values: Float32Array, i: number) {
  return Math.max(values[i], values[i + 1] ?? 0, values[i + 2] ?? 0)
}

function before(values: Float32Array, i: number) {
  return ((values[i - 4] ?? 0) + (values[i - 3] ?? 0) + (values[i - 2] ?? 0)) / 3
}

// Autocorrelação esparsa dos ataques recentes. Compara períodos de 0,30 a
// 1,00 s, inclusive alternativas de meio e dobro do andamento. A fase acompanha
// cada ataque observado. Só preenche lacunas entre pulsos confirmados.
function fillBeatGaps(track: Timeline) {
  const pulses = track.hits.length >= 4 ? track.hits : track.accents
  const score = new Float32Array(101)
  let period = 0,
    first = 0
  for (let i = 1; i < pulses.length; i++) {
    const now = pulses[i].time
    while (pulses[first].time < now - 6) first++
    if (i - first < 3) continue
    score.fill(0)
    for (let j = first + 1; j <= i; j++) {
      const weight = Math.exp((pulses[j].time - now) / 4)
      for (let k = j - 1; k >= first; k--) {
        const lag = Math.round((pulses[j].time - pulses[k].time) * 100)
        if (lag > 103) break
        for (let l = Math.max(30, lag - 3); l <= Math.min(100, lag + 3); l++) {
          score[l] += weight * (1 - Math.abs(l - lag) / 4)
        }
      }
    }
    let best = 0,
      winner = 0
    for (let l = 30; l <= 100; l++) {
      const confidence = score[l] * (Math.abs(period - l) <= 3 ? 1.25 : 1)
      if (confidence > best) {
        best = confidence
        winner = l
      }
    }
    period = best >= 2.15 ? winner : 0
    const gap = now - pulses[i - 1].time
    if (period && Math.abs(gap - 0.02 * period) <= 0.06) {
      const time = now - gap / 2
      const frame = Math.round(time / track.hop)
      const sound = Math.max(track.bass[frame], track.mid[frame], track.air[frame])
      // A grade só acrescenta luz sutil. Um ataque grave real sempre prevalece.
      if (sound > 0.08 && !track.hits.some((hit) => Math.abs(hit.time - time) < 0.06)) {
        track.beats.push({ time, strength: 0.25 * sound })
      }
    }
  }
}

function analyzeMusic(pcm: Float32Array, rate: number, hop: number, track: Timeline) {
  const frames = track.bass.length
  const spectrum = new Spectrum(rate)
  const flux = new Float32Array(frames),
    lowFlux = new Float32Array(frames)
  const sub = new Float32Array(frames),
    low = new Float32Array(frames),
    high = new Float32Array(frames)
  for (let i = 0; i < frames; i++) {
    spectrum.read(pcm, i * hop)
    const b = spectrum.bands
    track.bass[i] = 0.58 * b[0] + 0.42 * b[1]
    track.mid[i] = 0.55 * b[2] + 0.45 * b[3]
    track.air[i] = 0.25 * b[4] + 0.75 * b[5]
    sub[i] = spectrum.subPower
    low[i] = spectrum.lowPower
    high[i] = spectrum.highPower
    flux[i] = spectrum.flux
    lowFlux[i] = spectrum.lowFlux
  }
  const work = new Float32Array(Math.round(1.5 / track.hop))
  let lastAccent = -1,
    recent = 0
  for (let i = 0; i < frames; i++) {
    const l = after(low, i),
      h = after(high, i)
    recent = Math.max(recent * 0.99, l)
    // O crescimento em potência evita que o fim de uma nota ou as oscilações
    // entre janelas de um grave contínuo gerem impactos repetidos.
    // Sem subgrave, exige um ataque mais brusco para não marcar vogais.
    const percussive =
      lowFlux[i] > 0.5 - 0.16 * Math.sqrt(l) || (after(sub, i) > 0.14 * l && l > before(low, i) * 8)
    if (
      percussive &&
      l > Math.max(0.00015, h * 0.3, recent * 0.24, before(low, i) * 3.5) &&
      isPeak(lowFlux, i, 0.085, work)
    ) {
      const time = onset(pcm, i * hop, hop, rate)
      const strength = unit(0.16 + lowFlux[i] * 0.35 + Math.sqrt(l) * 0.35)
      const last = track.hits.at(-1)
      // Preserva o ataque dominante em uma salva de picos próximos.
      if (last && time - last.time < 0.105) {
        if (strength > last.strength * 1.25) track.hits[track.hits.length - 1] = { time, strength }
      } else track.hits.push({ time, strength })
    }
    if (h > Math.max(0.00008, l * 0.25, before(high, i) * 1.4) && isPeak(flux, i, 0.003, work)) {
      const time = onset(pcm, i * hop, hop, rate)
      if (time - (track.hits.at(-1)?.time ?? -1) > 0.06 && time - lastAccent > 0.055) {
        track.accents.push({ time, strength: unit(0.15 + 8 * flux[i] + Math.sqrt(h)) })
        lastAccent = time
      }
    }
  }
  fillBeatGaps(track)
}

// Voz da música (MC, cantor) na mesma grade de 10 ms da faixa: volume da voz × chance de ser voz,
// menos um piso de 0,2. O detector também marca instrumentos com vibrato no centro (na trilha Pulso,
// sem voz, marcava 55% dos quadros); com o piso, 21%, fraco na média e acima de 0,5 em 2,5% dos
// quadros, e os trechos cantados da faixa de teste seguem acesos em ~73% dos quadros.
const FLOOR = 0.2
function singing(track: Timeline, vocals: Vocals) {
  const last = vocals.chance.length - 1
  for (let i = 0; i < track.voice.length; i++) {
    const g = (i * track.hop - vocals.delay) * vocals.fps
    if (g < 0 || g > last) continue
    const a = Math.floor(g),
      b = Math.min(last, a + 1),
      w = g - a
    const chance = vocals.chance[a] + (vocals.chance[b] - vocals.chance[a]) * w
    const level = vocals.level[a] + (vocals.level[b] - vocals.level[a]) * w
    const voice = Math.max(0, chance * Math.min(1, level) - FLOOR) / (1 - FLOOR)
    track.voice[i] = voice
    track.gate[i] = voice > 0 ? 1 : 0
  }
}

export function analyzeFile(
  pcm: Float32Array,
  rate: number,
  kind: 'music' | 'voice',
  vocals?: Vocals | null,
): Timeline {
  if (!Number.isFinite(rate) || rate < 1000) throw new RangeError('Taxa de amostragem inválida')
  const hop = Math.round(rate * 0.01)
  const frames = Math.ceil(pcm.length / hop)
  const track: Timeline = {
    hop: hop / rate,
    voice: new Float32Array(frames),
    gate: new Float32Array(frames),
    bass: new Float32Array(frames),
    mid: new Float32Array(frames),
    air: new Float32Array(frames),
    hits: [],
    accents: [],
    beats: [],
  }
  if (kind === 'music') {
    analyzeMusic(pcm, rate, hop, track)
    if (vocals) singing(track, vocals)
  } else {
    const detector = new VoiceDetector(false)
    for (let i = 0; i < frames; i++) {
      const { voice, gate } = detector.process(pcm.subarray(Math.max(0, (i - 1) * hop), (i + 1) * hop))
      track.voice[i] = voice
      track.gate[i] = gate
    }
  }
  return track
}
