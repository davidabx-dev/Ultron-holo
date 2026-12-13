import { chromium } from 'playwright'
import { strict as assert } from 'node:assert'
import { mkdir } from 'node:fs/promises'

import { PNG } from 'pngjs'

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
  args: ['--enable-unsafe-swiftshader', '--use-fake-device-for-media-stream'],
})
const errors = []
const out = 'test-results/interface'
await mkdir(out, { recursive: true })
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, acceptDownloads: true })
  page.on('pageerror', (e) => {
    console.error(e)
    errors.push(e.message)
  })
  page.on('console', (msg) => {
    if (msg.type() === 'error' || /GL_INVALID|WebGL: INVALID|Shader Error/.test(msg.text())) {
      console.error(msg.text())
      errors.push(msg.text().slice(0, 300))
    }
  })
  await page.addInitScript(() => {
    const raf = window.requestAnimationFrame
    // Throttle only draws during control tests on the software renderer.
    window.requestAnimationFrame = function (cb) {
      if (!window.pauseDraws || !Function.prototype.toString.call(cb).includes('.draw('))
        return raf.call(window, cb)
      window.next = cb
      return 0
    }
  })
  const local = process.argv.includes('--local')
  const url = local ? 'http://localhost/Ultron-Holo.html' : process.env.BASE_URL || 'http://localhost:3000'
  if (local) {
    await page.route(url, (route) =>
      route.fulfill({ contentType: 'text/html', path: 'dist/Ultron-Holo.html' }),
    )
    await page.context().setOffline(true)
    page.on('request', (req) => {
      if (req.url() !== url && /^https?:/.test(req.url())) errors.push(req.url())
    })
  }
  const get = (selector) => page.locator(selector)
  const click = (selector) => get(selector).click()
  const wait = (selector) => get(selector).waitFor()
  const snap = (name) => page.screenshot({ path: out + '/' + name + '.png' })
  await page.goto(url)
  await wait('#play .i-play')
  // A Lúcia abre por padrão: cinco falas gravadas, com legenda palavra por palavra.
  await page.waitForFunction(() => document.querySelector('#duration').textContent === '0:24')
  assert.equal(await get('#source span').textContent(), 'Lúcia')
  await click('#play')
  await wait('#play .i-pause')
  await page.waitForFunction(() => /^Oi,/.test(document.querySelector('#caption').textContent), null, {
    timeout: 15000,
  })
  assert(await get('#caption').evaluate((el) => el.classList.contains('on')))
  await click('#play')
  await wait('#play .i-play')
  console.log('Lúcia: falas, reprodução e legenda OK')
  await click('#source')
  await click('[data-mode="demo"]')
  await page.waitForFunction(() => document.querySelector('#duration').textContent === '0:36')
  await page.waitForFunction(() => document.querySelector('#caption').textContent === '')
  await page.evaluate(() => (window.pauseDraws = true))
  await snap('frente')
  const img = PNG.sync.read(await page.screenshot())
  assert(
    img.data.some(
      (b, i) => i % 4 === 2 && i > img.data.length * 0.4 && i < img.data.length * 0.6 && b > 180,
    ),
  )
  await click('#play')
  await wait('#play .i-pause')
  // O áudio já está ligado desde a Lúcia: sem esta espera, a pausa cai no instante zero e a barra de tempo some.
  await page.waitForTimeout(500)
  await click('#play')
  await wait('#play .i-play')
  await get('#seek').fill('15')
  await get('#seek').dispatchEvent('change')
  await wait('#timeline')
  assert.equal(await get('#clock').textContent(), '0:15')
  await click('#stop')
  assert(await get('#timeline').isHidden())
  console.log('Demonstração, pausa, busca e parada OK')
  await click('#view')
  await click('[data-index="4"]')
  assert.equal(await get('#view span').textContent(), 'Cima')
  await click('#orbit')
  await page.mouse.move(510, 340)
  await page.mouse.down()
  await page.mouse.move(650, 430)
  await page.mouse.up()
  assert.equal(await get('#view span').textContent(), 'Livre')
  await click('#adjust')
  await get('#sync').fill('100')
  await get('#gain').fill('150')
  await get('#life').fill('200')
  await click('#reduced')
  assert.equal(await get('#level').textContent(), '150%')
  assert.equal(await get('#delay').textContent(), '+100 ms')
  assert.equal(await get('#liveliness').textContent(), '200%')
  await click('#reset')
  assert.equal(await get('#level').textContent(), '100%')
  assert.equal(await get('#liveliness').textContent(), '100%')
  await page.keyboard.press('Escape')
  await click('#hide')
  await page.locator('nav').waitFor({ state: 'hidden' })
  await page.mouse.click(600, 430)
  await wait('nav')
  console.log('Câmera, órbita, arraste, ajustes e interface limpa OK')
  await page.evaluate(() => {
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
      value: async () => {
        throw new DOMException('Negado', 'NotAllowedError')
      },
    })
  })
  await click('#source')
  await click('[data-mode="mic"]')
  await wait('#notice')
  assert.match(await get('#notice').textContent(), /negado/)
  await click('#source')
  await click('[data-mode="mix"]')
  for (const kind of ['music', 'voice']) {
    const choose = page.waitForEvent('filechooser')
    await click('[data-file="' + kind + '"]')
    await (await choose).setFiles('public/pulso.mp3')
    await page.waitForFunction(
      (kind) => document.querySelector('[data-file="' + kind + '"] span').textContent === 'pulso.mp3',
      kind,
    )
  }
  await click('#play')
  await wait('#play .i-pause')
  await click('#stop')
  console.log('Recusa de microfone, recuperação e Mix OK')
  // O arquivo de voz da pessoa volta depois da Lúcia, mesmo passando por outra fonte no meio.
  const settled = (label, duration) =>
    page.waitForFunction(
      ([label, duration]) =>
        document.querySelector('#source span').textContent === label &&
        !document.querySelector('#play .i-wait') &&
        document.querySelector('#duration').textContent === duration,
      [label, duration],
    )
  for (const [choice, label, duration] of [
    ['lucia', 'Lúcia', '0:24'],
    ['demo', 'Demonstração', '0:36'],
    ['voice', 'Voz da IA', '0:36'],
  ]) {
    await click('#source')
    await click('[data-mode="' + choice + '"]')
    await settled(label, duration)
  }
  await page.keyboard.press('Escape')
  console.log('Arquivo de voz da pessoa volta depois da Lúcia OK')
  if (!local) {
    const [download] = await Promise.all([page.waitForEvent('download'), click('#capture')])
    await download.saveAs(out + '/captura.png')
    const { readFileSync } = await import('node:fs')
    const still = PNG.sync.read(readFileSync(out + '/captura.png'))
    assert.equal(still.width, 3072)
    assert.equal(still.width, still.height)
    assert(still.data.some((b, i) => i % 4 === 2 && b === 255))
    console.log('Exportação PNG 3072 OK')
  }
  await click('#source')
  await click('[data-mode="demo"]')
  await wait('#play .i-play')
  for (const [width, height] of [
    [390, 844],
    [844, 390],
    [320, 555],
    [1280, 720],
  ]) {
    await page.setViewportSize({ width, height })
    const sizes = await page.evaluate(() =>
      ['header', 'nav'].map((name) => {
        const el = document.querySelector(name)
        const { left, top, bottom, right } = el.getBoundingClientRect()
        return (
          left >= 0 &&
          right <= innerWidth &&
          top >= 0 &&
          bottom <= innerHeight &&
          el.scrollWidth <= el.clientWidth + 1
        )
      }),
    )
    assert(sizes.every(Boolean), width + 'x' + height + ' layout')
  }
  assert.deepEqual(errors, [])
  console.log('Layout OK. Nenhum erro do navegador.', url)
} finally {
  await browser.close()
}
