import { CatmullRomCurve3, Vector3 as V, BufferGeometry, BufferAttribute } from 'three'

export const TAU = 2 * Math.PI
export const nucleus = new V(0.028, -0.114, 0.15)
export const wrap = (u: number) => u - Math.floor(u)
export const bell = (x: number) => Math.exp(-x * x)
export function seed(state: number) {
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0
    return state / 4294967296
  }
}
export const spline = (a: number[][], closed = false) =>
  new CatmullRomCurve3(
    a.map((p) => new V(...p)),
    closed,
    'catmullrom',
    0.48,
  )

// Two guiding contours in object space. The first rolls back under the
// front lip. The second folds over the crown and down the far side.
const lip = spline(
  [
    [0.612, -0.09, 0.22],
    [0.544, 0.103, 0.23],
    [0.343, 0.226, 0.21],
    [0.128, 0.405, 0.168],
    [-0.091, 0.354, 0.226],
    [-0.262, 0.34, 0.21],
    [-0.366, 0.196, 0.257],
    [-0.493, 0.062, 0.33],
    [-0.574, -0.131, 0.298],
    [-0.482, -0.316, 0.41],
    [-0.335, -0.454, 0.518],
    [-0.088, -0.501, 0.532],
    [0.082, -0.516, 0.49],
    [0.243, -0.482, 0.372],
    [0.411, -0.429, 0.271],
    [0.554, -0.293, 0.338],
  ],
  true,
)
const crown = spline(
  [
    [0.755, 0.017, -0.028],
    [0.668, 0.226, -0.152],
    [0.48, 0.525, -0.15],
    [0.31, 0.688, -0.205],
    [0.104, 0.753, -0.134],
    [-0.056, 0.51, -0.117],
    [-0.282, 0.411, -0.159],
    [-0.452, 0.329, -0.13],
    [-0.613, -0.027, 0.012],
    [-0.598, -0.18, 0.109],
    [-0.473, -0.439, 0.173],
    [-0.232, -0.548, 0.21],
    [0.008, -0.631, 0.181],
    [0.275, -0.599, 0.092],
    [0.464, -0.503, -0.004],
    [0.621, -0.286, -0.121],
  ],
  true,
)
const far = spline(
  [
    [0.508, 0.034, -0.295],
    [0.26, 0.358, -0.433],
    [0.123, 0.404, -0.394],
    [-0.242, 0.301, -0.336],
    [-0.473, 0.022, -0.323],
    [-0.341, -0.284, -0.32],
    [0.004, -0.483, -0.264],
    [0.335, -0.309, -0.404],
  ],
  true,
)
const { sin, cos, PI } = Math
const ring = new CatmullRomCurve3([], false, 'catmullrom', 0.52)
const front = new V(0.028, -0.114, 0.198),
  seam = new V(-0.042, -0.025, -0.46)

// u encircles the hollow, v runs from the front pole (0) to the back (1).
// Every sweep is periodic and its angular terms vanish at the poles.
export function surface(u: number, v: number, layer = 0) {
  u = wrap(u)
  const a = TAU * u,
    s = sin(v * PI),
    b = v * PI
  const lipPoint = lip.getPoint(u)
  const high = crown.getPoint(wrap(u + 0.02 * sin(2 * a - 1)))
  const back = far.getPoint(wrap(u - 0.045))
  const scoop = front.clone().lerp(lipPoint, 0.58)
  scoop.z -= 0.084 + 0.042 * sin(a * 3)
  const valley = lipPoint.clone().lerp(high, 0.49)
  valley.multiplyScalar(0.925 + 0.085 * sin(5 * a + 2))
  valley.z += 0.053 * sin(a * 6 + 2.5)
  const pinch = new V(back.x * 0.55, back.y * 0.57, -0.414 + 0.054 * sin(a * 4)).lerp(seam, 0.23)
  pinch.y -= 0.45 * pinch.x
  ring.points = [front, scoop, lipPoint, valley, high, back, pinch, seam]
  const p = ring.getPoint(v)
  // Folds on several scales with an off-axis grain, never a polar grid.
  const ph = 5 * a + 4 * b + 1.35 * sin(4 * a - 3 * b) + 0.7 * layer
  const major =
    sin(ph) + 0.64 * sin(9 * a - 3 * b + 1.4 * cos(ph)) + 0.33 * cos(14 * a + 6 * b + 0.7 * sin(5 * a))
  const k = 21 * a + 14 * b + 2.3 * sin(4 * a + 2 * b) + layer * 0.76
  const detail = sin(k) + 0.47 * cos(k * 2 + 3 * b) + 0.36 * sin(33 * a - 25 * b + sin(k))
  const pleat = s ** 0.8 * (0.027 * major + 0.014 * detail + 0.015 * layer)
  const top = bell((u - 0.235) / 0.086)
  p.y += 0.027 * top * bell((v - 0.534) / 0.18) * cos(15 * a + 0.41) * s
  p.x += s * (0.021 * sin(ph - 4 * b) + 0.007 * cos(k + 3 * b)) + pleat * cos(a)
  p.y += s * (0.024 * cos(ph + 0.2) + 0.007 * sin(k + ph)) + pleat * sin(a)
  p.z += s * (0.042 * sin(ph + 1.3) + 0.015 * sin(k - 1) + 0.01 * cos(k + ph)) + pleat * cos(b)
  if (layer) {
    p.x += s * 0.042 * sin(3 * a + 7 * b)
    p.y += s * 0.068 * cos(5 * a + 2 * b + 0.8)
    p.z += s * 0.061 * cos(4 * a - 5 * b) - 0.012
  }
  return p.clampLength(0, 0.877)
}

export function membrane(layer: number, columns = 320, rows = 144) {
  const points = [],
    coords = [],
    indices = []
  for (let i = 0; i < columns; i++) {
    for (let j = 0; j <= rows; j++) {
      const u = i / columns,
        v = j / rows
      const p = surface(u, v, layer)
      points.push(p.x, p.y, p.z)
      coords.push(cos(u * TAU) * sin(PI * v), sin(u * TAU) * sin(PI * v), v, layer)
      if (j < rows) {
        const a = i * (rows + 1) + j,
          b = ((i + 1) % columns) * (rows + 1) + j
        indices.push(a, a + 1, b, b, a + 1, b + 1)
      }
    }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(points), 3))
  g.setAttribute('field', new BufferAttribute(new Float32Array(coords), 4))
  g.setIndex(indices)
  g.computeVertexNormals()
  return g
}
