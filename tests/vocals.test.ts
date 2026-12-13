import assert from 'node:assert/strict'
import { test } from 'node:test'
import { analyzeVocals } from '../src/audio/vocals.ts'
import { analyzeFile } from '../src/audio/dsp.ts'

// Mistura de teste: pad largo (ruído diferente em cada lado), acordes abertos para os lados, bumbo e
// caixa no centro. A "voz" (de 6 a 12 s) fica no centro: harmônicos com vibrato, sílabas e glissandos.
function mix(rate: number, voice: boolean) {
  const n = rate * 12
  const left = new Float32Array(n),
    right = new Float32Array(n)
  let state = 12345
  const rnd = () => ((state = (state * 1103515245 + 12345) >>> 0) / 2 ** 32) * 2 - 1
  let l = 0,
    r = 0
  for (let i = 0; i < n; i++) {
    const t = i / rate
    l += 0.08 * (rnd() - l)
    r += 0.08 * (rnd() - r)
    left[i] += 0.25 * l + 0.05 * (Math.sin(2 * Math.PI * 220 * t) + Math.sin(2 * Math.PI * 330 * t))
    right[i] += 0.25 * r + 0.05 * (Math.sin(2 * Math.PI * 277 * t) + Math.sin(2 * Math.PI * 554 * t))
    const beat = t % 0.5
    const kick = 0.6 * Math.sin(2 * Math.PI * 60 * beat) * Math.exp(-beat / 0.06)
    const off = (t + 0.25) % 0.5
    const snare = 0.25 * rnd() * Math.exp(-off / 0.03)
    left[i] += kick + snare
    right[i] += kick + snare
  }
  if (voice) {
    let phase = 0
    for (let i = rate * 6; i < n; i++) {
      const t = i / rate
      const syllable = (t - 6) % 0.3
      const gate = Math.min(1, syllable / 0.02) * Math.min(1, Math.max(0, (0.22 - syllable) / 0.02))
      const f0 = 180 * (1 + 0.025 * Math.sin(2 * Math.PI * 5.5 * t)) * (1 + 0.08 * Math.sin(2 * Math.PI * 0.7 * t))
      phase += (2 * Math.PI * f0) / rate
      let s = 0
      for (let k = 1; k <= 18; k++) {
        const hz = k * f0
        const formant = 1 + 2.5 * Math.exp(-(((hz - 700) / 220) ** 2)) + 1.8 * Math.exp(-(((hz - 1250) / 300) ** 2))
        s += (formant / k) * Math.sin(k * phase)
      }
      left[i] += 0.16 * gate * s
      right[i] += 0.16 * gate * s
    }
  }
  return { left, right }
}

function share(chance: Float32Array, fps: number, delay: number, from: number, to: number) {
  let on = 0,
    all = 0
  for (let g = 0; g < chance.length; g++) {
    const t = g / fps + delay
    if (t < from || t >= to) continue
    all++
    if (chance[g] > 0) on++
  }
  return on / all
}

for (const rate of [44100, 48000]) {
  test(`Voz no centro do estéreo é achada e a batida sozinha não acende (${rate} Hz)`, (t) => {
    const sung = mix(rate, true)
    const found = analyzeVocals(sung.left, sung.right, rate)!
    assert.ok(found)
    const during = share(found.chance, found.fps, found.delay, 6.5, 11.5)
    const before = share(found.chance, found.fps, found.delay, 0.5, 5.5)
    t.diagnostic(`quadros com voz: ${(100 * during).toFixed(0)}% durante o canto, ${(100 * before).toFixed(1)}% antes`)
    assert.ok(during > 0.6)
    assert.ok(before < 0.1)
    const plain = mix(rate, false)
    const none = analyzeVocals(plain.left, plain.right, rate)!
    assert.ok(share(none.chance, none.fps, none.delay, 0.5, 11.5) < 0.1)
  })
}

test('Música mono não passa pelo detector e a faixa analisada leva a voz para a grade de 10 ms', () => {
  const rate = 48000
  const { left, right } = mix(rate, true)
  assert.equal(analyzeVocals(left, left, rate), null)
  const mono = left.map((x, i) => 0.5 * (x + right[i]))
  const track = analyzeFile(mono, rate, 'music', analyzeVocals(left, right, rate))
  const mean = (a: number, b: number) => {
    let s = 0
    for (let i = a; i < b; i++) s += track.voice[i]
    return s / (b - a)
  }
  assert.ok(mean(700, 1100) > 0.25)
  assert.ok(mean(50, 550) < 0.03)
  assert.ok(track.gate.slice(700, 1100).some((g) => g === 1))
})
