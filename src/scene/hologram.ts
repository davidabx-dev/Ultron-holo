import {
  AdditiveBlending,
  Camera,
  DataTexture,
  DoubleSide,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  Points,
  Quaternion,
  RedFormat,
  RepeatWrapping,
  Scene,
  ShaderMaterial,
  UnsignedByteType,
  Vector2,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
} from 'three'
import { seed, membrane } from './shape'
import { filaments } from './filaments'
import * as shader from './shaders'
import type { Motion } from '../audio/engine'

export const views = [
  ['Frente', 0, 0],
  ['Direita', 90, 0],
  ['Costas', 180, 0],
  ['Esquerda', -90, 0],
  ['Cima', 0, 90],
  ['Baixo', 0, -90],
  ['Frente direita alta', 45, 28],
  ['Costas esquerda baixa', -135, -24],
] as const

export function angle(az: number, el: number) {
  const a = (az * Math.PI) / 180,
    e = (el * Math.PI) / 180
  const y = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), a)
  return y.multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -e))
}

function noise() {
  const rnd = seed(491)
  const tex = new DataTexture(
    Uint8Array.from({ length: 128 * 128 * 4 }, () => rnd() * 256),
    128,
    128,
  )
  tex.wrapS = tex.wrapT = RepeatWrapping
  tex.generateMipmaps = true
  tex.minFilter = LinearMipmapLinearFilter
  tex.magFilter = LinearFilter
  tex.needsUpdate = true
  return tex
}

// 0,7 s de pulsos da voz, do mais novo (índice 0) ao mais antigo. Os shaders leem pela distância
// ao núcleo, e assim a luz de cada sílaba corre do núcleo até as dobras.
const ECHO = 64,
  ECHO_STEP = 0.7 / ECHO
function echoTexture(data: Uint8Array) {
  const tex = new DataTexture(data, ECHO, 1, RedFormat, UnsignedByteType)
  tex.magFilter = tex.minFilter = LinearFilter
  tex.needsUpdate = true
  return tex
}

// Work in the middle square of the framebuffer. This implements the
// orthographic short-side fit without shading black bars at wide ratios.
const half = 1.105 / 0.76
const quality = [
  { cap: 600, dpr: 1.35, density: 0.5, bloom: 1 },
  { cap: 920, dpr: 1.5, density: 0.72, bloom: 1 },
  { cap: 1200, dpr: 1.5, density: 0.86, bloom: 2 },
  { cap: 1800, dpr: 2, density: 1, bloom: 2 },
]

