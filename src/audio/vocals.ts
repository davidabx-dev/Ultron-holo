// Voz dentro da música (cantor, MC, rapper): onde ela está e com que força.
// Portado do detector de canto do projeto AI-particulas, com a mesma calibração.
// A voz quase sempre fica no centro do estéreo e sustenta as vogais; a bateria é curta e muitos
// instrumentos ficam abertos para os lados. Quadros de 20 ms, FFT de ~64 ms a ~16 kHz:
// centro = |M| − |S| (M = (E+D)/2, S = (E−D)/2, as duas numa FFT complexa só), mediana de 7 quadros
// no tempo (a batida some), r = energia do centro sustentado em 250–3800 Hz ÷ energia da mistura e
// tremor = quanto os parciais de 1 a 3,5 kHz andam em 40 ms (vibrato, sílabas).
// Nota = média de 0,5 s de log10(r) + 2 + 2·tremor. Áudio mono fica de fora: sem o estéreo, o
// detector confunde instrumento com voz.

export type Vocals = {
  fps: number
  // atraso do centro da janela: o quadro g descreve o instante g / fps + delay
  delay: number
  // chance de ser voz (0 a 1), média de meio segundo
  chance: Float32Array
  // volume da voz sustentada no centro, quadro a quadro, 1 = trechos fortes da faixa
  level: Float32Array
}

const FPS = 50
const LO = 1.2
const HI = 2.6

// Filtro passa-baixa (janela de Blackman) e redução da taxa por um fator inteiro.
// Já separa centro (M) e lados (S).
function midSide(left: Float32Array, right: Float32Array, factor: number) {
  const taps = 10 * factor + 1
  const half = (taps - 1) / 2
  const cut = 0.42 / factor
  const h = new Float32Array(taps)
  let sum = 0
  for (let i = 0; i < taps; i++) {
    const m = i - half
    const sinc = m === 0 ? 2 * cut : Math.sin(2 * Math.PI * cut * m) / (Math.PI * m)
    const w =
      0.42 - 0.5 * Math.cos((2 * Math.PI * i) / (taps - 1)) + 0.08 * Math.cos((4 * Math.PI * i) / (taps - 1))
    h[i] = sinc * w
    sum += h[i]
  }
  const length = Math.floor(Math.min(left.length, right.length) / factor)
  const mid = new Float32Array(length)
  const side = new Float32Array(length)
  for (let o = 0; o < length; o++) {
    const c = o * factor - half
    let a = 0,
      b = 0
    for (let i = Math.max(0, -c); i < taps && c + i < left.length; i++) {
      const l = left[c + i],
        r = right[c + i]
      a += h[i] * (l + r)
      b += h[i] * (l - r)
    }
    mid[o] = (0.5 * a) / sum
    side[o] = (0.5 * b) / sum
  }
  return { mid, side }
}

function quantile(values: number[], q: number) {
  if (!values.length) return 0
  const sorted = values.slice().sort((a, b) => a - b)
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))]
}

