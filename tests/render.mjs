// Benchmark separado da análise de som. O agendador de quadros roda livremente.
import { chromium } from 'playwright'
import assert from 'node:assert/strict'

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(process.env.BASE_URL || 'http://localhost:3000')
  await page.waitForSelector('#play .i-play')
  const result = await page.evaluate(async () => {
    const canvas = document.querySelector('canvas')
    const gl = canvas.getContext('webgl2')
    const renderer = gl.getExtension('WEBGL_debug_renderer_info')
    const name = renderer ? gl.getParameter(renderer.UNMASKED_RENDERER_WEBGL) : 'WebGL 2'
    const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
    const loop = async (duration) => {
      let count = 0
      const start = await frame()
      let now = start
      do {
        now = await frame()
        count++
      } while (now - start < duration)
      return (count * 1000) / (now - start)
    }
    const fps = await loop(12000)
    const adapted = await loop(5000)
    const loss = gl.getExtension('WEBGL_lose_context')
    const once = (event) =>
      new Promise((resolve) => canvas.addEventListener(event, resolve, { once: true }))
    const lost = once('webglcontextlost')
    loss.loseContext()
    await lost
    const restored = once('webglcontextrestored')
    await new Promise((resolve) => setTimeout(resolve, 120))
    loss.restoreContext()
    await restored
    await frame()
    await frame()
    const pixels = new Uint8Array(4 * canvas.width * canvas.height)
    gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
    return {
      name,
      fps,
      adapted,
      visible: pixels.some((v, i) => i % 4 === 2 && v > 220),
      error: gl.getError(),
    }
  })
  console.log(result)
  assert(result.visible && !result.error)
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
