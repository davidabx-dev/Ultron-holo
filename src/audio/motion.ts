import type { Hit, Timeline } from './dsp.ts'

export type Motion = {
  core: number
  swell: number
  pleat: number
  spark: number
  wave: number
  waveGain: number
  comb: number
  voice: number
  bass: number
  mid: number
  air: number
  // Bumbo: pulso curto que o holograma manda pelos fios, como o coração bombeando.
  pump: number
  // Palma e caixa: giro rápido no plano da tela (radianos), que volta sozinho.
  twist: number
}

export type Features = {
  voice: number
  gate: number
  bass: number
  mid: number
  air: number
  accent: number
}

const unit = (x: number) => (Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : 0)
function follow(x: number, target: number, dt: number, up: number, down: number) {
  return x + (target - x) * (1 - Math.exp(-dt / (target > x ? up : down)))
}

// All timestamps in seconds. The same output object is updated on every sample.
export function createMotion() {
  let last: number | undefined
  let snap = 0,
    spin = 0,
    side = 1
  const m: Motion = {
    voice: 0,
    bass: 0,
    mid: 0,
    air: 0,
    core: 0,
    swell: 0,
    pleat: 0,
    spark: 0,
    wave: 2,
    waveGain: 0,
    comb: 0,
    pump: 0,
    twist: 0,
  }
  return (time: number, f: Features, hit: Hit | null, reduced = false) => {
    const dt = last === undefined ? 0 : Math.max(0, time - last)
    last = time
    m.voice = follow(m.voice, unit(f.voice) * unit(f.gate), dt, 0.022, 0.175)
    m.bass = follow(m.bass, unit(f.bass), dt, 0.035, 0.215)
    m.mid = follow(m.mid, unit(f.mid), dt, 0.04, 0.15)
    m.air = follow(m.air, unit(f.air), dt, 0.012, 0.085)
    const age = hit ? time - hit.time : Infinity
    const live = age >= 0 && age < 0.5
    const strength = live && hit ? unit(hit.strength) : 0
    const phase = live ? age / 0.065 : 0
    const kick = strength * phase * Math.exp(1 - phase)
    const amount = reduced ? 0.3 : 1
    const brightness = 1 - 0.25 * unit(f.gate)
    // A voz quase não acende o núcleo (ele ficava branco e grande na fala): a luz dela vai para o anel
    // de neon e para os fios (veja hologram.ts). O bumbo ainda dá um clarão curto.
    m.core = 0.24 + 0.04 * Math.sin(time * 1.1) + amount * (0.12 * m.voice + 0.22 * kick * brightness)
    m.pump = live ? amount * strength * Math.exp(-age / 0.05) * brightness : 0
    // Cada palma ou caixa dá um tranco no giro, alternando o lado; uma mola (2 Hz) traz de volta.
    const accent = unit(f.accent)
    const jump = accent - snap * Math.exp(-dt / 0.04)
    snap = accent
    if (jump > 0.15) {
      spin += side * amount * 0.9 * jump
      side = -side
    }
    const k = (2 * Math.PI * 2) ** 2
    spin += (-k * m.twist - 12.6 * spin) * Math.min(dt, 0.05)
    m.twist += spin * Math.min(dt, 0.05)
    m.swell = amount * (0.006 * Math.sin(time * 1.1) + 0.015 * m.bass + 0.06 * kick)
    // A voz quase não dobra a membrana: ela acende o anel de neon e a luz corre pelos fios (veja hologram.ts).
    m.pleat = amount * (0.004 * m.voice + 0.011 * m.mid)
    m.spark = amount * (0.55 * m.air + 0.18 * kick) * brightness
    m.wave = live ? age / 0.11 : 2
    m.waveGain = amount * strength * Math.max(0, 1 - m.wave / 1.4) * brightness
    m.comb = amount * 0.006 * unit(f.accent)
    return m
  }
}

// Binary search also works after seeking and after background tab throttling.
function latest(events: Hit[], time: number, start: number) {
  let lo = 0
  let hi = events.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (events[mid].time <= time) lo = mid + 1
    else hi = mid
  }
  const found = events[lo - 1]
  return found && found.time >= start ? found : null
}

function interpolate(data: Float32Array, pos: number) {
  const index = Math.floor(pos)
  const a = data[index] ?? 0
  return a + ((data[index + 1] ?? 0) - a) * (pos - index)
}

// Source seconds are used to look up features. Only elapsed time is needed
// to carry an onset across to the monotonic display clock, which keeps running
// during the release after pause or stop.
export class FileMotion {
  private smooth = createMotion()
  private hit: Hit = { time: 0, strength: 0 }
  private features: Features = { voice: 0, gate: 0, bass: 0, mid: 0, air: 0, accent: 0 }
  private last?: number

  sample(
    time: number,
    reduced: boolean,
    sensitivity: number,
    sourceTime: number,
    start: number,
    music?: Timeline,
    speech?: Timeline,
    mic?: { voice: number; gate: number },
  ) {
    // Integrate short file features even if a render frame spans several hops.
    // Limit catch-up to recent history when returning from a hidden tab.
    const dt = Math.min(0.5, time - (this.last ?? time))
    this.last = time
    const count = music || speech ? Math.max(1, Math.ceil(dt / 0.01)) : 1
    let result!: Motion
    for (let index = count - 1; index >= 0; index--) {
      const ago = (index * dt) / count
      const now = time - ago
      const t = sourceTime - ago
      const f = this.features
      if (speech && t >= start) {
        f.voice = interpolate(speech.voice, t / speech.hop) * sensitivity
        f.gate = interpolate(speech.gate, t / speech.hop)
      } else if (music && t >= start) {
        // Sem arquivo de voz, a voz de quem canta ou fala na música faz o mesmo papel.
        f.voice = interpolate(music.voice, t / music.hop) * sensitivity
        f.gate = interpolate(music.gate, t / music.hop)
      } else {
        f.voice = (mic?.voice ?? 0) * sensitivity
        f.gate = mic?.gate ?? 0
      }
      let hit: Hit | null = null
      if (music && t >= start) {
        const pos = t / music.hop
        const attack = latest(music.hits, t, start)
        const accent = latest(music.accents, t, start)
        const beat = latest(music.beats, t, start)
        if (attack) {
          this.hit.time = now - (t - attack.time)
          this.hit.strength = attack.strength * sensitivity
          hit = this.hit
        }
        const grid = beat ? beat.strength * Math.exp(-(t - beat.time) / 0.06) : 0
        f.accent = accent ? accent.strength * Math.exp(-(t - accent.time) / 0.04) * sensitivity : 0
        f.bass = interpolate(music.bass, pos) * sensitivity
        f.mid = interpolate(music.mid, pos) * sensitivity * (1 + 0.12 * grid)
        f.air = interpolate(music.air, pos) * sensitivity
      } else {
        f.accent = f.bass = f.mid = f.air = 0
      }
      result = this.smooth(now, f, hit, reduced)
    }
    return result
  }
}
