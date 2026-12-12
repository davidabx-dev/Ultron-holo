// Rode com o Vite de desenvolvimento ativo. Sem GPU ou dispositivo físico.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
  args: [
    '--use-fake-device-for-media-stream',
    '--use-fake-ui-for-media-stream',
    '--autoplay-policy=no-user-gesture-required',
  ],
})

try {
  const page = await browser.newPage()
  const failures = []
  page.on('pageerror', (e) => failures.push(e.message))
  await page.route('**/__audio-test', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<title>Áudio</title>' }),
  )
  await page.goto((process.env.BASE_URL || 'http://localhost:3000') + '/__audio-test')
  await page.evaluate(async () => {
    const { AudioEngine } = await import('/src/audio/engine.ts')
    window.errors = []
    window.engine = new AudioEngine(
      () => {},
      (message) => errors.push(message),
    )
    window.delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
    window.file = (freq, duration) => {
      const rate = 44100,
        n = Math.round(duration * rate)
      const bytes = new ArrayBuffer(44 + n * 2),
        data = new DataView(bytes)
      const str = (i, s) => [...s].forEach((c, j) => data.setUint8(i + j, c.charCodeAt(0)))
      const i16 = (i, x) => data.setInt16(i, x, true)
      const i32 = (i, x) => data.setUint32(i, x, true)
      str(0, 'RIFF')
      i32(4, n * 2 + 36)
      str(8, 'WAVEfmt ')
      i32(16, 16)
      i16(20, 1)
      i16(22, 1)
      i32(24, rate)
      i32(28, rate * 2)
      i16(32, 2)
      i16(34, 16)
      str(36, 'data')
      i32(40, n * 2)
      for (let i = 0; i < n; i++) {
        const t = i / rate
        if (t % 0.5 >= 0.25) i16(44 + 2 * i, 29000 * Math.sin(t * Math.PI * 2 * freq))
      }
      return new File([bytes], 'pulso.wav', { type: 'audio/wav' })
    }
    window.sample = () => engine.sample(performance.now() / 1000, false)
  })

  const playback = await page.evaluate(async () => {
    engine.setSource('mix')
    const replaced = await Promise.all([1, 2, 1.2].map((d) => engine.load('voice', file(220, d))))
    await engine.load('music', file(70, 2))
    await engine.play()
    const sources = engine.nodes.length
    let peakVoice = 0,
      peakWave = 0
    for (let i = 0; i < 55; i++) {
      const m = sample()
      peakVoice = Math.max(peakVoice, m.voice)
      peakWave = Math.max(peakWave, m.waveGain)
      await delay(10)
    }
    engine.seek(1.5)
    await delay(120)
    const remaining = engine.nodes.length
    engine.pause()
    const time = engine.currentTime
    await delay(50)
    const stable = engine.currentTime === time
    await engine.play()
    return { replaced, sources, peakVoice, peakWave, remaining, stable, time }
  })
  assert.deepEqual(playback.replaced, [false, false, true])
  assert.equal(playback.sources, 2)
  assert.equal(playback.remaining, 1)
  assert.ok(playback.peakVoice > 0.4 && playback.peakWave > 0.1)
  assert.ok(playback.stable && playback.time >= 1.5)
  await page.waitForFunction(() => !engine.playing && engine.currentTime === engine.duration)
  await page.evaluate(() => engine.play())
  await page.waitForFunction(() => engine.playing && engine.currentTime > 0 && engine.currentTime < 1)
  await page.evaluate(() => {
    engine.setSource('voice')
    return engine.play()
  })
  await page.waitForFunction(() => sample().voice > 0.35)
  const release = await page.evaluate(async () => {
    engine.stop()
    await delay(650)
    return [engine.nodes.length, sample().voice]
  })
  assert.equal(release[0], 0)
  assert.ok(release[1] < 0.05)
  console.log('Mix, troca, busca, pausa, fim, repetição e interrupção da voz OK')

  // Eventos musicais de referência do arranjo em tools/demo.py.
  const demo = await page.evaluate(async () => {
    const blob = await (await fetch('/pulso.mp3')).blob()
    engine.setSource('music')
    if (!(await engine.load('music', new File([blob], 'pulso.mp3')))) throw Error('Erro de decodificação')
    return engine.tracks.music.timeline.hits.map((hit) => hit.time)
  })
  const expected = []
  for (let bar = 0; bar < 16; bar++) {
    if (bar === 8 || bar === 9) continue
    let beats = bar < 4 ? [0, 1.5, 2.75] : [0, 1, 2, 3]
    if ([3, 7, 13, 14].includes(bar)) beats = [0, 1.5]
    if (bar === 15) beats = [0]
    for (const beat of beats) expected.push(0.055 + ((bar * 4 + beat) * 60) / 112)
  }
  const errors = expected.map((t) => Math.min(...demo.map((onset) => Math.abs(onset - t))))
  const matched = errors.filter((e) => e < 0.06)
  const extra = demo.length - matched.length
  const worst = 1000 * Math.max(...matched)
  console.log(
    `Pulso, ${matched.length}/${expected.length} ataques, ${extra} extras. Erro máximo de detecção ${worst.toFixed(2)} ms.`,
  )
  assert.equal(matched.length, expected.length)
  assert.equal(extra, 0)
  assert.ok(worst < 10)

  const live = await page.evaluate(async () => {
    engine.setSource('mic')
    const ages = []
    const post = Worker.prototype.postMessage
    Worker.prototype.postMessage = function (data, ...args) {
      if (data.kind === 'mic')
        this.addEventListener('message', (e) => {
          ages.push(1000 * (engine.context.currentTime - e.data.time))
        })
      return post.call(this, data, ...args)
    }
    await engine.play()
    let peak = 0
    for (let i = 0; i < 210; i++) {
      peak = Math.max(peak, sample().voice)
      await delay(10)
    }
    engine.stop()
    Worker.prototype.postMessage = post
    ages.sort((a, b) => a - b)
    return {
      peak,
      count: ages.length,
      median: ages[Math.floor(ages.length * 0.5)],
      p95: ages[Math.floor(ages.length * 0.95)],
    }
  })
  assert.ok(live.peak > 0.1 && live.count > 50)
  console.log(
    `Microfone simulado, ${live.count} janelas. Centro até a entrega ao JS em ms, mediana ${live.median.toFixed(2)}, p95 ${live.p95.toFixed(2)}.`,
  )

  const checks = await page.evaluate(async () => {
    const get = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
    let fallback = false
    // A fresh context has not registered the worklet module yet.
    engine.dispose()
    Object.defineProperty(AudioContext.prototype, 'audioWorklet', { value: undefined })
    const createAnalyser = AudioContext.prototype.createAnalyser
    AudioContext.prototype.createAnalyser = function () {
      fallback = true
      return createAnalyser.call(this)
    }
    const { AudioEngine } = await import('/src/audio/engine.ts')
    window.engine = new AudioEngine(
      () => {},
      (message) => errors.push(message),
    )
    engine.setSource('mic')
    await engine.play()
    let peak = 0
    for (let i = 0; i < 100; i++) {
      peak = Math.max(peak, sample().voice)
      await delay(10)
    }
    engine.stop()
    let late
    navigator.mediaDevices.getUserMedia = async (opts) => {
      late = await get(opts)
      engine.stop()
      return late
    }
    await engine.play()
    const ended = late.getTracks()[0].readyState
    navigator.mediaDevices.getUserMedia = async () => {
      throw new DOMException('denied', 'NotAllowedError')
    }
    await engine.play()
    engine.setSource('voice')
    await engine.load('voice', file(240, 1))
    await engine.play()
    const recovered = engine.playing
    engine.dispose()
    return { errors, recovered, ended, fallback, peak }
  })
  assert.equal(checks.ended, 'ended')
  assert.ok(checks.recovered && checks.fallback && checks.peak > 0.1)
  assert.equal(checks.errors.length, 1)
  assert.match(checks.errors[0], /microfone negado/)
  assert.deepEqual(failures, [])
  console.log('AnalyserNode, cancelamento, recusa e reprodução após recusa OK')
} finally {
  await browser.close()
}
