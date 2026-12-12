import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { test, type TestContext } from 'node:test'
import { analyzeFile, VoiceDetector, type Timeline } from '../src/audio/dsp.ts'
import { FileMotion } from '../src/audio/motion.ts'

const rate = 48000
function tone(
  pcm: Float32Array,
  time: number,
  length: number,
  hz: number,
  level: number,
  decay = Infinity,
  sweep = 0,
  sampleRate = rate,
) {
  const start = Math.round(sampleRate * time)
  for (let i = 0; i < length * sampleRate && start + i < pcm.length; i++) {
    const s = i / sampleRate
    const angle = 2 * Math.PI * (hz * s + sweep * 0.03 * (1 - Math.exp(-s / 0.03)))
    pcm[start + i] += level * Math.sin(angle) * Math.exp(-s / decay)
  }
}

function rhythm(times: number[], sampleRate = rate) {
  const pcm = new Float32Array(Math.ceil((times.at(-1)! + 0.5) * sampleRate))
  for (const time of times) {
    tone(pcm, time, 0.21, 60, 0.7, 0.065, 80, sampleRate)
    tone(pcm, time + 0.23, 0.06, Math.min(7700, sampleRate * 0.38), 0.22, 0.012, 0, sampleRate)
  }
  return pcm
}

function timings(t: TestContext, track: Timeline, expected: number[], speech?: Timeline) {
  assert.equal(track.hits.length, expected.length)
  const errors = expected.map((time, i) => (track.hits[i].time - time) * 1000)
  const summary = (ms: number[]) => {
    const average = ms.reduce((sum, value) => sum + value) / ms.length
    return [Math.min(...ms), average, Math.max(...ms)].map((n) => n.toFixed(2)).join(' / ') + ' ms'
  }
  t.diagnostic(
    `Mínima, média e máxima no PCM de ${expected.length} ataques em relação à partitura, ${summary(errors)}`,
  )
  assert.ok(Math.max(...errors.map(Math.abs)) < 4)
  for (const fps of [30, 60, 120]) {
    const motion = new FileMotion()
    const triggers: number[] = []
    let active = false
    for (let frame = 0; frame < (expected.at(-1)! + 0.5) * fps; frame++) {
      const time = frame / fps
      const result = motion.sample(time, false, 1, time, 0, track, speech)
      if (result.waveGain > 0 && !active) triggers.push(time)
      active = result.waveGain > 0
    }
    assert.equal(triggers.length, expected.length)
    const offsets = expected.map((time, i) => (triggers[i] - time) * 1000)
    const wait = track.hits.map((hit, i) => triggers[i] - hit.time)
    assert.ok(wait.every((s) => s >= 0 && s <= 1 / fps + 1e-9))
    t.diagnostic(
      `${fps} fps, ${triggers.length} ondas, diferenças em relação à partitura de ${summary(offsets)}`,
    )
  }
}

test('Cinco segundos sem sinal não geram luz de áudio, ataque ou batida inferida', () => {
  const pcm = new Float32Array(5 * rate)
  for (const kind of ['music', 'voice'] as const) {
    const track = analyzeFile(pcm, rate, kind)
    for (const arr of [track.voice, track.gate, track.mid, track.air, track.bass]) {
      assert.ok(arr.every((x) => x === 0))
    }
    assert.equal(track.hits.length + track.accents.length + track.beats.length, 0)
  }
})

test('O microfone rejeita DC, aprende o ruído, abre na primeira janela, fecha após 70 ms e reinicia', () => {
  const detector = new VoiceDetector()
  const dc = new Float32Array(0.02 * rate).fill(0.13)
  const background = dc.slice()
  tone(background, 0, 0.02, 100, 0.004)
  for (let i = 0; i < 100; i++) assert.equal(detector.process(background).gate, 0)
  const syllable = dc.slice()
  tone(syllable, 0, 0.02, 210, 0.1)
  assert.ok(detector.process(syllable).voice > 0.25)
  for (let i = 0; i < 7; i++) assert.equal(detector.process(dc).gate, 1)
  assert.deepEqual(detector.process(dc), { voice: 0, gate: 0 })
  detector.process(syllable)
  detector.reset()
  assert.equal(detector.process(dc).gate, 0)
})

test('Atraso de captura até a detecção em janelas de microfone simuladas', (t) => {
  const offsets: number[] = []
  const hop = rate / 100
  for (let phase = 0; phase < hop; phase += 4) {
    const detector = new VoiceDetector()
    const pcm = new Float32Array(hop * 12)
    const onset = hop * 6 + phase
    tone(pcm, onset / rate, 0.05, 150, 0.15)
    for (let end = 2 * hop; end <= pcm.length; end += hop) {
      if (detector.process(pcm.subarray(end - 2 * hop, end)).gate) {
        offsets.push(((end - onset) * 1000) / rate)
        break
      }
    }
  }
  assert.equal(offsets.length, 120)
  assert.ok(Math.min(...offsets) >= 0 && Math.max(...offsets) <= 20)
  const mean = offsets.reduce((sum, x) => sum + x) / offsets.length
  t.diagnostic(
    `Atraso do detector sem transporte ou vídeo, média ${mean.toFixed(2)} ms e máximo ${Math.max(...offsets).toFixed(2)} ms`,
  )
})

