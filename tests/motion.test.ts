import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createMotion, FileMotion } from '../src/audio/motion.ts'
import type { Features } from '../src/audio/motion.ts'
import type { Timeline } from '../src/audio/dsp.ts'

const quiet: Features = { voice: 0, gate: 0, bass: 0, mid: 0, air: 0, accent: 0 }
const hit = { time: 1, strength: 1 }
function timeline(): Timeline {
  const band = () => new Float32Array(1200)
  return {
    hop: 0.01,
    voice: band(),
    gate: band(),
    bass: band(),
    mid: band(),
    air: band(),
    hits: [],
    accents: [],
    beats: [],
  }
}

test('O impulso começa no ataque, atinge o deslocamento máximo em 65 ms e chega à borda em 110 ms', () => {
  const sample = createMotion()
  const rest = createMotion()
  const before = sample(0.99, quiet, hit)
  assert.equal(before.waveGain, 0)
  const first = sample(1, quiet, hit)
  assert.equal(first.waveGain, 1)
  assert.equal(first.wave, 0)
  const peak = sample(1.065, quiet, hit)
  assert.ok(Math.abs(peak.swell - rest(1.065, quiet, null).swell - 0.06) < 1e-8)
  assert.ok(Math.abs(sample(1.11, quiet, hit).wave - 1) < 1e-8)
  assert.equal(sample(1.5, quiet, hit).waveGain, 0)
})

for (const fps of [30, 60, 120]) {
  test(`Arquivo pré-analisado a ${fps} fps, 20 ataques e três ajustes de sincronia`, (t) => {
    const track = timeline()
    // Variação determinística de fase em relação ao início dos quadros.
    for (let i = 0; i < 20; i++) track.hits.push({ time: 0.211 + i * 0.507, strength: 0.75 })
    for (const delay of [-0.2, 0, 0.2]) {
      const motion = new FileMotion()
      const triggered = []
      let live = false
      for (let frame = 0; frame < fps * 11; frame++) {
        const seconds = frame / fps
        const m = motion.sample(seconds, false, 1, seconds - delay, 0, track)
        if (m.waveGain > 0 && !live) triggered.push(seconds)
        live = m.waveGain > 0
      }
      assert.equal(triggered.length, track.hits.length)
      const offsets = triggered.map((time, i) => (time - delay - track.hits[i].time) * 1000)
      const avg = offsets.reduce((a, b) => a + b) / offsets.length
      const max = Math.max(...offsets)
      assert.ok(Math.min(...offsets) >= -1e-6)
      assert.ok(max <= 1000 / fps + 1e-6)
      t.diagnostic(
        `Ajuste ${delay * 1000} ms. Erro médio ${avg.toFixed(2)} ms, máximo ${max.toFixed(2)} ms.`,
      )
    }
  })
}

test('Voz atenua só a luminosidade da música, preserva o tempo e libera após interrupção', () => {
  const music = timeline(),
    speech = timeline()
  music.hits.push(hit)
  speech.gate.fill(1)
  speech.voice.fill(0.95)
  const mix = new FileMotion(),
    solo = new FileMotion()
  mix.sample(0, false, 1, 0, 0, music, speech)
  solo.sample(0, false, 1, 0, 0, music)
  const combined = mix.sample(1.04, false, 1, 1.04, 0, music, speech)
  const beat = solo.sample(1.04, false, 1, 1.04, 0, music)
  // A voz quase não acende o núcleo (antes ele estourava em branco); ela vai para o anel e os fios.
  assert.ok(combined.core > beat.core && combined.core < beat.core + 0.13)
  assert.ok(combined.voice > 0.9)
  assert.equal(combined.waveGain, 0.75 * beat.waveGain)
  assert.equal(combined.wave, beat.wave)
  assert.equal(combined.swell, beat.swell)
  const paused = mix.sample(1.05, false, 1, 0, 0)
  assert.ok(paused.voice > 0 && paused.voice < 0.95)
  assert.equal(paused.waveGain, 0)
  assert.ok(mix.sample(2.1, false, 1, 0, 0).voice < 0.01)
})

test('Busca ignora ataques anteriores e o reinício reproduz o mesmo ataque uma vez', () => {
  const music = timeline()
  music.hits.push(hit)
  assert.equal(new FileMotion().sample(9, false, 1, 1.05, 1.02, music).waveGain, 0)
  assert.equal(new FileMotion().sample(9, false, 1, 1, 0, music).waveGain, 1)
})

test('Transiente agudo move o pente lateral sem gerar onda grave e respeita movimento reduzido', () => {
  const music = timeline()
  music.accents.push(hit)
  for (const reduced of [false, true]) {
    const motion = new FileMotion()
    const attack = motion.sample(1, reduced, 1, 1, 0, music)
    assert.equal(attack.waveGain, 0)
    assert.equal(attack.comb, 0.006 * (reduced ? 0.3 : 1))
    assert.ok(motion.sample(1.25, reduced, 1, 1.25, 0, music).comb < 0.00002)
  }
})

test('Bumbo manda um pulso curto pelos fios e some em 0,25 s', () => {
  const sample = createMotion()
  assert.equal(sample(0.99, quiet, hit).pump, 0)
  assert.equal(sample(1, quiet, hit).pump, 1)
  assert.ok(Math.abs(sample(1.05, quiet, hit).pump - Math.exp(-1)) < 1e-9)
  assert.ok(sample(1.25, quiet, hit).pump < 0.01)
  assert.ok(createMotion()(1, quiet, hit, true).pump <= 0.3 + 1e-9)
})

test('Palma dá um tranco no giro, alterna o lado e a mola traz de volta', () => {
  for (const reduced of [false, true]) {
    const music = timeline()
    music.accents.push({ time: 1, strength: 1 }, { time: 3, strength: 1 })
    const motion = new FileMotion()
    let first = 0,
      second = 0,
      settled = 0
    for (let frame = 0; frame <= 60 * 5; frame++) {
      const t = frame / 60
      const m = motion.sample(t, reduced, 1, t, 0, music)
      if (t < 2) first = Math.abs(m.twist) > Math.abs(first) ? m.twist : first
      else if (t < 2.9) settled = Math.max(settled, Math.abs(m.twist))
      else second = Math.abs(m.twist) > Math.abs(second) ? m.twist : second
    }
    const peak = (reduced ? 0.3 : 1) * 0.039
    assert.ok(Math.abs(Math.abs(first) - peak) < 0.25 * peak, `pico ${first}`)
    assert.ok(Math.sign(first) === -Math.sign(second), 'o segundo tranco vai para o outro lado')
    assert.ok(settled < 0.05 * peak, `volta ao centro: ${settled}`)
  }
})

test('Sem arquivo de voz, a voz cantada na música acende como a fala', () => {
  const music = timeline()
  music.voice.fill(0.8)
  music.gate.fill(1)
  const motion = new FileMotion()
  let m = motion.sample(0, false, 1, 0, 0, music)
  for (let frame = 1; frame <= 30; frame++) m = motion.sample(frame / 60, false, 1, frame / 60, 0, music)
  assert.ok(m.voice > 0.75)
  const speech = timeline()
  const mixed = new FileMotion()
  for (let frame = 0; frame <= 30; frame++) m = mixed.sample(frame / 60, false, 1, frame / 60, 0, music, speech)
  assert.ok(m.voice < 0.01, 'com arquivo de voz, só ele conta')
})
