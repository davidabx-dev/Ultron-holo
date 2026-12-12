// Histograma deslizante em dBFS, com custo independente da duração da faixa.
export class Levels {
  private bins = new Uint16Array(121)
  private history: Uint8Array
  private index = 0
  private count = 0

  constructor(length: number) {
    this.history = new Uint8Array(length)
  }

  add(db: number) {
    const value = Math.round(Math.max(0, Math.min(120, db + 120)))
    if (this.count === this.history.length) this.bins[this.history[this.index]]--
    else this.count++
    this.bins[value]++
    this.history[this.index] = value
    this.index = (this.index + 1) % this.history.length
  }

  percentile(p: number) {
    let remaining = Math.floor((this.count - 1) * p)
    for (let i = 0; i < this.bins.length; i++) {
      remaining -= this.bins[i]
      if (remaining < 0) return i - 120
    }
    return -120
  }
}

// FFT radix-2 com janela e fatores de rotação calculados uma vez por arquivo.
// Uma mesma área de trabalho atende todos os saltos no Worker.
class FFT {
  readonly size: number
  private re: Float32Array
  private im: Float32Array
  private win: Float32Array
  private rev: Uint32Array
  private cos: Float32Array
  private sin: Float32Array

  constructor(rate: number) {
    const n = (this.size = 2 ** Math.round(Math.log2(rate * 0.045)))
    this.re = new Float32Array(n)
    this.im = new Float32Array(n)
    this.win = new Float32Array(n)
    this.rev = new Uint32Array(n)
    this.cos = new Float32Array(n / 2)
    this.sin = new Float32Array(n / 2)
    for (let i = 0; i < n; i++) {
      const angle = (2 * Math.PI * i) / n
      // Hann periódica, normalizada para amplitude unitária no centro do bin.
      this.win[i] = (2 - 2 * Math.cos(angle)) / n
      this.rev[i] = (this.rev[i >> 1] >> 1) | ((i & 1) * (n >> 1))
      if (i < n / 2) {
        this.cos[i] = Math.cos(angle)
        this.sin[i] = -Math.sin(angle)
      }
    }
  }

  power(pcm: Float32Array, center: number) {
    const { size: n, win, rev, re, im, cos, sin } = this
    const start = center - n / 2
    im.fill(0)
    for (let i = 0; i < n; i++) re[rev[i]] = win[i] * (pcm[start + i] ?? 0)
    for (let half = 1; half < n; half *= 2) {
      const stride = n / (half * 2)
      for (let i = 0; i < n; i += half * 2) {
        for (let k = 0; k < half; k++) {
          const a = i + k,
            b = a + half
          const c = cos[k * stride],
            s = sin[k * stride]
          const x = c * re[b] - s * im[b],
            y = c * im[b] + s * re[b]
          re[b] = re[a] - x
          im[b] = im[a] - y
          re[a] += x
          im[a] += y
        }
      }
    }
    for (let i = 1; i < n / 2; i++) re[i] = re[i] ** 2 + im[i] ** 2
    return re
  }
}

const bounds = [30, 85, 180, 500, 2000, 5000, 14000]
const floor = [-62, -62, -65, -68, -72, -76]
const reference = [-24, -24, -28, -34, -38, -43]

export class Spectrum {
  readonly bands = new Float32Array(6)
  private fft: FFT
  private edges: number[]
  private previous: Float32Array
  private levels = floor.map(() => new Levels(800))
  lowFlux = 0
  flux = 0
  subPower = 0
  lowPower = 0
  highPower = 0

  constructor(rate: number) {
    this.fft = new FFT(rate)
    const n = this.fft.size
    this.edges = bounds.map((hz) => Math.min(n / 2, Math.max(1, Math.ceil((hz * n) / rate))))
    this.previous = new Float32Array(n / 2)
  }

  read(pcm: Float32Array, center: number) {
    const power = this.fft.power(pcm, center)
    const { edges, previous, bands, levels } = this
    this.lowFlux = this.flux = this.lowPower = this.highPower = 0
    for (let b = 0; b < bands.length; b++) {
      let sum = 0,
        change = 0
      for (let bin = edges[b]; bin < edges[b + 1]; bin++) {
        sum += power[bin]
        const log = Math.log1p(80 * Math.sqrt(power[bin]))
        change += Math.max(0, log - previous[bin])
        previous[bin] = log
      }
      this.flux += change
      if (b === 0) this.subPower = sum
      if (b < 2) {
        this.lowFlux += change
        this.lowPower += sum
      } else this.highPower += sum

      const count = Math.max(1, edges[b + 1] - edges[b])
      const db = 10 * Math.log10(sum / count + 1e-12)
      if (db > floor[b]) levels[b].add(db)
      const high = Math.max(reference[b], levels[b].percentile(0.94))
      bands[b] = Math.max(0, Math.min(1, (db - floor[b]) / (high - floor[b])))
    }
    this.lowFlux /= Math.max(1, edges[2] - edges[0])
    this.flux /= Math.max(1, edges[6] - edges[0])
  }
}