export class Hologram {
  private gl: WebGLRenderer
  private scene = new Scene()
  private camera = new OrthographicCamera(-half, half, half, -half, 0.1, 9)
  private postCam = new Camera()
  private shade = noise()
  private echo = new Uint8Array(ECHO)
  private echoTex = echoTexture(this.echo)
  private echoTime = 0
  private voiceSlow = 0
  private neon = 0
  private spin = 0
  private paths = filaments()
  private detail = [membrane(1, 240, 100), membrane(0), this.paths.ribbons]
  private coarse = [membrane(1, 120, 50), membrane(0, 160, 72), this.paths.lightRibbons]
  private economical = [membrane(1, 80, 32), membrane(0, 112, 56), this.paths.lightRibbons]
  private uni = {
    uTime: { value: 0 },
    uCore: { value: 0.24 },
    uSwell: { value: 0 },
    uPleat: { value: 0 },
    uSpark: { value: 0 },
    uWave: { value: 2 },
    uWaveGain: { value: 0 },
    uComb: { value: 0 },
    uVoice: { value: 0 },
    uLife: { value: 1 },
    uBreath: { value: 0 },
    uBeat: { value: 0 },
    uHeart: { value: 0 },
    uNeon: { value: 0 },
    uSpin: { value: 0 },
    uPuff: { value: 0 },
    uTwist: { value: 0 },
    uEcho: { value: this.echoTex },
    uDrift: { value: 0 },
    uScale: { value: 1 },
    uNoise: { value: this.shade },
    uTrails: { value: this.paths.texture },
  }
  private buffer: WebGLRenderTarget
  private glow: WebGLRenderTarget
  private halo: WebGLRenderTarget
  private quad = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial())
  private fabric: ShaderMaterial
  private lightFabric: ShaderMaterial
  private blur: ShaderMaterial
  private finish: ShaderMaterial
  private level = 3
  private frames = 0
  private elapsed = 0
  private seconds = 0
  private drift = 0
  private viewWidth = 0
  private viewHeight = 0
  private lost = false
  private events = new AbortController()
  private orbitY = new Vector3(0, 1, 0)
  private axisX = new Vector3(1, 0, 0)
  private delta = new Quaternion()
  private goal: Quaternion | null = null
  orbit = false
  // Quanto a forma se mexe em repouso (painel Ajustes): 0 é o movimento da versão anterior,
  // 1 o padrão e 2 o dobro. A voz e o limite de raio não dependem disso.
  life = 1
  constructor(public canvas: HTMLCanvasElement) {
    const renderer = (this.gl = new WebGLRenderer({
      canvas,
      alpha: false,
      antialias: false,
      powerPreference: 'default',
    }))
    renderer.setClearColor(0, 1)
    const type = renderer.extensions.has('EXT_color_buffer_float') ? HalfFloatType : UnsignedByteType
    const target = () => new WebGLRenderTarget(1, 1, { type, depthBuffer: false, stencilBuffer: false })
    this.buffer = target()
    this.glow = target()
    this.halo = target()
    const material = (vertexShader: string, fragmentShader: string) => {
      const mat = new ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms: this.uni,
        transparent: true,
        side: DoubleSide,
        depthTest: false,
        depthWrite: false,
        blending: AdditiveBlending,
        premultipliedAlpha: true,
      })
      mat.forceSinglePass = true
      return mat
    }
    const fabric = (this.fabric = material(shader.sheetVS, shader.sheetFS))
    this.lightFabric = material(shader.sheetVS, shader.sheetFS)
    this.lightFabric.defines = { SIMPLE_VEIL: 1 }
    this.scene.add(
      new Mesh(this.detail[0], fabric),
      new Mesh(this.detail[1], fabric),
      new Mesh(this.paths.ribbons, material(shader.ribbonVS, shader.ribbonFS)),
      new Points(this.paths.stars, material(shader.starsVS, shader.starsFS)),
      new Mesh(new PlaneGeometry(2, 2), material(shader.coreVS, shader.coreFS)),
    )
    this.scene.children.forEach((m, i) => {
      m.frustumCulled = false
      m.renderOrder = i
    })
    this.quad.frustumCulled = false
    this.quad.material.dispose()
    const post = { vertexShader: shader.quadVS, depthWrite: false, depthTest: false }
    this.blur = new ShaderMaterial({
      ...post,
      fragmentShader: shader.blurFS,
      uniforms: {
        source: { value: this.buffer.texture },
        stepSize: { value: new Vector2() },
        cutoff: { value: 0 },
      },
    })
    this.finish = new ShaderMaterial({
      ...post,
      fragmentShader: shader.finishFS,
      uniforms: {
        source: { value: this.buffer.texture },
        glow: { value: this.glow.texture },
        halo: { value: this.halo.texture },
        bloom: { value: 1 },
      },
    })
    const options = { signal: this.events.signal }
    canvas.addEventListener(
      'webglcontextlost',
      (ev) => {
        ev.preventDefault()
        this.lost = true
      },
      options,
    )
    canvas.addEventListener(
      'webglcontextrestored',
      () => {
        this.lost = false
        this.resize()
      },
      options,
    )
    this.resize()
  }
  resize() {
    this.viewWidth = this.canvas.clientWidth
    this.viewHeight = this.canvas.clientHeight
    const q = quality[this.level]
    const ratio = Math.min(
      window.devicePixelRatio || 1,
      q.dpr,
      q.cap / Math.min(this.viewWidth, this.viewHeight),
    )
    this.gl.setSize(
      Math.max(1, Math.floor(this.viewWidth * ratio)),
      Math.max(1, Math.floor(this.viewHeight * ratio)),
      false,
    )
    this.adjust(Math.min(this.canvas.width, this.canvas.height), q.density)
  }
  private adjust(size: number, density: number) {
    // Reduce tessellation on slower devices, keeping both surfaces and their shared contours.
    const low = density <= 0.5
    const geometry = low ? this.economical : density < 0.8 ? this.coarse : this.detail
    for (let i = 0; i < 2; i++)
      (this.scene.children[i] as Mesh).material = low ? this.lightFabric : this.fabric
    for (let i = 0; i < 3; i++) (this.scene.children[i] as Mesh).geometry = geometry[i]
    this.buffer.setSize(size, size)
    this.glow.setSize(Math.ceil(size / 3), Math.ceil(size / 3))
    this.halo.setSize(Math.ceil(size / 7), Math.ceil(size / 7))
    this.paths.stars.setDrawRange(0, Math.floor(this.paths.stars.attributes.position.count * density))
    this.uni.uScale.value = size / 1000
  }
  look(azimuth: number, elevation: number, instant = false) {
    this.orbit = false
    this.goal = angle(azimuth, elevation)
    if (instant) {
      this.camera.quaternion.copy(this.goal)
      this.goal = null
    }
  }
  drag(dx: number, dy: number) {
    this.goal = null
    this.orbit = false
    const q = this.camera.quaternion
    q.premultiply(this.delta.setFromAxisAngle(this.orbitY, -dx))
    q.multiply(this.delta.setFromAxisAngle(this.axisX, -dy))
  }
  private adapt(dt: number) {
    if (dt <= 0) return
    dt = Math.min(dt, 0.5)
    this.frames++
    this.elapsed += dt
    if (this.elapsed < 3.5) return
    const fps = this.frames / this.elapsed
    const next =
      fps < 28
        ? Math.max(0, this.level - 1)
        : fps > 54 && this.elapsed > 11
          ? Math.min(3, this.level + 1)
          : this.level
    if (next !== this.level || fps < 54 || this.elapsed > 11) {
      this.frames = this.elapsed = 0
      if (next !== this.level) {
        this.level = next
        this.resize()
      }
    }
  }
  draw(dt: number, motion: Motion, reduced: boolean, adaptive = true) {
    if (this.lost) return
    if (adaptive) this.adapt(dt)
    dt = Math.min(0.15, dt)
    if (this.goal) {
      const q = this.camera.quaternion
      q.slerp(this.goal, reduced ? 1 : 1 - Math.exp(-dt * 7.5))
      if (q.angleTo(this.goal) < 0.0004) {
        q.copy(this.goal)
        this.goal = null
      }
    } else if (this.orbit) {
      this.camera.quaternion.premultiply(
        this.delta.setFromAxisAngle(this.orbitY, dt * (reduced ? 0.055 : 0.21)),
      )
    }
    const u = this.uni
    const lively = Math.min(2, Math.max(0, this.life || 0))
    const life = (reduced ? 0.25 : 1) * lively
    const voice = Math.min(1, Math.max(0, motion.voice)) * (reduced ? 0.3 : 1)
    this.seconds += dt * (reduced ? 0.18 : 1 + 0.3 * lively)
    this.drift += dt * ((reduced ? 0.16 : 1 + 0.5 * lively) + 1.72 * motion.spark)
    u.uTime.value = this.seconds
    u.uDrift.value = this.drift
    // A fala fica quase no máximo o tempo todo; o que marca cada sílaba é a subida da voz.
    // A subida vira um pulso de luz que sai do núcleo e corre pelos fios.
    const rise = voice - this.voiceSlow
    this.voiceSlow += (voice - this.voiceSlow) * (dt === 0 ? 1 : 1 - Math.exp(-dt / 0.12))
    // Com música, cada bumbo também manda um pulso pelos mesmos fios, como o coração bombeando.
    const syllable = dt === 0 ? 0.35 * voice : Math.min(1, 2.4 * Math.max(0, rise - 0.02) + 0.12 * voice)
    this.listen(dt, Math.max(syllable, 0.9 * Math.min(1, motion.pump)))
    // Repouso vivo: respiração lenta e um batimento duplo que sai do núcleo. Os dois cedem à voz e ao grave.
    const beat = this.seconds % 3.4
    const calm = Math.max(0, 1 - 1.6 * voice - 1.2 * motion.bass)
    u.uLife.value = life
    // Só encolhe (0 a 2,2%) e volta: respirar não empurra a borda para fora.
    u.uBreath.value = life * 0.011 * (1 - Math.cos((this.seconds * 2 * Math.PI) / 5.2))
    u.uBeat.value = beat / 0.8
    u.uHeart.value = life * 0.2 * calm
    const thump = Math.exp(-((beat / 0.07) ** 2)) + 0.6 * Math.exp(-(((beat - 0.36) / 0.07) ** 2))
    u.uCore.value = motion.core + life * 0.07 * calm * thump
    u.uSwell.value = motion.swell
    u.uPleat.value = motion.pleat
    u.uWave.value = motion.wave
    u.uWaveGain.value = motion.waveGain
    u.uSpark.value = motion.spark
    u.uComb.value = motion.comb
    u.uVoice.value = voice
    // Anel de neon em volta do núcleo: acende com a voz e apaga devagar; dois trechos mais fortes
    // circulam, mais rápido quanto mais forte a voz. Em repouso fica só um traço fraco girando devagar.
    this.neon += (voice - this.neon) * (dt === 0 ? 1 : 1 - Math.exp(-dt / (voice > this.neon ? 0.05 : 0.45)))
    this.spin += dt * (reduced ? 0.3 : 0.5 + 5 * this.neon)
    u.uNeon.value = 0.08 + 0.92 * this.neon
    u.uSpin.value = this.spin % (2 * Math.PI)
    // A onda de luz da voz também incha algumas áreas do miolo por onde passa.
    u.uPuff.value = reduced ? 0.04 : 0.14
    u.uTwist.value = motion.twist
    this.render(quality[this.level].bloom)
  }
  // Guarda os pulsos em passos fixos de tempo, do mais novo para o mais antigo. Sem tempo (foto ou
  // vista instantânea), um brilho fraco proporcional à voz preenche tudo.
  private listen(dt: number, pulse: number) {
    const value = Math.round(255 * pulse)
    const echo = this.echo
    if (dt <= 0) echo.fill(value)
    else {
      this.echoTime += dt
      const steps = Math.min(ECHO, Math.floor(this.echoTime / ECHO_STEP))
      if (steps > 0) {
        this.echoTime -= steps * ECHO_STEP
        const older = echo[0]
        echo.copyWithin(steps, 0, ECHO - steps)
        for (let i = 0; i < steps; i++) echo[i] = Math.round(value + ((older - value) * i) / steps)
      }
    }
    this.echoTex.needsUpdate = true
  }
  private render(bloom: number) {
    const { gl, quad, blur, buffer, glow, halo, finish, camera } = this
    const w = this.canvas.width,
      h = this.canvas.height,
      s = Math.min(w, h)
    camera.position.set(0, 0, 4).applyQuaternion(camera.quaternion)
    gl.setRenderTarget(buffer)
    gl.render(this.scene, camera)
    if (bloom > 0) {
      quad.material = blur
      blur.uniforms.cutoff.value = 0.38
      blur.uniforms.source.value = buffer.texture
      blur.uniforms.stepSize.value.setScalar(1.26 / s)
      gl.setRenderTarget(glow)
      gl.render(quad, this.postCam)
      if (bloom > 1) {
        blur.uniforms.cutoff.value = 0
        blur.uniforms.source.value = glow.texture
        blur.uniforms.stepSize.value.setScalar(4.4 / s)
        gl.setRenderTarget(halo)
        gl.render(quad, this.postCam)
      }
    }
    gl.setRenderTarget(null)
    gl.setViewport(Math.floor((w - s) / 2), Math.floor((h - s) / 2), s, s)
    quad.material = finish
    finish.uniforms.bloom.value = +!!bloom
    finish.uniforms.halo.value = bloom === 2 ? halo.texture : glow.texture
    gl.render(quad, this.postCam)
  }
  async still() {
    const size = Math.min(
      3072,
      this.gl.capabilities.maxTextureSize,
      this.gl.getContext().getParameter(this.gl.getContext().MAX_RENDERBUFFER_SIZE),
    )
    if (this.lost) return null
    this.gl.setSize(size, size, false)
    this.adjust(size, 1)
    this.render(2)
    const blob = new Promise<Blob | null>((resolve) => this.canvas.toBlob(resolve, 'image/png'))
    this.resize()
    this.render(quality[this.level].bloom)
    return blob
  }
  dispose() {
    this.events.abort()
    const materials = new Set([this.fabric, this.lightFabric])
    const geometries = new Set([...this.detail, ...this.coarse, ...this.economical])
    for (const obj of this.scene.children) {
      const mesh = obj as Mesh<PlaneGeometry, ShaderMaterial>
      materials.add(mesh.material)
      geometries.add(mesh.geometry)
    }
    for (const m of materials) m.dispose()
    for (const g of geometries) g.dispose()
    this.shade.dispose()
    this.echoTex.dispose()
    this.paths.texture.dispose()
    this.quad.geometry.dispose()
    this.blur.dispose()
    this.finish.dispose()
    this.buffer.dispose()
    this.glow.dispose()
    this.halo.dispose()
    this.gl.dispose()
  }
}
