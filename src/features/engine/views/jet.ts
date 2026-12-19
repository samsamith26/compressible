/**
 * Schematic exhaust plume, in the nozzle drawing's units (throat radii). Not a computed flow field:
 * a shape that follows the textbook pattern for each regime and scales with how far the jet is
 * from ambient pressure.
 *
 * Off-design jets get one continuous shock train. The lip shock runs to the centreline (or to a
 * Mach disk when strong), crosses, meets the jet boundary, reflects there as an expansion fan, and
 * the next shock leaves from that same point. The boundary pinches where the shocks meet it and
 * bulges between them. Cells get shorter and weaker downstream.
 */

import { areaRatio, machFromPP0, pressureRatio, type ChokedNozzle, type FlowPoint } from '@/physics'
import { shockX, type Contour } from './nozzleGeometry'
import type { PlumeKind } from './plume'

export interface JetPoint {
  readonly x: number
  readonly r: number
}

/** One diamond cell of the upper shock train, from one reflection point to the next. */
export interface ShockCell {
  readonly points: readonly JetPoint[]
  /** 1 for the first cell, smaller downstream. */
  readonly strength: number
}

export interface Fan {
  readonly origin: JetPoint
  readonly rays: readonly JetPoint[]
  readonly strength: number
}

export interface Jet {
  readonly kind: PlumeKind
  readonly origin: JetPoint
  /** x where the drawn plume ends. */
  readonly end: number
  /** 0…1, how far the jet starts from ambient pressure (1 in vacuum). */
  readonly strength: number
  /** Radius of the (mean, unrippled) jet boundary at x. */
  readonly boundary: (x: number) => number
  readonly cells: readonly ShockCell[]
  /** Points where the shock train meets the boundary, the origin first. Empty without shocks. */
  readonly reflections: readonly JetPoint[]
  /** Triple point of the Mach disk; the disk runs from it straight down to the axis. */
  readonly machDisk: JetPoint | null
  readonly fans: readonly Fan[]
  /** Quasi-1D state along the jet (isentropic with the local pressure). */
  readonly flow: (x: number) => FlowPoint
}

export interface JetInput {
  readonly kind: PlumeKind
  readonly origin: JetPoint
  /** Static p/pc where the jet starts. */
  readonly pPc: number
  /** Stagnation p/pc of the jet (below 1 after a normal shock). */
  readonly p0Pc: number
  /** pa/pc; 0 in vacuum. */
  readonly paPc: number
  readonly gamma: number
  /** Plume length to draw. */
  readonly length: number
}

/** Per-cell decay of shock strength and of the boundary's pinch and bulge. */
const DECAY = 0.62
/** Per-cell shortening. */
const SHRINK = 0.84
/** Strength above which the first crossing becomes a Mach disk. */
const DISK_OVER = 0.3
const DISK_UNDER = 0.5
const CURVE_STEPS = 8

const rad = (deg: number) => (deg * Math.PI) / 180

/** Points along a quadratic Bézier from a to b; the first is a itself. */
function quadratic(a: JetPoint, c: JetPoint, b: JetPoint): JetPoint[] {
  return Array.from({ length: CURVE_STEPS + 1 }, (_, k) => {
    const u = k / CURVE_STEPS
    const w = 1 - u
    if (k === 0) return a
    return { x: w * w * a.x + 2 * w * u * c.x + u * u * b.x, r: w * w * a.r + 2 * w * u * c.r + u * u * b.r }
  })
}

function fan(origin: JetPoint, length: number, anglesDeg: readonly number[], strength: number): Fan {
  const rays = anglesDeg.map((a) => ({ x: origin.x + length * Math.cos(rad(a)), r: Math.max(0, origin.r - length * Math.sin(rad(a))) }))
  return { origin, rays, strength }
}

