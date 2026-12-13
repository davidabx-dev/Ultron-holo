import './style.css'
import { Hologram, views } from './scene/hologram'
import { AudioEngine, type Kind, type Source } from './audio/engine'
import { icon, type Icon } from './icons'
import { script, said, type Cue } from './audio/lucia'

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!
const all = (s: string) => document.querySelectorAll<HTMLElement>(s)
const events = new AbortController()
const options = { signal: events.signal }
const canvas = $<HTMLCanvasElement>('#hologram')
const play = $<HTMLButtonElement>('#play')
const seek = $<HTMLInputElement>('#seek')
const reduced = $<HTMLInputElement>('#reduced')
const upload = $<HTMLInputElement>('#upload')
const reducedPreference = matchMedia('(prefers-reduced-motion: reduce)')
const audio = new AudioEngine(refresh, notice)
const names = {
  lucia: 'Lúcia',
  demo: 'Demonstração',
  mic: 'Microfone',
  music: 'Música',
  voice: 'Voz da IA',
  mix: 'Mix',
}
const hints = {
  lucia: 'A Lúcia fala cinco frases. A voz acende o anel em volta do núcleo e a luz corre pelos fios.',
  demo: 'Pulso · 36 s de música eletrônica',
  mic: 'O áudio do microfone é analisado neste dispositivo, sem sair pelos alto-falantes.',
  music: 'Escolha uma faixa. O bumbo manda luz pelos fios, a palma gira a forma e a voz cantada acende o anel.',
  voice: 'Use uma gravação de fala. O anel em volta do núcleo reage às sílabas do arquivo.',
  mix: 'A música move as dobras e a voz acende o anel em volta do núcleo. As duas faixas começam juntas.',
}
type Mode = Source | 'demo' | 'lucia'
let mode: Mode = 'lucia'
let cues: Cue[] = []
const caption = $('#caption')
let panel: HTMLElement | undefined,
  selected = 0
let timer: number,
  seeking = false,
  music: File | undefined,
  voice: File | undefined
let loadingDemo = false,
  luciaVoice = false, // as falas da Lúcia ocupam a faixa de voz
  request = 0,
  fileKind: Kind = 'music'
let scene: Hologram
let animation = 0,
  last = 0
let pointer: { id: number; x: number; y: number; moved: boolean } | undefined

