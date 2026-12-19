/** Parameter sweeps for the Engine charts: O/F, altitude, ε, and the propellant comparison. */

import { ATMOSPHERE_MAX_KM, standardAtmosphere } from '@/physics'
import { ofRange, PROPELLANTS, type Propellant } from './propellants'
import { chokedOf, nozzleInputFor, propertiesFor, type EngineSetup, type EngineState } from './text'

export interface OfPoint {
  readonly of: number
  /** null where the nozzle is unchoked. */
  readonly isp: number | null
  readonly tc: number
}

export interface AltitudePoint {
  readonly altitudeKm: number
  readonly thrust: number | null
  readonly isp: number | null
}

export interface EpsPoint {
  readonly eps: number
  readonly isp: number | null
}

export interface CompareRow {
  readonly propellant: Propellant
  /** Peak-Isp O/F; null for the solid. */
  readonly of: number | null
  readonly isp: number | null
  /** s·g/cm³ */
  readonly densityIsp: number | null
  readonly error: string | null
}

function linspace(lo: number, hi: number, n: number): number[] {
  return Array.from({ length: n }, (_, k) => (k === n - 1 ? hi : lo + ((hi - lo) * k) / (n - 1)))
}

function pressureAt(z: number): number {
  const atm = standardAtmosphere(z)
  return atm.ok ? atm.value.pressurePa : 0
}

/** Isp and Tc of a setup at another O/F (same pc, nozzle and ambient). */
function atOf(setup: EngineSetup, of: number | null): { isp: number | null; tc: number } | null {
  const props = propertiesFor(setup, of, setup.pcEffBar)
  if (!props.ok) return null
  return { isp: chokedOf(nozzleInputFor(setup, props.value))?.isp ?? null, tc: props.value.tc }
}

function ofSweepOf(setup: EngineSetup, p: Propellant, n: number): OfPoint[] {
  const range = ofRange(p) ?? [0, 0]
  const points: OfPoint[] = []
  for (const of of linspace(range[0], range[1], n)) {
    const r = atOf(setup, of)
    if (r !== null) points.push({ of, ...r })
  }
  return points
}

/** Isp and Tc across the propellant's O/F grid; null for the solid and Custom. */
export function ofSweep(state: EngineState, n = 81): readonly OfPoint[] | null {
  const p = state.setup.propellant
  if (p === null || p.of === null || state.setup.custom !== null) return null
  return ofSweepOf(state.setup, p, n)
}

/** Peak Isp over the O/F grid: a coarse sweep, then golden-section refinement. */
export function peakFor(setup: EngineSetup, p: Propellant): { of: number; isp: number } | null {
  const coarse = ofSweepOf(setup, p, 41)
  let best = -1
  coarse.forEach((pt, k) => {
    if (pt.isp !== null && (best < 0 || pt.isp > (coarse[best]?.isp ?? 0))) best = k
  })
  if (best < 0) return null
  let lo = coarse[Math.max(best - 1, 0)]?.of ?? 0
  let hi = coarse[Math.min(best + 1, coarse.length - 1)]?.of ?? 0
  const isp = (of: number) => atOf(setup, of)?.isp ?? -Infinity
  const phi = (Math.sqrt(5) - 1) / 2
  let a = hi - phi * (hi - lo)
  let b = lo + phi * (hi - lo)
  let fa = isp(a)
  let fb = isp(b)
  // One new evaluation per step: the surviving interior point is reused.
  for (let k = 0; k < 30; k++) {
    if (fa >= fb) {
      hi = b
      b = a
      fb = fa
      a = hi - phi * (hi - lo)
      fa = isp(a)
    } else {
      lo = a
      a = b
      fa = fb
      b = lo + phi * (hi - lo)
      fb = isp(b)
    }
  }
  const of = 0.5 * (lo + hi)
  return { of, isp: isp(of) }
}

/** The O/F of peak Isp at the current pc, ε and ambient; null for the solid, Custom or no choked point. */
export function peakOf(state: EngineState): { of: number; isp: number } | null {
  const p = state.setup.propellant
  if (p === null || p.of === null || state.setup.custom !== null) return null
  return peakFor(state.setup, p)
}

/** Thrust and Isp from sea level to the top of the standard atmosphere. */
export function altitudeSweep(state: EngineState, n = 87): readonly AltitudePoint[] {
  return linspace(0, ATMOSPHERE_MAX_KM, n).map((altitudeKm) => {
    const r = chokedOf({ ...state.input, ambientPressure: pressureAt(altitudeKm) })
    return { altitudeKm, thrust: r?.thrust ?? null, isp: r?.isp ?? null }
  })
}

/** Altitude whose standard-atmosphere pressure is pa; null outside 0–86 km. */
export function altitudeAtPressure(pa: number): number | null {
  if (pa > pressureAt(0) || pa < pressureAt(ATMOSPHERE_MAX_KM)) return null
  let lo = 0
  let hi = ATMOSPHERE_MAX_KM
  for (let k = 0; k < 60; k++) {
    const mid = 0.5 * (lo + hi)
    if (pressureAt(mid) > pa) lo = mid
    else hi = mid
  }
  return 0.5 * (lo + hi)
}

/** Altitude where the standard atmosphere's pressure equals the nozzle's exit pressure; null if none. */
export function optimumAltitude(state: EngineState): number | null {
  const vac = chokedOf({ ...state.input, ambientPressure: 0 })
  return altitudeAtPressure(vac?.exit.pressure ?? 0)
}

/** Isp against ε (log-spaced from 1) at the current ambient, past both the current and optimum ε. */
export function epsSweep(state: EngineState, n = 80): { readonly points: readonly EpsPoint[]; readonly max: number } {
  const optimum = state.performance?.optimumEps ?? 1
  const wanted = Math.max(100, 3 * state.setup.areaRatio, Number.isFinite(optimum) ? 1.5 * optimum : 1000)
  const max = Math.min(1000, wanted)
  const points = linspace(0, Math.log(max), n).map((l) => {
    const eps = Math.exp(l)
    return { eps, isp: chokedOf({ ...state.input, areaRatio: eps })?.isp ?? null }
  })
  return { points, max }
}

/** Every tabulated propellant at its own peak-Isp O/F, with this engine's pc, nozzle, ambient and mode. */
export function compareAll(state: EngineState): readonly CompareRow[] {
  return PROPELLANTS.map((propellant) => {
    const setup: EngineSetup = { ...state.setup, propellant, custom: null, tcOverride: null, of: null }
    const peak = propellant.of === null ? null : peakFor(setup, propellant)
    const of = peak?.of ?? null
    const props = propertiesFor(setup, of, setup.pcEffBar)
    if (!props.ok) return { propellant, of, isp: null, densityIsp: null, error: props.error.message }
    const isp = chokedOf(nozzleInputFor(setup, props.value))?.isp ?? null
    return { propellant, of, isp, densityIsp: isp === null ? null : isp * props.value.rhoBulk, error: null }
  })
}