/** Mach number at p/p0, clamped to the valid domain. */
function machAt(pP0: number, gamma: number): number {
  const m = machFromPP0(Math.min(Math.max(pP0, 1e-12), 1 - 1e-9), gamma)
  return m.ok ? m.value : 0
}

function state(pPc: number, p0Pc: number, gamma: number): FlowPoint {
  const mach = machAt(pPc / p0Pc, gamma)
  return { mach, pPc: p0Pc * pressureRatio(mach, gamma), tTc: 1 / (1 + 0.5 * (gamma - 1) * mach * mach) }
}

interface CellFrame {
  readonly x: number
  readonly length: number
  /** Boundary radius at the cell's start. */
  readonly rStart: number
  readonly bulge: number
}

export function jetModel(input: JetInput): Jet {
  const { kind, origin, pPc, p0Pc, paPc, gamma, length } = input
  const r0 = origin.r
  const end = origin.x + length
  const strength = paPc === 0 ? 1 : Math.min(1, Math.abs(Math.log10(pPc / paPc)))
  const xi = (x: number) => Math.min(1, Math.max(0, (x - origin.x) / length))
  const base = { kind, origin, end, strength }

  if (kind === 'vacuum' || kind === 'ideal' || kind === 'internalShock') {
    const boundary =
      kind === 'vacuum'
        ? (x: number) => r0 * (1 + 1.7 * (1 - Math.exp(-3 * xi(x))))
        : kind === 'ideal'
          ? (x: number) => r0 * (1 - 0.02 * xi(x))
          : (x: number) => r0 * (1 + 0.3 * xi(x))
    const flow =
      kind === 'vacuum'
        ? (x: number) => state(pPc * Math.exp(-3.5 * xi(x)), p0Pc, gamma)
        : kind === 'ideal'
          ? () => state(pPc, p0Pc, gamma)
          : (x: number) => state(paPc * (pPc / paPc) ** Math.exp(-4 * xi(x)), p0Pc, gamma)
    const fans = kind === 'vacuum' ? [fan(origin, 0.25 * length, [8, 18, 28, 38], 1)] : []
    return { ...base, boundary, cells: [], reflections: [], machDisk: null, fans, flow }
  }

  const over = kind !== 'underexpanded'
  const s = strength
  const mj = Math.max(1.05, machAt(paPc / p0Pc, gamma))
  const first = Math.min(0.42 * length, Math.max(0.2 * length, 1.3 * r0 * Math.sqrt(mj * mj - 1)))

  // Boundary radius at reflection k (k ≥ 1: necks), and the bulge of cell k between reflections.
  // s^0.6 keeps a mild mismatch visible without letting a strong one run away.
  const sv = s ** 0.6
  const neck = (k: number) => r0 * (1 + (over ? -0.42 : 0.2) * sv * DECAY ** (k - 1))
  const bulge = (k: number) => r0 * sv * (k === 0 ? (over ? -0.05 : 0.4) : (over ? 0.32 : 0.22) * DECAY ** (k - 1))

  const frames: CellFrame[] = []
  for (let k = 0, x = origin.x; x < end; k++) {
    const len = first * SHRINK ** k
    frames.push({ x, length: len, rStart: k === 0 ? r0 : neck(k), bulge: bulge(k) })
    x += len
  }
  const last = frames.length
  const rAt = (k: number) => (k === 0 ? r0 : neck(k))

  const boundary = (x: number) => {
    if (x <= origin.x) return r0
    const k = frames.findIndex((f) => x < f.x + f.length)
    if (k < 0) return rAt(last)
    const f = frames[k] ?? { x, length: 1, rStart: r0, bulge: 0 }
    const t = (x - f.x) / f.length
    return f.rStart + (rAt(k + 1) - f.rStart) * t + f.bulge * Math.sin(Math.PI * t)
  }

  const reflections: JetPoint[] = [origin]
  for (const f of frames) {
    const x = f.x + f.length
    reflections.push({ x, r: boundary(x) })
  }

  const strong = s >= (over ? DISK_OVER : DISK_UNDER)
  const f0 = frames[0] ?? { x: origin.x, length: first, rStart: r0, bulge: 0 }
  const b1 = reflections[1] ?? origin
  const machDisk = strong
    ? over
      ? { x: f0.x + 0.42 * f0.length, r: r0 * Math.min(0.45, 0.18 + 0.5 * (s - DISK_OVER)) }
      : { x: f0.x + 0.5 * f0.length, r: r0 * Math.min(0.48, 0.25 + 0.4 * (s - DISK_UNDER)) }
    : null

  let firstCell: JetPoint[]
  if (machDisk !== null) {
    firstCell = over
      ? [origin, machDisk, b1]
      : [...quadratic(origin, { x: f0.x + 0.3 * f0.length, r: r0 * (1 + 0.25 * s) }, machDisk).slice(0, -1), machDisk, b1]
  } else {
    const apex = { x: f0.x + 0.5 * f0.length, r: 0 }
    firstCell = over ? [origin, apex, b1] : [...quadratic(origin, { x: f0.x + 0.3 * f0.length, r: 0.85 * r0 }, apex).slice(0, -1), apex, b1]
  }

  const cells: ShockCell[] = frames.map((f, k) => {
    const a = reflections[k] ?? origin
    const b = reflections[k + 1] ?? origin
    return { points: k === 0 ? firstCell : [a, { x: f.x + 0.5 * f.length, r: 0 }, b], strength: DECAY ** k }
  })

  const fans: Fan[] = [
    ...(over ? [] : [fan(origin, 0.35 * first, [8, 16, 24, 32], 1)]),
    ...frames.map((f, k) => fan(reflections[k + 1] ?? origin, 0.3 * f.length * SHRINK, [14, 22, 30], DECAY ** (k + 1))),
  ]

  // Pressure swings about pa once per cell, decaying: pe at the start, past pa (by 0.6 of the
  // start's mismatch, in log terms) behind the crossing.
  const swing = (x: number) => {
    if (x <= origin.x) return 1
    const k = frames.findIndex((f) => x < f.x + f.length)
    const f = frames[k]
    if (f === undefined) return DECAY ** last
    const t = (x - f.x) / f.length
    return DECAY ** (k + t) * (0.8 * Math.cos(2 * Math.PI * t) + 0.2)
  }
  const flow = (x: number) => state(paPc * (pPc / paPc) ** swing(x), p0Pc, gamma)

  return { ...base, boundary, cells, reflections, machDisk, fans, flow }
}

