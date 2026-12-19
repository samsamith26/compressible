/**
 * The flow along the drawing's axis: stations from the chamber through the nozzle and out along
 * the plume, each with the local outer radius (wall, then jet boundary), the quasi-1D state and
 * the speed. Used for shading and for the moving particles.
 */

import type { FlowPoint } from '@/physics'
import type { FlowAt } from './flowModel'
import type { Jet } from './jet'
import type { Contour } from './nozzleGeometry'

export interface Station {
  readonly x: number
  /** Outer radius of the flow: the wall in the nozzle, the jet boundary once the jet has left it. */
  readonly r: number
  readonly flow: FlowPoint | null
  /** u/√(γ R Tc) = M √(T/Tc): proportional to the local velocity. */
  readonly speed: number
}

const PLUME_STEPS = 120
/** Floor on the speed so a stagnant station cannot stall the particles. */
const MIN_SPEED = 0.02

function station(x: number, r: number, flow: FlowPoint | null): Station {
  return { x, r, flow, speed: flow === null ? 0 : flow.mach * Math.sqrt(flow.tTc) }
}

export function flowStations(contour: Contour, nozzle: FlowAt, jet: Jet | null): Station[] {
  const stopAt = jet === null ? Infinity : jet.origin.x
  const inside = contour.points.filter((p) => p.x < stopAt).map((p) => station(p.x, p.r, nozzle(p.r * p.r, p.side)))
  if (jet === null) return inside
  const span = jet.end - jet.origin.x
  const plume = Array.from({ length: PLUME_STEPS + 1 }, (_, k) => {
    const x = jet.origin.x + (span * k) / PLUME_STEPS
    return station(x, jet.boundary(x), jet.flow(x))
  })
  return [...inside, ...plume]
}

/** Outer radius at x, linear between stations. */
export function radiusAt(stations: readonly Station[], x: number): number {
  const k = stations.findIndex((s) => s.x >= x)
  const b = stations[Math.max(0, k)]
  const a = stations[Math.max(0, k - 1)]
  if (k <= 0 || a === undefined || b === undefined || b.x === a.x) return (k < 0 ? stations.at(-1) : b)?.r ?? 0
  return a.r + ((b.r - a.r) * (x - a.x)) / (b.x - a.x)
}

export interface Transit {
  readonly x: readonly number[]
  /** Cumulative ∫ dx / speed from the first station. */
  readonly tau: readonly number[]
  readonly total: number
}

/** Travel time along the stations (trapezoidal in 1/speed, so time ∝ 1/velocity). */
export function transit(stations: readonly Station[]): Transit {
  const x = stations.map((s) => s.x)
  const tau = [0]
  for (let k = 1; k < stations.length; k++) {
    const a = stations[k - 1]
    const b = stations[k]
    const prev = tau[k - 1] ?? 0
    tau.push(a === undefined || b === undefined ? prev : prev + (b.x - a.x) * (1 / Math.max(MIN_SPEED, a.speed) + 1 / Math.max(MIN_SPEED, b.speed)) * 0.5)
  }
  return { x, tau, total: tau.at(-1) ?? 0 }
}

/** Position reached after travel time tau (wrapping round to the start). */
export function xAtTau(t: Transit, tau: number): number {
  if (t.total <= 0) return t.x[0] ?? 0
  const wrapped = tau === t.total ? tau : ((tau % t.total) + t.total) % t.total
  let lo = 0
  let hi = t.tau.length - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if ((t.tau[mid] ?? 0) <= wrapped) lo = mid
    else hi = mid
  }
  const t0 = t.tau[lo] ?? 0
  const t1 = t.tau[hi] ?? t0
  const x0 = t.x[lo] ?? 0
  const x1 = t.x[hi] ?? x0
  return t1 === t0 ? x0 : x0 + ((x1 - x0) * (wrapped - t0)) / (t1 - t0)
}
