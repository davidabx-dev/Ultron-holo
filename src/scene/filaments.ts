import {
  Vector3 as V,
  BufferGeometry,
  BufferAttribute,
  DataTexture,
  RGBAFormat,
  FloatType,
  NearestFilter,
} from 'three'
import { seed, surface, spline, TAU, nucleus, bell } from './shape'

// Rest points are shared by stream ribbons, their junctions and the
// continuously advected particles (one scan line per path in the texture).
const { sin, cos, pow, floor } = Math
const length = 96
export function filaments() {
  const rand = seed(1003)
  const jitter = () => rand() + rand() + rand() - 1.5
  const deviation = (d: number) => new V(jitter() * d, jitter() * d, jitter() * d)
  const vertex: number[] = [],
    tangent: number[] = [],
    meta: number[] = [],
    index: number[] = [],
    lightIndex: number[] = []
  const dust: number[] = [],
    data: number[] = [],
    trails: number[] = []
  const point = (p: V, light: number, size: number, d: number, outer = 0) => {
    dust.push(p.x, p.y, p.z)
    data.push(light, size, d, outer)
  }
  function thread(path: V[], light: number, width: number, start = 0, end = 1, outer = false, fade = true) {
    const phi = rand() * TAU
    const t = new V()
    for (let i = 0; i < path.length; i++) {
      const p = path[i],
        n = path.length - 1,
        f = i / n,
        id = vertex.length / 3
      t.subVectors(path[Math.min(i + 1, n)], path[Math.max(i - 1, 0)]).normalize()
      const taper = fade ? pow(sin(f * Math.PI), 0.65) : 1
      const gain = light * taper * (0.78 + 0.26 * sin(f * 19 + phi) + 0.16 * jitter())
      const d = start + (end - start) * f
      vertex.push(p.x, p.y, p.z, p.x, p.y, p.z)
      tangent.push(t.x, t.y, t.z, t.x, t.y, t.z)
      for (const side of [-1, 1]) meta.push(width * side, gain, d, +outer)
      if (i < n) index.push(id, id + 1, id + 2, id + 2, id + 1, id + 3)
      if (i < n && i % 2 === 0) {
        const next = id + (i + 1 < n ? 4 : 2)
        lightIndex.push(id, id + 1, next, next, id + 1, next + 1)
      }
    }
  }
  // Midpoint displacement per level produces a continuous branching path.
  function fork(a: V, b: V, roughness: number, depth: number) {
    const path = [a, b]
    for (let level = 0; level < depth; level++) {
      for (let i = path.length - 1; i > 0; i--) {
        const c = path[i].clone().lerp(path[i - 1], 0.5)
        path.splice(i, 0, c.add(deviation(roughness)))
      }
      roughness *= 0.49
    }
    return path
  }
  // Radial nerves with smaller ramifications that terminate on the folds.
  for (let i = 0; i < 64; i++) {
    const u = rand(),
      v = 0.13 + 0.44 * rand(),
      d0 = rand() * 0.034
    const a = nucleus.clone().add(deviation(d0))
    const path = fork(a, surface(u, v), 0.086, 6)
    const force = pow(rand(), 4)
    thread(path, 0.083 + force * 1.92, 0.38 + force * 0.35, d0, 1, false, false)
    for (let j = 0; j < 7; j++) {
      const k = floor(3 + rand() * 56)
      const tip = surface(u + jitter() * 0.102, 0.15 + rand() * 0.51)
      const branch = fork(path[k], tip, 0.075, 4)
      thread(branch, 0.042 + rand() * 0.19 + force * 0.2, 0.65, k / 64, 1)
      point(path[k], 0.12 + rand() ** 4 * 5, 1 + rand() * 3, k / 64)
      if (j < 4) {
        thread(
          fork(branch[6], surface(u + jitter() * 0.15, 0.16 + rand() * 0.26), 0.088, 4),
          0.056,
          0.52,
          k / 64,
          1,
        )
      }
    }
    for (let j = 0; j < 26; j++) {
      const k = floor(rand() * 64)
      point(path[k].clone().add(deviation(0.024)), 0.035 + rand() ** 9 * 2, 1 + rand() * 2.4, k / 64)
    }
  }
  // Luminous folded hems with tapering splits. Distribute tiny pinpoints
  // over the same surface, preserving the gaps between the pleats.
  for (let i = 0; i < 245; i++) {
    const u = rand(),
      v = i < 16 ? (i % 2 ? 2 / 7 : 4 / 7) : 0.14 + 0.65 * rand()
    const span = i < 16 ? 0.16 + rand() * 0.42 : 0.018 + rand() * 0.17
    const slant = jitter() * (i < 16 ? 0.066 : 0.25)
    const phi = TAU * rand(),
      layer = +(rand() < 0.3)
    const n = Math.ceil(15 + span * 410)
    const arc = []
    for (let j = 0; j <= n; j++) {
      const t = j / n
      const p = surface(
        u + span * t,
        Math.max(0.02, Math.min(0.98, v + slant * t + 0.011 * sin(t * 8 + phi))),
        layer,
      )
      arc.push(p)
      if (rand() < 0.39) point(p, 0.07 + rand() ** 5 * 2, 1 + rand() * 2.4, 0.85)
    }
    thread(arc, i < 16 ? 0.6 + rand() * 1.1 : 0.12 + rand() ** 3 * 1.3, i < 16 ? 1.25 : 0.69, 0.85, 1)
  }
  for (let i = 0; i < 154; i++) {
    const u = rand() * 0.43
    const p = surface(u, 2 / 7 + 0.009 * jitter())
    const extent = 0.028 + rand() * 0.1 + 0.13 * bell((u - 0.195) / 0.042)
    const q = p.clone().add(new V(-extent * 0.25, -extent, -0.025))
    const path = Array.from({ length: 14 }, (_, i) => {
      const t = i / 13
      return p
        .clone()
        .lerp(q, t)
        .add(new V(0.014 * sin(t * 3), 0, 0.018 * sin(t * 4)))
    })
    thread(path, 0.19 + rand() * 1.4, 0.68, 1, 0.68)
  }
  // Broken peripheral currents, each bent into depth. Dense incoming arc
  // behind the crest, scattered lower wake turning out towards the viewer.
  const arcs = [
    {
      n: 37,
      spread: 0.147,
      light: 1,
      nodes: [
        [-0.99, -0.095, -0.076],
        [-0.918, 0.21, -0.2],
        [-0.722, 0.434, -0.315],
        [-0.546, 0.564, -0.35],
        [-0.296, 0.706, -0.27],
        [-0.216, 0.724, -0.11],
      ],
    },
    {
      n: 20,
      spread: 0.07,
      light: 0.7,
      nodes: [
        [-0.943, 0.187, -0.074],
        [-0.776, 0.47, -0.178],
        [-0.627, 0.689, -0.195],
        [-0.304, 0.817, -0.19],
        [0.076, 0.846, -0.16],
        [0.42, 0.785, 0.034],
        [0.762, 0.543, 0.13],
      ],
    },
    {
      n: 14,
      spread: 0.056,
      light: 0.72,
      nodes: [
        [-0.503, 0.708, -0.34],
        [-0.216, 0.804, -0.212],
        [0.152, 0.866, -0.11],
        [0.357, 0.831, -0.046],
        [0.536, 0.721, 0.046],
        [0.804, 0.546, -0.032],
      ],
    },
    {
      n: 11,
      spread: 0.059,
      light: 0.48,
      nodes: [
        [-0.94, 0.03, 0.111],
        [-0.924, -0.312, 0.096],
        [-0.742, -0.527, 0.014],
        [-0.639, -0.634, -0.131],
        [-0.438, -0.76, -0.25],
        [-0.141, -0.818, -0.354],
      ],
    },
    {
      n: 10,
      spread: 0.05,
      light: 0.42,
      nodes: [
        [-0.657, -0.452, -0.215],
        [-0.427, -0.653, -0.308],
        [-0.125, -0.733, -0.348],
        [0.082, -0.746, -0.32],
        [0.287, -0.675, -0.103],
      ],
    },
    {
      n: 19,
      spread: 0.081,
      light: 0.85,
      nodes: [
        [0.212, -0.576, 0.156],
        [0.397, -0.463, 0.24],
        [0.563, -0.419, 0.29],
        [0.708, -0.426, 0.223],
        [0.811, -0.494, 0.176],
        [0.932, -0.561, 0.117],
      ],
    },
    {
      n: 12,
      spread: 0.065,
      light: 0.64,
      nodes: [
        [0.257, -0.739, 0.158],
        [0.417, -0.589, 0.264],
        [0.575, -0.413, 0.353],
        [0.765, -0.324, 0.349],
        [0.915, -0.246, 0.121],
      ],
    },
    {
      n: 9,
      spread: 0.054,
      light: 0.45,
      nodes: [
        [0.398, -0.729, 0.338],
        [0.642, -0.63, 0.295],
        [0.751, -0.527, 0.184],
        [0.73, -0.363, 0.139],
        [0.544, -0.232, 0.202],
      ],
    },
  ]
  const count = arcs.reduce((s, a) => s + a.n, 0)
  for (const arc of arcs)
    for (let j = 0; j < arc.n; j++) {
      const curve = spline(arc.nodes.map((v) => new V(...v).add(deviation(arc.spread)).toArray()))
      const phi = rand() * TAU,
        x0 = rand() * 0.39,
        span = 0.51 + rand() * 0.5 - x0
      const path = []
      const strength = (arc.nodes[0][0] > 0.1 ? 0.58 : 1) * arc.light * (0.12 + rand() ** 2 * 2.25)
      for (let i = 0; i < length; i++) {
        const x = i / (length - 1)
        const p = curve.getPoint(x0 + span * x)
        p.x += 0.029 * sin(x * 8 + phi) + 0.008 * cos(x * 33 - phi)
        p.y += 0.016 * sin(x * 13 + phi) + 0.006 * sin(x * 41 + phi) + 0.003 * jitter()
        p.z += 0.021 * cos(x * 22 + phi)
        const radius = p.length()
        if (radius > 0.965) p.multiplyScalar((0.965 + 0.041 * Math.tanh((radius - 0.965) / 0.1)) / radius)
        const cluster = 0.44 + 0.28 * sin(x * 21 + phi) + 0.22 * cos(x * 48 + phi)
        path.push(p)
        trails.push(p.x, p.y, p.z, strength * cluster)
        if (i % 12 === 0 && rand() < 0.69) {
          const tip = p.clone().add(deviation(0.12)).clampLength(0, 1.005)
          thread(fork(p, tip, 0.032, 3), 0.042 * strength, 0.72, 1, 1, true)
        }
      }
      thread(path, 0.21 * strength, 0.69, 1, 1, true)
    }
  // Frayed filaments carried beyond the denser lower plume.
  for (let i = 0; i < 31; i++) {
    const coarse = spline(
      [
        [0.316, -0.445, 0.24],
        [0.493, -0.387, 0.264],
        [0.675, -0.413, 0.241],
        [0.782, -0.487, 0.203],
        [0.856, -0.545, 0.127],
      ].map((v, j) => new V(...v).add(deviation(j === 4 ? 0.044 : 0.059)).toArray()),
    )
    const strand = []
    for (let j = 0; j <= 78; j++) {
      const p = coarse
        .getPoint(j / 78)
        .add(deviation(0.003))
        .clampLength(0, 1.01)
      strand.push(p)
      if (rand() < 0.14) point(p, 0.24 + 2.7 * rand(), 1 + 2.3 * rand(), 1)
    }
    thread(strand, 0.12 + rand() ** 3 * 0.99, 0.77, 1, 1, true)
  }
  const texture = new DataTexture(new Float32Array(trails), length, count, RGBAFormat, FloatType)
  texture.magFilter = texture.minFilter = NearestFilter
  texture.needsUpdate = true
  // Shuffle together the two populations so quality changes thin them evenly.
  const particles = [],
    params = []
  for (let i = 0; i < 17500; i++) {
    const j = floor(rand() * count)
    particles.push(rand(), (j + 0.5) / count, jitter())
    params.push(0.19 + rand() ** 4 * 10, 0.94 + 4.35 * rand() ** 3, rand(), 1)
  }
  while (dust.length) {
    const p: number = 3 * floor(rand() * (particles.length / 3))
    const q = (p / 3) * 4
    particles.push(particles[p], particles[p + 1], particles[p + 2])
    params.push(params[q], params[q + 1], params[q + 2], params[q + 3])
    for (let i = 2; i >= 0; i--) particles[p + i] = dust.pop()!
    for (let i = 3; i >= 0; i--) params[q + i] = data.pop()!
  }
  const ribbons = new BufferGeometry(),
    stars = new BufferGeometry()
  function attr(g: BufferGeometry, name: string, a: number[], n: number) {
    g.setAttribute(name, new BufferAttribute(new Float32Array(a), n))
  }
  attr(ribbons, 'position', vertex, 3)
  attr(ribbons, 'along', tangent, 3)
  attr(ribbons, 'params', meta, 4)
  ribbons.setIndex(index)
  attr(stars, 'position', particles, 3)
  attr(stars, 'params', params, 4)
  const lightRibbons = new BufferGeometry()
  for (const key of ['position', 'along', 'params']) lightRibbons.setAttribute(key, ribbons.attributes[key])
  lightRibbons.setIndex(lightIndex)
  return { ribbons, lightRibbons, stars, texture }
}
