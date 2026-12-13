// Create a local HTML edition of the Vite build. All URLs are embedded,
// including the worker and AudioWorklet modules which use blob URLs.
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const data = (url, type) => 'data:' + type + ';base64,' + readFileSync('dist' + url).toString('base64')
const text = (url) => readFileSync('dist' + url, 'utf8')
let html = text('/index.html')
const entry = html.match(/<script type="module" crossorigin src="([^"]+)"><\/script>/)
const styles = html.match(/<link rel="stylesheet" crossorigin href="([^"]+)">/)
assert(entry && styles, 'Verifique as tags do Vite')
let js = text(entry[1])
const blobURLs = []
js = js.replace(
  /new URL\("(\/assets\/(?:capture|analysis\.worker)-[\w-]+\.js)",import\.meta\.url\)/g,
  (_, url) =>
    '__modules[' +
    (blobURLs.push(
      'URL.createObjectURL(new Blob([' + JSON.stringify(text(url)) + '],{type:"text/javascript"}))',
    ) -
      1) +
    ']',
)
assert.equal(blobURLs.length, 2)
js =
  'const __modules=[' +
  blobURLs.join(',') +
  '];window.addEventListener("pagehide",event=>{if(!event.persisted)__modules.forEach(url=>URL.revokeObjectURL(url))});\n' +
  js
js = js.replace('/pulso.mp3', () => data('/pulso.mp3', 'audio/mpeg'))
// As falas da Lúcia também entram no arquivo, para funcionar sem rede.
js = js.replace(/\/lucia\/[\w-]+\.mp3/g, (url) => data(url, 'audio/mpeg'))
assert(!js.includes('"/assets/') && !js.includes('"/pulso.mp3"'), 'Faltam módulos no HTML')
assert(!/\/lucia\/[\w-]+\.mp3/.test(js), 'Faltam falas da Lúcia no HTML')
const css = text(styles[1]).replace(
  /url\((\/assets\/[^)]+\.woff2)\)/g,
  (_, url) => 'url(' + data(url, 'font/woff2') + ')',
)
html = html
  .replace(entry[0], () => '<script type="module">' + js.replace(/<\/script/gi, '<\\/script') + '</script>')
  .replace(styles[0], () => '<style>' + css + '</style>')
  .replaceAll('/symbol.svg', data('/symbol.svg', 'image/svg+xml'))
const credits = ['three', '@fontsource-variable/inter']
  .map((name) => readFileSync('node_modules/' + name + '/LICENSE', 'utf8'))
  .join('\n')
writeFileSync('dist/Ultron-Holo.html', html + '\n<!--\n' + credits.replaceAll('--', '—') + '\n-->\n')
writeFileSync('dist/LICENCAS.txt', credits)
