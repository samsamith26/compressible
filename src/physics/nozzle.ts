/**
 * Ideal rocket nozzle: quasi-one-dimensional isentropic flow of a calorically perfect
 * gas from a chamber at rest, with a normal shock in the divergent section when the
 * back pressure demands one (Anderson, Modern Compressible Flow, ch. 5; Sutton, Rocket
 * Propulsion Elements, ch. 3).
 *
 * Area ratios are A/A* (A* the throat). Pressures are in Pa, temperatures in K, areas
 * in m², molar mass in kg/kmol.
 */

import { requireInRange, validateGamma, type Range } from './gas'
import { areaRatio, machFromAreaRatio, machFromPP0, pressureRatio } from './isentropic'
import { m1FromP02P01, normalShockRaw } from './normalShock'
import { degToRad } from './numeric'
import { ok, type Result } from './result'

export const G0 = 9.80665
export const R_UNIVERSAL = 8314.462618

export interface NozzleGas {
  readonly gamma: number
  /** kg/kmol */
  readonly molarMass: number
  /** K */
  readonly chamberTemperature: number
}

export interface NozzleInput {
  readonly gas: NozzleGas
  /** Pa */
  readonly chamberPressure: number
  /** m² */
  readonly throatArea: number
  /** Exit-to-throat area ratio ε. */
  readonly areaRatio: number
  /** Conical divergence half-angle α. */
  readonly halfAngleDeg: number
  /** c* efficiency η in (0, 1]. */
  readonly cStarEfficiency: number
  /** Pa; 0 for vacuum. */
  readonly ambientPressure: number
}

export type NozzleRegime = 'underexpanded' | 'ideal' | 'overexpanded' | 'shockInNozzle'

export interface NormalShockInNozzle {
  /** A/A* where the shock stands. */
  readonly areaRatio: number
  readonly mach1: number
  readonly mach2: number
  readonly p02P01: number
}

export interface ExitFlow {
  readonly mach: number
  readonly pressure: number
  readonly temperature: number
  readonly velocity: number
}

export interface ChokedNozzle {
  readonly kind: 'choked'
  /** Delivered c*: the ideal value times η. */
  readonly cStar: number
  /** kg/s */
  readonly massFlow: number
  readonly exit: ExitFlow
  readonly regime: NozzleRegime
  /** Likely flow separation (Summerfield, pe < 0.4 pa). Approximate. */
  readonly separation: boolean
  readonly shock: NormalShockInNozzle | null
  readonly divergenceFactor: number
  readonly thrustCoefficient: number
  /** N */
  readonly thrust: number
  /** s */
  readonly isp: number
}

export interface UnchokedNozzle {
  readonly kind: 'unchoked'
  /** The highest ambient pressure at which the throat still chokes, Pa. */
  readonly maxAmbientPressure: number
}

export type NozzleSolution = ChokedNozzle | UnchokedNozzle

export interface FlowPoint {
  readonly mach: number
  /** p/pc */
  readonly pPc: number
  /** T/Tc */
  readonly tTc: number
}

/** |pe − pa| within this fraction of pa counts as ideally expanded. */
const IDEAL_BAND = 0.03
/** Summerfield criterion: separation is likely once pe falls below this fraction of pa. */
export const SUMMERFIELD = 0.4

const POSITIVE: Range = { lo: 0, hi: Infinity, loInclusive: false, hiInclusive: true }
const NON_NEGATIVE: Range = { lo: 0, hi: Infinity, loInclusive: true, hiInclusive: true }
const AT_LEAST_ONE: Range = { lo: 1, hi: Infinity, loInclusive: true, hiInclusive: true }
const HALF_ANGLE: Range = { lo: 0, hi: 90, loInclusive: true, hiInclusive: false }
const EFFICIENCY: Range = { lo: 0, hi: 1, loInclusive: false, hiInclusive: true }
const PRESSURE_FRACTION: Range = { lo: 0, hi: 1, loInclusive: true, hiInclusive: false }

/** Continue with f when r is ok; pass the error through otherwise. */
function then<T, U>(r: Result<T>, f: (value: T) => Result<U>): Result<U> {
  return r.ok ? f(r.value) : r
}

function tT0(mach: number, gamma: number): number {
  return 1 / (1 + 0.5 * (gamma - 1) * mach * mach)
}

/** Ideal c* = √(R Tc)/Γ, Γ = √γ·(2/(γ+1))^((γ+1)/(2(γ−1))). Raw: inputs are not validated. */
export function cStar(gas: NozzleGas): number {
  const g = gas.gamma
  const bigGamma = Math.sqrt(g) * (2 / (g + 1)) ** ((g + 1) / (2 * (g - 1)))
  return Math.sqrt((R_UNIVERSAL / gas.molarMass) * gas.chamberTemperature) / bigGamma
}

/** Momentum-thrust factor of a conical nozzle, λ = (1 + cos α)/2. Raw. */
export function divergenceFactor(halfAngleDeg: number): number {
  return 0.5 * (1 + Math.cos(degToRad(halfAngleDeg)))
}

/** The ε that expands to pa/pc exactly; ∞ in vacuum, 1 when pa/pc is at or above critical. */
export function optimumAreaRatio(paPc: number, gamma: number): Result<number> {
  return then(validateGamma(gamma), () =>
    then(requireInRange('pa/pc', paPc, PRESSURE_FRACTION), () => {
      if (paPc === 0) return ok(Infinity)
      if (paPc >= pressureRatio(1, gamma)) return ok(1)
      return then(machFromPP0(paPc, gamma), (m) => ok(areaRatio(m, gamma)))
    }),
  )
}

/**
 * Flow at area ratio A/A* on one side of the throat. Downstream of an internal shock the
 * flow is subsonic with stagnation pressure p02 and sonic area A* ÷ (p02/p01).
 */
