// Com o Vite de desenvolvimento ativo, execute npm run test:views.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { PNG } from 'pngjs'
import { chromium } from 'playwright'

const folder = 'test-results/views'
await mkdir(folder, { recursive: true })
const started = performance.now()
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
  args: ['--enable-unsafe-swiftshader'],
})
const errors = []
const reports = []
const bytes = (url) => Buffer.from(url.split(',')[1], 'base64')

// Conte até o brilho mais tênue do PNG sRGB. Não há texto nem controles no canvas.
function inspect(file, image, w, h) {
  const { width, height, data } = PNG.sync.read(image)
  assert.deepEqual([width, height], [w, h])
  let left = w,
    right = w,
    top = h,
    bottom = h,
    lit = 0,
    energy = 0
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const offset = (y * w + x) * 4
      const rgb = data[offset] + data[offset + 1] + data[offset + 2]
      if (!rgb) continue
      lit++
      energy += rgb
      left = Math.min(left, x)
      right = Math.min(right, w - 1 - x)
      top = Math.min(top, y)
      bottom = Math.min(bottom, h - 1 - y)
    }
  }
  const margin = Math.min(left / w, right / w, top / h, bottom / h)
  if (lit < Math.min(w, h) ** 2 * 0.02) errors.push(`${file} sem volume visível`)
  if (margin < 0.12) errors.push(`${file} com margem de ${(100 * margin).toFixed(3)}%`)
  reports.push({ file, width, height, left, right, top, bottom, margin, lit, energy })
  return energy
}

try {
  const page = await browser.newPage()
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error' || /GL_INVALID|WebGL: INVALID|Shader Error/.test(msg.text()))
      errors.push(msg.text())
  })
  await page.route('**/__views', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><title>Vistas</title><style>body{margin:0}canvas{display:block;width:100vw;height:100vh}</style><canvas></canvas>',
    }),
  )
  await page.goto((process.env.BASE_URL || 'http://localhost:3000') + '/__views')
  const count = await page.evaluate(async () => {
    const { Hologram, views } = await import('/src/scene/hologram.ts')
    const canvas = document.querySelector('canvas')
    const holo = new Hologram(canvas)
    const gl = canvas.getContext('webgl2')
    const idle = {
      core: 0.24,
      swell: 0,
      pleat: 0,
      spark: 0,
      wave: 2,
      waveGain: 0,
      comb: 0,
      voice: 0,
      bass: 0,
      mid: 0,
      air: 0,
      pump: 0,
      twist: 0,
    }
    // Limites simultâneos do kernel, mesmo quando seus picos ocorrem em instantes distintos.
    const peak = {
      core: 0.62,
      swell: 0.081,
      pleat: 0.037,
      spark: 0.73,
      wave: 1,
      waveGain: 1,
      comb: 0.006,
      voice: 1,
      bass: 1,
      mid: 1,
      air: 1,
      // Bumbo no pico do pulso pelos fios e o maior tranco de giro de duas palmas seguidas.
      pump: 1,
      twist: 0.06,
    }
    const motion = {
      repouso: idle,
      maximo: peak,
      // A voz quase não dobra a membrana (0,004); ela acende o anel em volta do núcleo e os fios.
      voz: { ...idle, core: 0.36, pleat: 0.004, voice: 1 },
      batida: { ...peak, core: 0.46, voice: 0, pleat: 0.011, wave: 0.59, waveGain: 0.58 },
    }
    const sheet = document.createElement('canvas')
    sheet.width = 2080
    sheet.height = 1640
    const ctx = sheet.getContext('2d')
    ctx.fillStyle = '#000'
    ctx.fillRect(0, 0, sheet.width, sheet.height)
    ctx.textAlign = 'center'
    ctx.imageSmoothingQuality = 'high'
    window.holo = holo
    window.sheet = sheet
    window.capture = (index, state, halfway, tiles) => {
      const [, az, el] = views[index]
      holo.look(az, el, true)
      if (halfway) {
        const [, az2, el2] = views[(index + 1) % views.length]
        holo.look(az2, el2)
      }
      holo.draw(halfway ? Math.log(2) / 7.5 : 0, motion[state], false, false)
      const frame = canvas.toDataURL()
      if (gl.getError() !== gl.NO_ERROR || gl.isContextLost()) throw Error('Falha no WebGL')
      for (const tileIndex of tiles) {
        const x = 520 * (tileIndex % 4),
          y = 548 * Math.floor(tileIndex / 4)
        const labels = ['Repouso', 'Voz', 'Batida', 'Voz e batida']
        ctx.drawImage(canvas, x, y, 520, 520)
        ctx.font = '500 22px sans-serif'
        ctx.fillStyle = '#e6f7ff'
        ctx.fillText(tileIndex >= 8 ? labels[tileIndex - 8] : views[index][0], x + 260, y + 482)
        ctx.font = '18px monospace'
        ctx.fillStyle = '#49d7f6'
        ctx.fillText(tileIndex >= 8 ? 'Frente' : az + '° / ' + el + '°', x + 260, y + 515)
      }
      return frame
    }
    return views.length
  })
  assert.equal(count, 8)
  for (const [w, h] of [
    [900, 900],
    [1280, 720],
    [720, 1280],
    [390, 844],
    [844, 390],
  ]) {
    await page.setViewportSize({ width: w, height: h })
    await page.evaluate(() => window.holo.resize())
    const capture = async (i, state, halfway = false, tiles = []) => {
      const file = `${w}x${h}-${i + 1}-${state}${halfway ? '-transicao' : ''}.png`
      const image = bytes(
        await page.evaluate((args) => window.capture(...args), [i, state, halfway, tiles]),
      )
      await writeFile(folder + '/' + file, image)
      return inspect(file, image, w, h)
    }
    if (Math.min(w, h) === 390) {
      for (const i of [0, 2, 4, 6]) await capture(i, 'maximo')
    } else {
      for (let i = 0; i < count; i++) {
        const idle = await capture(i, 'repouso', false, w !== h ? [] : i === 0 ? [0, 8] : [i])
        const peak = await capture(i, 'maximo', false, w === h && i === 0 ? [11] : [])
        if (peak <= idle) errors.push(`${w}x${h} vista ${i + 1} sem aumento de energia`)
      }
      if (w === h) {
        await capture(0, 'voz', false, [9])
        await capture(0, 'batida', false, [10])
        const sheet = await page.evaluate(() => window.sheet.toDataURL())
        await writeFile(folder + '/vistas.png', bytes(sheet))
        for (let i = 0; i < count; i++) await capture(i, 'maximo', true)
      }
    }
    const batch = reports.filter((r) => r.width === w && r.height === h)
    const idle = batch.filter((r) => r.file.endsWith('repouso.png'))
    assert.equal(new Set(idle.map((r) => r.energy)).size, idle.length, 'Vistas de repouso repetidas')
    const min = Math.min(...batch.map((r) => r.margin))
    console.log(`${w} × ${h}, menor margem ${(100 * min).toFixed(2)}%`)
  }
  await page.evaluate(() => window.holo.dispose())
  await writeFile(folder + '/margens.json', JSON.stringify(reports, null, 2))
  assert.deepEqual(errors, [])
  console.log(
    `${reports.length} verificações concluídas em ${((performance.now() - started) / 1000).toFixed(1)} s. Arquivos em ${folder}.`,
  )
} finally {
  await browser.close()
}