export interface JetOrigin extends JetPoint {
  readonly pPc: number
  readonly p0Pc: number
  /** Where the jet leaves the wall. */
  readonly at: 'lip' | 'separation' | 'shock'
}

/** Summerfield: the flow separates where the wall pressure falls to this fraction of pa. */
const SEPARATION = 0.4

/** Where the jet leaves the nozzle wall: the exit lip, the separation point, or the normal shock. */
export function jetOrigin(contour: Contour, n: ChokedNozzle, kind: PlumeKind, paPc: number, pcPa: number, gamma: number): JetOrigin {
  const shock = n.shock
  if (kind === 'internalShock' && shock !== null) {
    const r = Math.sqrt(shock.areaRatio)
    return { x: shockX(contour, shock.areaRatio), r, pPc: shock.p02P01 * pressureRatio(shock.mach2, gamma), p0Pc: shock.p02P01, at: 'shock' }
  }
  if (kind === 'separated') {
    const pSep = SEPARATION * paPc
    const a = areaRatio(machAt(pSep, gamma), gamma)
    return { x: shockX(contour, a), r: Math.sqrt(a), pPc: pSep, p0Pc: 1, at: 'separation' }
  }
  return { x: contour.exit.x, r: contour.exit.r, pPc: n.exit.pressure / pcPa, p0Pc: 1, at: 'lip' }
}