export function flowAtArea(
  aAStar: number,
  side: 'converging' | 'diverging',
  gamma: number,
  shock: NormalShockInNozzle | null,
): Result<FlowPoint> {
  const behindShock = side === 'diverging' && shock !== null && aAStar > shock.areaRatio
  const p0Ratio = behindShock ? shock.p02P01 : 1
  const branch = side === 'converging' || behindShock ? 'subsonic' : 'supersonic'
  return then(machFromAreaRatio(aAStar * p0Ratio, gamma, branch), (mach) =>
    ok({ mach, pPc: p0Ratio * pressureRatio(mach, gamma), tTc: tT0(mach, gamma) }),
  )
}

function validate(input: NozzleInput): Result<NozzleInput> {
  const checks: readonly (readonly [string, number, Range])[] = [
    ['molar mass', input.gas.molarMass, POSITIVE],
    ['chamber temperature', input.gas.chamberTemperature, POSITIVE],
    ['chamber pressure', input.chamberPressure, POSITIVE],
    ['throat area', input.throatArea, POSITIVE],
    ['expansion ratio', input.areaRatio, AT_LEAST_ONE],
    ['nozzle half-angle', input.halfAngleDeg, HALF_ANGLE],
    ['c* efficiency', input.cStarEfficiency, EFFICIENCY],
    ['ambient pressure', input.ambientPressure, NON_NEGATIVE],
  ]
  const gamma = validateGamma(input.gas.gamma)
  if (!gamma.ok) return gamma
  for (const [name, value, range] of checks) {
    const r = requireInRange(name, value, range)
    if (!r.ok) return r
  }
  return ok(input)
}

/**
 * Subsonic exit behind a normal shock, with pe = pa. With p02 the stagnation pressure
 * behind the shock and A2* = A* ÷ (p02/p01): (pa/pc)·ε = (pe/p02)·(Ae/A2*), and
 * (p/p0)·(A/A*) = C / (M·√(1 + (γ−1)/2·M²)), a quadratic in M².
 */
function shockInNozzle(paPc: number, eps: number, gamma: number): Result<{ exitMach: number; shock: NormalShockInNozzle }> {
  const k = 0.5 * (gamma - 1)
  const c = (2 / (gamma + 1)) ** ((gamma + 1) / (2 * (gamma - 1)))
  const q = (c / (paPc * eps)) ** 2
  const exitMach = Math.sqrt((Math.sqrt(1 + 4 * k * q) - 1) / (2 * k))
  // Round-off can put p02/p01 a hair above 1 when the shock sits at the throat.
  const p02P01 = Math.min(paPc / pressureRatio(exitMach, gamma), 1)
  return then(m1FromP02P01(p02P01, gamma), (mach1) =>
    ok({
      exitMach,
      shock: { areaRatio: areaRatio(mach1, gamma), mach1, mach2: normalShockRaw(mach1, gamma).m2, p02P01 },
    }),
  )
}

function regimeOf(pe: number, pa: number): NozzleRegime {
  if (Math.abs(pe - pa) <= IDEAL_BAND * pa && pa > 0) return 'ideal'
  return pe > pa ? 'underexpanded' : 'overexpanded'
}

export function solveNozzle(input: NozzleInput): Result<NozzleSolution> {
  return then(validate(input), () => {
    const { gas, chamberPressure: pc, areaRatio: eps, ambientPressure: pa } = input
    const gamma = gas.gamma
    return then(machFromAreaRatio(eps, gamma, 'subsonic'), (mSub): Result<NozzleSolution> => {
      const maxAmbientPressure = pc * pressureRatio(mSub, gamma)
      if (pa > maxAmbientPressure) return ok({ kind: 'unchoked', maxAmbientPressure })
      return then(machFromAreaRatio(eps, gamma, 'supersonic'), (mSup): Result<NozzleSolution> => {
        const peFree = pc * pressureRatio(mSup, gamma)
        const shockAtExit = peFree * normalShockRaw(mSup, gamma).p2P1
        if (pa > shockAtExit) {
          return then(shockInNozzle(pa / pc, eps, gamma), ({ exitMach, shock }) =>
            ok(perform(input, exitMach, pa, shock)),
          )
        }
        return ok(perform(input, mSup, peFree, null))
      })
    })
  })
}

function perform(input: NozzleInput, exitMach: number, pe: number, shock: NormalShockInNozzle | null): ChokedNozzle {
  const { gas, chamberPressure: pc, throatArea: at, areaRatio: eps, ambientPressure: pa } = input
  const gamma = gas.gamma
  const eta = input.cStarEfficiency
  // η is applied as an effective chamber temperature η²·Tc, so c*, ṁ, ve and Te agree.
  const tcEff = eta * eta * gas.chamberTemperature
  const delivered = eta * cStar(gas)
  const massFlow = (pc * at) / delivered
  const temperature = tcEff * tT0(exitMach, gamma)
  const velocity = exitMach * Math.sqrt(gamma * (R_UNIVERSAL / gas.molarMass) * temperature)
  const lambda = divergenceFactor(input.halfAngleDeg)
  const thrust = lambda * massFlow * velocity + (pe - pa) * eps * at
  const regime = shock === null ? regimeOf(pe, pa) : 'shockInNozzle'
  return {
    kind: 'choked',
    cStar: delivered,
    massFlow,
    exit: { mach: exitMach, pressure: pe, temperature, velocity },
    regime,
    separation: regime === 'overexpanded' && pe < SUMMERFIELD * pa,
    shock,
    divergenceFactor: lambda,
    thrustCoefficient: thrust / (pc * at),
    thrust,
    isp: thrust / (massFlow * G0),
  }
}