export function analyzeVocals(left: Float32Array, right: Float32Array, rate: number): Vocals | null {
  const factor = Math.max(1, Math.round(rate / 16000))
  const SR = rate / factor
  const { mid: M, side: S } = midSide(left, right, factor)
  let em = 0,
    es = 0
  for (let i = 0; i < M.length; i++) {
    em += M[i] * M[i]
    es += S[i] * S[i]
  }
  // Os dois lados iguais (mono gravado em estéreo): sem o centro não dá para separar a voz.
  if (!(em > 0) || es < 0.002 * em) return null

  const N = 1 << Math.round(Math.log2(0.064 * SR))
  const hop = Math.round(SR / FPS)
  const frames = Math.max(0, Math.floor((M.length - N) / hop))
  if (frames < 30) return null
  const df = SR / N
  const bins = N / 2 + 1
  const k0 = Math.floor(1000 / df)
  const k1 = Math.floor(3500 / df)
  const bw = (k1 - k0) >> 2
  const kb = Math.min(bins, Math.ceil(3800 / df) + 1)
  const win = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1)))
  const re = new Float64Array(N),
    im = new Float64Array(N)
  const cosT = new Float64Array(N >> 1),
    sinT = new Float64Array(N >> 1)
  const rev = new Uint32Array(N)
  for (let i = 0; i < N >> 1; i++) {
    cosT[i] = Math.cos((2 * Math.PI * i) / N)
    sinT[i] = -Math.sin((2 * Math.PI * i) / N)
  }
  for (let i = 0, b = Math.log2(N); i < N; i++) {
    let r = 0
    for (let j = 0; j < b; j++) r |= ((i >> j) & 1) << (b - 1 - j)
    rev[i] = r
  }
  const wv = new Float32Array(bins),
    band = new Uint8Array(bins)
  let kv0 = bins,
    kv1 = 0
  for (let k = 0; k < bins; k++) {
    const f = k * df
    wv[k] = Math.min(1, Math.max(0, (f - 250) / 250)) * Math.min(1, Math.max(0, (3800 - f) / 800))
    band[k] = f > 40 && f < 3800 ? 1 : 0
    if (wv[k] > 0) {
      kv0 = Math.min(kv0, k)
      kv1 = k + 1
    }
  }
  const C = Array.from({ length: 7 }, () => new Float32Array(bins))
  const lg = Array.from({ length: 3 }, () => new Float32Array(k1 - k0))
  const tp = new Float64Array(bw),
    tq = new Float64Array(bw),
    t7 = new Float64Array(7)
  const rows: Float32Array[] = new Array(7)
  const et = new Float32Array(frames),
    ev = new Float32Array(frames)
  const cumA = new Float64Array(frames + 1),
    cumF = new Float64Array(frames + 1),
    cumE = new Float64Array(frames + 1)

  function fft() {
    for (let i = 0; i < N; i++) {
      const j = rev[i]
      if (i < j) {
        let t = re[i]
        re[i] = re[j]
        re[j] = t
        t = im[i]
        im[i] = im[j]
        im[j] = t
      }
    }
    for (let len = 2; len <= N; len <<= 1) {
      const h = len >> 1,
        st = N / len
      for (let i = 0; i < N; i += len)
        for (let j = 0; j < h; j++) {
          const a = i + j,
            b = a + h,
            wr = cosT[j * st],
            wi = sinT[j * st]
          const xr = re[b] * wr - im[b] * wi,
            xi = re[b] * wi + im[b] * wr
          re[b] = re[a] - xr
          im[b] = im[a] - xi
          re[a] += xr
          im[a] += xi
        }
    }
  }
  // Quanto os parciais andaram entre dois quadros (P: 40 ms antes, Q: agora), em bins, em 4 faixas de 1–3,5 kHz.
  function tremor(P: Float32Array, Q: Float32Array) {
    let total = 0,
      weight = 0
    for (let b = 0; b < 4; b++) {
      const u = b * bw
      let mp = 0,
        mq = 0
      for (let i = 0; i < bw; i++) {
        mp += P[u + i]
        mq += Q[u + i]
      }
      mp /= bw
      mq /= bw
      let pp = 0,
        qq = 0
      for (let i = 0; i < bw; i++) {
        const p = P[u + i] - mp,
          q = Q[u + i] - mq
        tp[i] = p
        tq[i] = q
        pp += p * p
        qq += q * q
      }
      const den = Math.sqrt(pp * qq) + 1e-9
      let best = -2,
        shift = 0
      for (let s = -3; s <= 3; s++) {
        let r = 0
        for (let i = Math.max(0, -s), e = bw - Math.max(0, s); i < e; i++) r += tp[i] * tq[i + s]
        if (r > best) {
          best = r
          shift = s
        }
      }
      const cr = best / den
      if (cr > 0.35) {
        total += cr * Math.abs(shift)
        weight += cr
      }
    }
    return weight > 0.7 ? total / weight : 0
  }
  // Mediana de 7 quadros do centro, na faixa da voz: energia da voz sustentada do quadro g.
  function median(g: number, last: number) {
    for (let d = -3; d <= 3; d++) rows[d + 3] = C[Math.min(last, Math.max(0, g + d)) % 7]
    let e = 0
    for (let k = kv0; k < kv1; k++) {
      for (let j = 0; j < 7; j++) {
        const x = rows[j][k]
        let i = j - 1
        while (i >= 0 && t7[i] > x) {
          t7[i + 1] = t7[i]
          i--
        }
        t7[i + 1] = x
      }
      const m = t7[3] * wv[k]
      e += m * m
    }
    ev[g] = e
    cumA[g + 1] = cumA[g] + Math.log10(e / et[g] + 1e-9) + 2
    cumE[g + 1] = cumE[g] + e
  }
  for (let f = 0; f < frames; f++) {
    const a = f * hop
    for (let i = 0; i < N; i++) {
      re[i] = M[a + i] * win[i]
      im[i] = S[a + i] * win[i]
    }
    fft()
    const row = C[f % 7]
    let total = 0
    for (let k = 0; k < kb; k++) {
      // 2·M e 2·S separados da FFT conjunta
      const j = (N - k) & (N - 1),
        ar = re[k],
        ai = im[k],
        cr = re[j],
        ci = im[j]
      const mr = ar + cr,
        mi = ai - ci,
        sr = ai + ci,
        si = cr - ar
      const m2 = 0.25 * (mr * mr + mi * mi),
        s2 = 0.25 * (sr * sr + si * si)
      if (band[k]) total += m2 + s2
      const c = Math.sqrt(m2) - Math.sqrt(s2)
      row[k] = c > 0 ? c : 0
    }
    et[f] = total + 1e-12
    let peak = 0
    for (let k = k0; k < k1; k++) if (row[k] > peak) peak = row[k]
    const log = lg[f % 3],
      gain = 50 / (peak + 1e-9)
    for (let k = k0; k < k1; k++) log[k - k0] = Math.log1p(row[k] * gain)
    cumF[f + 1] = cumF[f] + (f >= 2 ? tremor(lg[(f - 2) % 3], log) : 0)
    if (f >= 3) median(f - 3, f)
  }
  for (let g = Math.max(0, frames - 3); g < frames; g++) median(g, frames - 1)

  const score = (g: number) => {
    const a = Math.max(0, g - 12),
      b = Math.min(frames, g + 13)
    return (cumA[b] - cumA[a] + 2 * (cumF[b] - cumF[a])) / 25
  }
  const smooth = (g: number) => {
    const a = Math.max(0, g - 6),
      b = Math.min(frames, g + 7)
    return Math.sqrt((cumE[b] - cumE[a]) / (b - a))
  }
  // Referência do volume: os trechos com voz mais forte da faixa valem 1.
  const voiced: number[] = [],
    every: number[] = []
  const chance = new Float32Array(frames)
  for (let g = 0; g < frames; g++) {
    const x = smooth(g)
    every.push(x)
    const s = score(g)
    chance[g] = Math.min(1, Math.max(0, (s - LO) / (HI - LO)))
    if (s >= 0.5 * (LO + HI)) voiced.push(x)
  }
  const ref = Math.max(quantile(voiced.length >= 50 ? voiced : every, 0.9), 1e-9)
  const level = new Float32Array(frames)
  for (let g = 0; g < frames; g++) level[g] = Math.sqrt(ev[g]) / ref
  return { fps: FPS, delay: N / (2 * SR), chance, level }
}
