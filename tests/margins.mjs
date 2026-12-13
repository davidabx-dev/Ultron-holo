// Margem livre ao longo do tempo: a fala inteira da Lúcia e mais 8 s de repouso, com Movimento em
// repouso em 100% e 200%, e a trilha Pulso inteira (bumbo, palmas e o giro que elas dão).
// O teste de vistas confere instantes parados; este confere o movimento.
// Com o Vite de desenvolvimento ativo, execute npm run test:margins.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'

const started = performance.now()
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
  args: ['--enable-unsafe-swiftshader'],
})
const errors = []
try {
  for (const [w, h, life, source] of [
    [390, 844, 1, 'lucia'],
    [390, 844, 2, 'lucia'],
    [720, 720, 2, 'lucia'],
    [390, 844, 1, 'pulso'],
  ]) {
    const page = await browser.newPage({ viewport: { width: w, height: h } })
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (msg) => {
      if (msg.type() === 'error' || /GL_INVALID|WebGL: INVALID|Shader Error/.test(msg.text()))
        errors.push(msg.text())
    })
    await page.route('**/__margins', (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><title>Margens</title><style>body{margin:0}canvas{display:block;width:100vw;height:100vh}</style><canvas></canvas>',
      }),
    )
    await page.goto((process.env.BASE_URL || 'http://localhost:3000') + '/__margins')
    const worst = await page.evaluate(async ([life, source]) => {
      const { Hologram } = await import('/src/scene/hologram.ts')
      const { FileMotion } = await import('/src/audio/motion.ts')
      const { analyzeFile } = await import('/src/audio/dsp.ts')
      const { analyzeVocals } = await import('/src/audio/vocals.ts')
      const { script } = await import('/src/audio/lucia.ts')
      let speech, music, duration
      if (source === 'pulso') {
        // Como no Worker da página: voz da música pelo estéreo, depois a mistura mono.
        const bytes = await (await fetch('/pulso.mp3')).arrayBuffer()
        const buffer = await new OfflineAudioContext(1, 1, 48000).decodeAudioData(bytes)
        const [left, right] = [0, 1].map((c) => buffer.getChannelData(Math.min(c, buffer.numberOfChannels - 1)))
        const mono = left.map((x, i) => 0.5 * (x + right[i]))
        music = analyzeFile(mono, buffer.sampleRate, 'music', analyzeVocals(left, right, buffer.sampleRate))
        duration = buffer.duration
      } else {
        const bytes = await (await script(new AbortController().signal)).file.arrayBuffer()
        const rate = new DataView(bytes).getUint32(24, true)
        const pcm = Float32Array.from(
          new Int16Array(bytes, 44, (bytes.byteLength - 44) >> 1),
          (x) => x / 32768,
        )
        speech = analyzeFile(pcm, rate, 'voice')
        duration = pcm.length / rate
      }
      const canvas = document.querySelector('canvas')
      const holo = new Hologram(canvas)
      holo.life = life
      const gl = canvas.getContext('webgl2')
      const motion = new FileMotion()
      const { width, height } = canvas
      const px = new Uint8Array(width * height * 4)
      let worst = { margin: 1, time: 0 }
      for (let i = 0; i < Math.ceil((duration + 8) * 30); i++) {
        const t = i / 30
        const live = t < duration
        const m = motion.sample(t, false, 1, t, 0, live ? music : undefined, live ? speech : undefined)
        holo.draw(1 / 30, m, false, false)
        if (i % 3) continue
        // Lido na mesma tarefa do desenho. readPixels começa pela última linha da tela.
        gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, px)
        let left = width,
          right = width,
          top = height,
          bottom = height
        for (let y = 0; y < height; y++)
          for (let x = 0; x < width; x++) {
            const o = (y * width + x) * 4
            if (!(px[o] + px[o + 1] + px[o + 2])) continue
            left = Math.min(left, x)
            right = Math.min(right, width - 1 - x)
            bottom = Math.min(bottom, y)
            top = Math.min(top, height - 1 - y)
          }
        const margin = Math.min(left / width, right / width, top / height, bottom / height)
        if (margin < worst.margin) worst = { margin, time: t }
      }
      return worst
    }, [life, source])
    const margin = (100 * worst.margin).toFixed(2)
    const name = source === 'pulso' ? 'Pulso' : 'Lúcia'
    console.log(`${name}, ${w} × ${h}, movimento ${100 * life}%: menor margem ${margin}% em ${worst.time.toFixed(1)} s`)
    if (worst.margin < 0.12) errors.push(`${name} em ${w}x${h} com movimento ${100 * life}% e margem de ${margin}%`)
    await page.close()
  }
  assert.deepEqual(errors, [])
  console.log(`Margens no tempo conferidas em ${((performance.now() - started) / 1000).toFixed(0)} s.`)
} finally {
  await browser.close()
}
