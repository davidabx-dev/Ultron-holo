// Roteiro D de 02_Prompts_Video.txt. Os eventos simulados só existem na
// exportação silenciosa. O aplicativo sempre segue as amostras de áudio.
import { chromium } from 'playwright'
import { mkdir } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { once } from 'node:events'

await mkdir('test-results', { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
  args: ['--enable-unsafe-swiftshader'],
})
const encoder = spawn(
  'ffmpeg',
  [
    '-v',
    'error',
    '-y',
    '-f',
    'image2pipe',
    '-framerate',
    '30',
    '-i',
    'pipe:0',
    '-an',
    '-vf',
    'scale=in_range=full:out_range=limited:out_color_matrix=bt709,format=yuv420p',
    '-color_trc',
    'bt709',
    '-colorspace',
    'bt709',
    '-color_primaries',
    'bt709',
    '-c:v',
    'libx264',
    '-crf',
    '15',
    '-preset',
    'fast',
    '-threads',
    '2',
    '-movflags',
    '+faststart',
    'test-results/Ultron-Holo.mp4',
  ],
  { stdio: ['pipe', 'ignore', 'inherit'] },
)
try {
  const page = await browser.newPage({ viewport: { width: 1080, height: 1080 } })
  await page.route('**/__clip', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><style>body{margin:0}canvas{display:block;width:100vw;height:100vh}</style><canvas></canvas>',
    }),
  )
  await page.goto((process.env.BASE_URL || 'http://localhost:3000') + '/__clip')
  await page.evaluate(async () => {
    const { Hologram } = await import('/src/scene/hologram.ts')
    const { createMotion } = await import('/src/audio/motion.ts')
    const canvas = document.querySelector('canvas')
    const holo = new Hologram(canvas)
    const motion = createMotion()
    const syllables = [
      [1.52, 0.17, 0.51],
      [1.8, 0.23, 0.89],
      [2.12, 0.47, 0.97],
      [2.64, 0.19, 0.42],
      [3.2, 0.18, 0.7],
      [3.42, 0.35, 1],
      [3.83, 0.35, 0.65],
    ]
    window.capture = (i) => {
      const t = i / 30
      let voice = 0
      for (const [start, len, strength] of syllables)
        if (t >= start && t < start + len) {
          voice = strength * Math.sin(((t - start) * Math.PI) / len) ** 0.43
        }
      const k = Math.floor((t - 5) * 2)
      const active = k >= 0 && k < 8
      const beat = 5 + k * 0.5
      const air = active ? Math.exp(-(((t - beat - 0.25) / 0.04) ** 2)) : 0
      const m = motion(
        t,
        { voice, gate: +!!voice, bass: active ? 0.52 : 0, mid: active ? 0.36 : 0, air, accent: air },
        active ? { time: beat, strength: 1 } : null,
      )
      // Periodic idle phase makes the end and beginning continuous.
      const phase = (t * Math.PI) / 5
      holo.seconds = 1.48 * Math.sin(phase)
      holo.drift = 1.7 * Math.sin(phase) + 0.25 * Math.sin(phase * 2)
      m.core += 0.04 * (Math.sin(phase) - Math.sin(t * 1.1))
      m.swell += 0.006 * (Math.sin(phase) - Math.sin(t * 1.1))
      holo.draw(1 / 30, m, false, false)
      return canvas.toDataURL('image/png').split(',')[1]
    }
  })
  for (let i = 0; i < 300; i++) {
    const pixels = await page.evaluate((i) => window.capture(i), i)
    if (!encoder.stdin.write(Buffer.from(pixels, 'base64'))) await once(encoder.stdin, 'drain')
    if (i % 30 === 0) console.log('Quadro', i)
  }
} finally {
  encoder.stdin.end()
  const done = once(encoder, 'close')
  await browser.close()
  const [code] = await done
  if (code) throw Error('Falha do FFmpeg')
}