test('Grave sustentado por quatro segundos exerce pressão com um único ataque', () => {
  const pcm = new Float32Array(5 * rate)
  tone(pcm, 0.5, 4, 55, 0.6)
  const track = analyzeFile(pcm, rate, 'music')
  assert.equal(track.hits.length, 1)
  assert.equal(track.hits[0].time, 0.5)
  assert.ok(track.bass.slice(60, 440).every((v) => v > 0.45))
  assert.equal(track.beats.length, 0)
})

test('Bumbo a 120 BPM, mudança para 150 BPM, síncope, chimbau e fala em faixas separadas', (t) => {
  const times = Array.from(
    { length: 16 },
    (_, i) => 0.217 + Math.min(i, 8) * 0.5 + Math.max(0, i - 8) * 0.4,
  )
  times[5] -= 0.125
  const track = analyzeFile(rhythm(times), rate, 'music')
  assert.equal(track.accents.length, times.length)
  assert.ok(track.accents.every((event, i) => Math.abs(event.time - times[i] - 0.23) < 0.001))
  assert.ok(Math.max(...track.air) > 0.4)
  const voice = new Float32Array(rate * 3)
  tone(voice, 0.15, 0.25, 160, 0.01)
  tone(voice, 1.05, 0.5, 160, 0.5)
  const speech = analyzeFile(voice, rate, 'voice')
  assert.ok(speech.voice[20] > 0 && speech.voice[20] < 0.5)
  assert.ok(speech.voice[120] > 0.9)
  assert.equal(speech.gate[65], 0)
  assert.equal(speech.hits.length, 0)
  timings(t, track, times, speech)
})

test('Bandas preservam os ataques com taxas de amostragem e limites de Nyquist diferentes', () => {
  for (const sampleRate of [8000, 22050, 44100, 96000]) {
    const track = analyzeFile(rhythm([0, 0.5, 1], sampleRate), sampleRate, 'music')
    assert.equal(track.hits.length, 3)
    assert.equal(track.accents.length, 3)
    for (const arr of [track.bass, track.mid, track.air]) assert.ok(arr.every((x) => x >= 0 && x <= 1))
  }
})

test('A grade acentua de leve uma lacuna entre pulsos confirmados e respeita o silêncio', () => {
  const times = [0, 0.5, 1, 1.5, 2, 2.5, 3, 4, 4.5]
  for (const melody of [false, true]) {
    const pcm = rhythm(times)
    if (melody) tone(pcm, 0, 5, 500, 0.025)
    const track = analyzeFile(pcm, rate, 'music')
    assert.equal(track.hits.length, times.length)
    assert.equal(track.beats.length, melody ? 1 : 0)
    if (melody) {
      assert.ok(Math.abs(track.beats[0].time - 3.5) < 0.01)
      assert.ok(track.beats[0].strength <= 0.25)
    }
  }
})

function decode(args: string[]) {
  const result = spawnSync(
    'ffmpeg',
    ['-v', 'error', ...args, '-f', 'f32le', '-ac', '1', '-ar', String(rate), '-'],
    { maxBuffer: 12 * 1024 * 1024 },
  )
  if (result.error && 'code' in result.error && result.error.code === 'ENOENT') return
  if (/No such filter.*flite/.test(String(result.stderr))) return
  assert.equal(result.status, 0, String(result.stderr))
  const buffer = result.stdout
  return new Float32Array(buffer.buffer, buffer.byteOffset, buffer.byteLength / 4)
}

test('Três vozes de síntese com pausas, sem disparos de bumbo', (t) => {
  for (const voice of ['slt', 'kal', 'rms']) {
    const pcm = decode([
      '-f',
      'lavfi',
      '-i',
      `flite=text='Hello world. Ultron hologram. Have a very nice day.':voice=${voice}`,
    ])
    if (!pcm) return t.skip('Requer FFmpeg com o filtro flite')
    const speech = analyzeFile(pcm, rate, 'voice')
    assert.ok(Math.max(...speech.voice) >= 0.8)
    assert.ok(speech.gate.includes(0))
    assert.equal(speech.hits.length, 0)
    const music = analyzeFile(pcm, rate, 'music')
    assert.equal(music.hits.length, 0)
  }
})

test('Os 42 ataques da demonstração Pulso, do MP3 ao primeiro quadro de resposta', (t) => {
  const pcm = decode(['-i', 'public/pulso.mp3', '-af', 'pan=mono|c0=0.5*c0+0.5*c1'])
  if (!pcm) return t.skip('Requer FFmpeg')
  // Posições de bumbo em tools/demo.py, antes da síntese e da codificação.
  const expected: number[] = []
  for (let bar = 0; bar < 16; bar++) {
    if (bar === 8 || bar === 9) continue
    const beats =
      bar === 15
        ? [0]
        : [3, 7, 13, 14].includes(bar)
          ? [0, 1.5]
          : [4, 5, 6, 10, 11, 12].includes(bar)
            ? [0, 1, 2, 3]
            : [0, 1.5, 2.75]
    for (const beat of beats) expected.push(0.055 + ((4 * bar + beat) * 60) / 112)
  }
  timings(t, analyzeFile(pcm, rate, 'music'), expected)
})