function notice(message: string, timeout = 5500) {
  clearTimeout(timer)
  const el = $('#notice')
  el.hidden = false
  el.textContent = message
  if (timeout) timer = window.setTimeout(() => (el.hidden = true), timeout)
}
function toggle(id?: string) {
  const next = id ? document.getElementById(id) : null
  if (panel) panel.hidden = true
  panel = next && next !== panel ? next : undefined
  if (panel) panel.hidden = false
  all('[aria-controls]').forEach((el) =>
    el.setAttribute('aria-expanded', String(panel?.id === el.getAttribute('aria-controls'))),
  )
}
function clean(value: boolean) {
  toggle()
  document.body.classList.toggle('clean', value)
  $('header').inert = value
  $('main').inert = value
  $('#notice').hidden = true
}
function isClean() {
  return document.body.classList.contains('clean')
}
function fullIcon() {
  const full = !!document.fullscreenElement
  const btn = $('#full')
  btn.innerHTML = icon(full ? 'restore' : 'full')
  btn.ariaLabel = full ? 'Sair da tela cheia' : 'Tela cheia'
  btn.title = btn.ariaLabel + ' (F)'
}
async function fullscreen() {
  if (document.fullscreenElement) {
    await document.exitFullscreen()
    return
  }
  try {
    if (document.fullscreenEnabled) await document.documentElement.requestFullscreen()
    clean(true)
  } catch {
    clean(true)
  }
}
document.addEventListener(
  'fullscreenchange',
  () => {
    if (!document.fullscreenElement) clean(false)
    fullIcon()
  },
  options,
)
function stamp(time: number) {
  return Math.floor(time / 60) + ':' + String(Math.floor(time % 60)).padStart(2, '0')
}
function slider(el: HTMLInputElement) {
  el.style.setProperty('--position', (100 * (+el.value - +el.min)) / (+el.max - +el.min) + '%')
}
function progress() {
  const t = seeking ? +seek.value : audio.currentTime
  if (!seeking) {
    seek.value = String(t)
    slider(seek)
  }
  const clock = $('#clock')
  if (clock.textContent !== stamp(t)) clock.textContent = stamp(t)
}
function refresh() {
  const live = mode === 'mic'
  const loading = loadingDemo || audio.loading
  const waiting = live && loading
  play.disabled = loading && !waiting
  const label = waiting
    ? 'Cancelar'
    : audio.playing
      ? live
        ? 'Parar microfone'
        : 'Pausar'
      : loading
        ? 'Analisando áudio'
        : live
          ? 'Iniciar microfone'
          : 'Reproduzir'
  play.title = label + ' (Espaço)'
  play.ariaLabel = label
  play.innerHTML = icon(
    waiting ? 'stop' : loading ? 'wait' : !audio.playing ? 'play' : live ? 'stop' : 'pause',
  )
  $('#source span').textContent = names[mode]
  $('#source i').innerHTML = icon(mode === 'demo' ? 'wave' : mode === 'lucia' ? 'spark' : mode)
  $('#source').ariaLabel = 'Fonte de áudio, ' + names[mode]
  $('#timeline').hidden = live || (!audio.playing && !audio.currentTime)
  seek.max = String(audio.duration || 1)
  $('#duration').textContent = stamp(audio.duration)
  progress()
  $('#explain').textContent = hints[mode]
  for (const button of all('[data-mode]'))
    button.setAttribute('aria-pressed', String(button.dataset.mode === mode))
  for (const button of all('[data-file]')) {
    const kind = button.dataset.file as Kind
    const file = kind === 'music' ? music : voice
    const label = file?.name || (kind === 'music' ? 'Abrir música' : 'Abrir arquivo de voz')
    button.hidden = kind !== mode && mode !== 'mix'
    button.querySelector('span')!.textContent = label
    button.title = file ? 'Trocar ' + label : label
  }
}
function choose(kind: Kind) {
  fileKind = kind
  upload.value = ''
  upload.click()
}
async function setMode(next: Mode) {
  const previous = mode
  if (next === previous && (loadingDemo || audio.loading)) return
  const id = ++request
  mode = next
  loadingDemo = false
  audio.setSource(next === 'demo' ? 'music' : next === 'lucia' ? 'voice' : next)
  if (next === 'demo' || next === 'mic' || next === 'lucia') toggle()
  $('#notice').hidden = true
  if (next !== previous) audio.stop()
  if (next === 'demo' && (previous !== 'demo' || !audio.has('music'))) {
    loadingDemo = true
    refresh()
    try {
      const response = await fetch(import.meta.env.BASE_URL + 'pulso.mp3', { signal: events.signal })
      if (!response.ok) throw Error()
      const data = await response.blob()
      if (id !== request) return
      const ok = await audio.load('music', new File([data], 'Pulso.mp3', { type: 'audio/mpeg' }))
      if (id === request && !ok) mode = 'music'
    } catch {
      if (id === request) {
        mode = 'music'
        notice('A demonstração não carregou. Abra uma música do seu dispositivo.')
      }
    } finally {
      if (id === request) loadingDemo = false
    }
  } else if (next === 'lucia' && (!luciaVoice || !audio.has('voice'))) {
    // As falas gravadas da Lúcia ocupam a faixa de voz. O arquivo de voz da pessoa volta em Voz da IA ou Mix.
    loadingDemo = true
    refresh()
    try {
      const lucia = await script(events.signal)
      if (id !== request) return
      const ok = await audio.load('voice', lucia.file)
      if (id === request) {
        if (ok) cues = lucia.cues
        else mode = 'voice'
      }
      if (ok) luciaVoice = true
    } catch {
      if (id === request) {
        mode = 'voice'
        notice('As falas da Lúcia não carregaram. Abra um arquivo de voz.')
      }
    } finally {
      if (id === request) loadingDemo = false
    }
  } else if ((next === 'music' || next === 'mix') && music && previous !== 'music' && previous !== 'mix') {
    await audio.load('music', music)
  }
  if ((next === 'voice' || next === 'mix') && voice && luciaVoice && id === request) {
    if (await audio.load('voice', voice)) luciaVoice = false
  }
  refresh()
  if (next === 'mic' && !audio.loading && !audio.playing) await audio.play()
}
function togglePlay() {
  if (mode === 'mic' && (audio.playing || audio.loading)) {
    audio.stop()
    return
  }
  if (audio.playing) {
    audio.pause()
    return
  }
  if (audio.loading || loadingDemo) return
  if (mode === 'mix' && (!music || !voice)) {
    if (panel?.id !== 'sources') toggle('sources')
    notice('Escolha uma música e um arquivo de voz.')
    return
  }
  if ((mode === 'voice' && !voice) || (mode === 'music' && !music)) {
    choose(mode)
    return
  }
  toggle()
  void audio.play()
}
function setCamera(index: number) {
  selected = index
  const name = scene.orbit ? 'Órbita' : views[index]?.[0] || 'Livre'
  $('#view span').textContent = name
  $('#view').ariaLabel = 'Ângulo da câmera, ' + name
  $('#orbit').setAttribute('aria-pressed', String(scene.orbit))
  all('[data-index]').forEach((btn, i) => btn.setAttribute('aria-pressed', String(i === index)))
}
function settings() {
  const gain = $<HTMLInputElement>('#gain'),
    sync = $<HTMLInputElement>('#sync'),
    life = $<HTMLInputElement>('#life')
  slider(gain)
  slider(sync)
  slider(life)
  audio.sensitivity = Number(gain.value) / 100
  audio.offset = Number(sync.value)
  scene.life = Number(life.value) / 100
  $('#level').textContent = gain.value + '%'
  $('#delay').textContent = (audio.offset > 0 ? '+' : '') + sync.value + ' ms'
  $('#liveliness').textContent = life.value + '%'
}
function reset() {
  reduced.checked = reducedPreference.matches
  $<HTMLInputElement>('#gain').value = '100'
  $<HTMLInputElement>('#sync').value = '0'
  $<HTMLInputElement>('#life').value = '100'
  settings()
}

