/**
 * Drawing geometry of a conical rocket nozzle in throat radii (rt = 1): a cylindrical chamber
 * with contraction ratio 4, a 30° converging cone, circular-arc throat blends (1.5 rt upstream,
 * 0.4 rt downstream), and a divergent cone at the half-angle α out to r = √ε.
 */

export interface ContourPoint {
  readonly x: number
  readonly r: number
  readonly side: 'converging' | 'diverging'
}

export interface Contour {
  readonly points: readonly ContourPoint[]
  readonly exit: { readonly x: number; readonly r: number }
  /** True when α was drawn steeper than given (the length is then not to scale). */
  readonly notToScale: boolean
}

/** Half-angles below this are drawn at this angle, or the nozzle would run off the page. */
export const DRAW_MIN_ALPHA = 6
const CONTRACTION_RADIUS = 2
const CONVERGING_DEG = 30
const UPSTREAM_ARC = 1.5
const DOWNSTREAM_ARC = 0.4
const CHAMBER_LENGTH = 1.5
const STEPS = 24

const rad = (deg: number) => (deg * Math.PI) / 180

function arcR(radius: number, x: number): number {
  return 1 + radius - Math.sqrt(radius * radius - x * x)
}

export function nozzleContour(eps: number, alphaDeg: number): Contour {
  const notToScale = alphaDeg < DRAW_MIN_ALPHA
  const alpha = rad(Math.max(alphaDeg, DRAW_MIN_ALPHA))
  const conv = rad(CONVERGING_DEG)
  const points: ContourPoint[] = []

  // Converging side: chamber cylinder, cone, then the upstream arc into the throat.
  const arcStartX = -UPSTREAM_ARC * Math.sin(conv)
  const arcStartR = arcR(UPSTREAM_ARC, arcStartX)
  const coneStartX = arcStartX - (CONTRACTION_RADIUS - arcStartR) / Math.tan(conv)
  const chamberStartX = coneStartX - CHAMBER_LENGTH
  points.push({ x: chamberStartX, r: CONTRACTION_RADIUS, side: 'converging' })
  points.push({ x: coneStartX, r: CONTRACTION_RADIUS, side: 'converging' })
  for (let k = 0; k < STEPS; k++) {
    const x = arcStartX * (1 - k / STEPS)
    points.push({ x, r: k === 0 ? arcStartR : arcR(UPSTREAM_ARC, x), side: 'converging' })
  }
  points.push({ x: 0, r: 1, side: 'converging' })

  const re = Math.sqrt(eps)
  if (re <= 1) return { points, exit: { x: 0, r: 1 }, notToScale }

  // Diverging side: the downstream arc, trimmed if the exit comes first, then the cone.
  const blendX = DOWNSTREAM_ARC * Math.sin(alpha)
  const blendR = arcR(DOWNSTREAM_ARC, blendX)
  const arcEndX = re < blendR ? Math.sqrt(DOWNSTREAM_ARC ** 2 - (1 + DOWNSTREAM_ARC - re) ** 2) : blendX
  for (let k = 1; k <= STEPS; k++) {
    const x = (arcEndX * k) / STEPS
    points.push({ x, r: k === STEPS && re < blendR ? re : arcR(DOWNSTREAM_ARC, x), side: 'diverging' })
  }
  if (re > blendR) {
    const length = (re - blendR) / Math.tan(alpha)
    for (let k = 1; k <= STEPS; k++) {
      points.push({ x: blendX + (length * k) / STEPS, r: blendR + ((re - blendR) * k) / STEPS, side: 'diverging' })
    }
  }
  const last = points.at(-1) ?? { x: 0, r: 1 }
  return { points, exit: { x: last.x, r: last.r }, notToScale }
}

/** ε for a lip dragged to radius r, kept within the input range [1, 1000]. */
export function areaRatioFromRadius(r: number): number {
  return Math.min(1000, Math.max(1, r * r))
}

/** x where the divergent wall's area ratio reaches `aAStar` (linear between samples). */
export function shockX(contour: Contour, aAStar: number): number {
  const target = Math.sqrt(aAStar)
  const div = contour.points.filter((p) => p.side === 'diverging')
  let prev: ContourPoint = { x: 0, r: 1, side: 'diverging' }
  for (const p of div) {
    if (p.r >= target) return prev.x + ((target - prev.r) / (p.r - prev.r)) * (p.x - prev.x)
    prev = p
  }
  return contour.exit.x
}