function setupUI() {
  for (const node of all('[data-icon]'))
    node.insertAdjacentHTML('afterbegin', icon(node.dataset.icon as Icon))
  for (const btn of all('[data-mode]')) {
    btn.insertAdjacentHTML('beforeend', icon('check'))
    btn.addEventListener('click', () => void setMode(btn.dataset.mode as Mode), options)
  }
  for (const btn of all('[data-file]'))
    btn.addEventListener('click', () => choose(btn.dataset.file as Kind), options)
  for (const btn of all('[aria-controls]'))
    btn.addEventListener('click', () => toggle(btn.getAttribute('aria-controls')!), options)
  views.forEach(([name, az, el], index) => {
    const btn = document.createElement('button')
    btn.dataset.index = String(index)
    btn.innerHTML = '<span class="num">0' + (index + 1) + '</span>' + name + icon('check')
    btn.addEventListener(
      'click',
      () => {
        scene.look(az, el, reduced.checked)
        setCamera(index)
        toggle()
      },
      options,
    )
    $('#cameras .choices').append(btn)
  })
  upload.addEventListener(
    'change',
    async () => {
      const file = upload.files?.[0],
        kind = fileKind
      if (!file) return
      const id = ++request
      const ok = await audio.load(kind, file)
      if (id !== request) return
      if (ok) {
        if (kind === 'music') music = file
        else {
          voice = file
          luciaVoice = false
        }
        if (mode !== 'mix' || (music && voice)) toggle()
      }
      refresh()
    },
    options,
  )
  $('#orbit').addEventListener(
    'click',
    () => {
      scene.orbit = !scene.orbit
      setCamera(-1)
      toggle()
    },
    options,
  )
  $('#capture').addEventListener(
    'click',
    async () => {
      toggle()
      const blob = await scene.still()
      if (!blob) {
        notice('Não foi possível salvar a imagem.')
        return
      }
      const link = document.createElement('a')
      link.href = URL.createObjectURL(blob)
      link.download = 'ultron-holo.png'
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 1500)
    },
    options,
  )
  play.addEventListener('click', togglePlay, options)
  $('#stop').addEventListener('click', () => audio.stop(), options)
  seek.addEventListener(
    'input',
    () => {
      seeking = true
      progress()
      slider(seek)
    },
    options,
  )
  seek.addEventListener(
    'change',
    () => {
      seeking = false
      audio.seek(+seek.value)
    },
    options,
  )
  $('#gain').addEventListener('input', settings, options)
  $('#sync').addEventListener('input', settings, options)
  $('#life').addEventListener('input', settings, options)
  $('#reset').addEventListener('click', reset, options)
  reducedPreference.addEventListener('change', () => (reduced.checked = reducedPreference.matches), options)
  $('#full').addEventListener('click', fullscreen, options)
  $('#hide').addEventListener('click', () => clean(true), options)
  document.addEventListener(
    'pointerdown',
    (ev) => {
      if (panel && !(ev.target as Element).closest('main')) toggle()
    },
    options,
  )
  document.addEventListener(
    'keydown',
    (ev) => {
      if (ev.ctrlKey || ev.altKey || ev.metaKey || ev.repeat) return
      if (ev.key === 'Escape') {
        if (panel) {
          const b = $('[aria-expanded=true]')
          toggle()
          b?.focus()
        } else clean(false)
      }
      if (ev.key.toLowerCase() === 'h') clean(!isClean())
      if (ev.key.toLowerCase() === 'f') void fullscreen()
      if (
        ev.code === 'Space' &&
        !(
          ev.target instanceof HTMLInputElement ||
          (ev.target instanceof HTMLButtonElement && ev.target.matches(':focus-visible'))
        )
      ) {
        ev.preventDefault()
        togglePlay()
      }
    },
    options,
  )
  canvas.addEventListener(
    'pointerdown',
    (ev) => {
      if (pointer) return
      toggle()
      pointer = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, moved: false }
      canvas.setPointerCapture(ev.pointerId)
    },
    options,
  )
  canvas.addEventListener(
    'pointermove',
    (ev) => {
      if (!pointer || ev.pointerId !== pointer.id) return
      const dx = ev.clientX - pointer.x,
        dy = ev.clientY - pointer.y
      if (!pointer.moved && Math.hypot(dx, dy) < 3) return
      const k = 4 / Math.min(canvas.clientHeight, canvas.clientWidth)
      scene.drag(dx * k, dy * k)
      if (!pointer.moved || selected !== -1) setCamera(-1)
      pointer = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, moved: true }
    },
    options,
  )
  canvas.addEventListener(
    'pointerup',
    (ev) => {
      if (pointer?.id !== ev.pointerId) return
      if (isClean() && !pointer.moved) clean(false)
      pointer = undefined
    },
    options,
  )
  canvas.addEventListener(
    'lostpointercapture',
    (ev) => {
      if (pointer?.id === ev.pointerId) pointer = undefined
    },
    options,
  )
  setCamera(0)
  reset()
  refresh()
  void setMode('lucia')
}
// Legenda da Lúcia: as palavras aparecem no instante em que ela as diz.
function subtitle() {
  const speaking = mode === 'lucia' && (audio.playing || audio.currentTime > 0)
  const text = speaking ? said(cues, audio.currentTime) : ''
  if (caption.textContent !== text) caption.textContent = text
  caption.classList.toggle('on', !!text)
}
function frame(stamp: number) {
  const time = stamp / 1000
  const dt = last ? time - last : 0
  last = time
  scene.draw(dt, audio.sample(time, reduced.checked), reduced.checked)
  if (audio.playing && !seeking && !$('#timeline').hidden) progress()
  subtitle()
  animation = requestAnimationFrame(frame)
}
function visibility() {
  cancelAnimationFrame(animation)
  last = 0
  if (!document.hidden) animation = requestAnimationFrame(frame)
}
function dispose() {
  cancelAnimationFrame(animation)
  events.abort()
  clearTimeout(timer)
  audio.dispose()
  scene.dispose()
}
if (!canvas.getContext('webgl2', { alpha: false, antialias: false })) {
  $('main').hidden = $('header').hidden = true
  notice(
    'O holograma precisa de WebGL 2. Ative a aceleração gráfica ou abra em um navegador compatível.',
    0,
  )
} else {
  try {
    scene = new Hologram(canvas)
  } catch (error) {
    // Sem esta mensagem, uma falha do WebGL na criação da cena deixava só a tela preta.
    $('main').hidden = $('header').hidden = true
    const reason = error instanceof Error ? error.message : String(error)
    notice('O holograma não iniciou neste navegador: ' + reason, 0)
    throw error
  }
  setupUI()
  visibility()
  window.addEventListener('resize', () => scene.resize(), options)
  document.addEventListener('visibilitychange', visibility, options)
  window.addEventListener(
    'pagehide',
    (ev) => {
      if (ev.persisted) audio.stop()
      else dispose()
    },
    options,
  )
  if (import.meta.hot) import.meta.hot.dispose(dispose)
}
