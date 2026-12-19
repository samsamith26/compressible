/** Typed Engine inputs → a validated nozzle solve, with errors attributed to the field at fault. */

import {
  ATMOSPHERE_MAX_KM,
  optimumAreaRatio,
  solveNozzle,
  standardAtmosphere,
  type ChokedNozzle,
  type NozzleInput,
  type NozzleSolution,
  type Result,
} from '@/physics'
import { parseField, type FieldResult } from '@/lib/fields'
import { chamberProperties, EPS_REF, propellantById, type ChamberProperties, type ExpansionMode, type Propellant } from './propellants'

export const CUSTOM = 'custom'
export const SEA_LEVEL_PA = 101325

export type AreaMode = 'eps' | 'ae'
export type AmbientMode = 'alt' | 'pa'
export type EngineField =
  | 'of'
  | 'pc'
  | 'throttle'
  | 'eps'
  | 'ae'
  | 'at'
  | 'alpha'
  | 'eta'
  | 'tcOverride'
  | 'customTc'
  | 'customGamma'
  | 'customMw'
  | 'customRho'
  | 'alt'
  | 'pa'

export interface EngineText {
  /** A propellant id, or CUSTOM. */
  readonly propellant: string
  readonly of: string
  /** bar */
  readonly pc: string
  /** % of pc */
  readonly throttle: string
  readonly areaMode: AreaMode
  readonly eps: string
  /** cm² */
  readonly ae: string
  /** cm² */
  readonly at: string
  /** ° */
  readonly alpha: string
  /** % */
  readonly eta: string
  readonly mode: ExpansionMode
  /** K; blank = use the chemistry */
  readonly tcOverride: string
  readonly customTc: string
  readonly customGamma: string
  readonly customMw: string
  /** g/cm³ */
  readonly customRho: string
  readonly ambientMode: AmbientMode
  /** km */
  readonly alt: string
  /** kPa */
  readonly pa: string
}

export const ENGINE_DEFAULTS: EngineText = {
  propellant: 'lox-rp1',
  of: '2.3',
  pc: '100',
  throttle: '100',
  areaMode: 'eps',
  eps: '16',
  ae: '8000',
  at: '500',
  alpha: '15',
  eta: '100',
  mode: 'frozen',
  tcOverride: '',
  customTc: '3500',
  customGamma: '1.2',
  customMw: '22',
  customRho: '1',
  ambientMode: 'alt',
  alt: '0',
  pa: '101.325',
}

export interface CustomGas {
  readonly tc: number
  readonly gamma: number
  readonly mw: number
  readonly rho: number
}

/** The validated inputs, in SI where the nozzle needs it. Sweeps vary one of these. */
export interface EngineSetup {
  /** null for Custom. */
  readonly propellant: Propellant | null
  readonly custom: CustomGas | null
  /** null for the solid and Custom. */
  readonly of: number | null
  readonly pcBar: number
  readonly throttlePct: number
  /** pc × throttle, bar: the pressure the chemistry and the nozzle see. */
  readonly pcEffBar: number
  readonly mode: ExpansionMode
  readonly tcOverride: number | null
  readonly areaRatio: number
  readonly throatAreaM2: number
  readonly halfAngleDeg: number
  readonly cStarEfficiency: number
  readonly ambientPa: number
  /** null when ambient was entered as a pressure. */
  readonly altitudeKm: number | null
}

export interface EnginePerformance {
  readonly ispSeaLevel: number | null
  readonly ispVacuum: number
  /** ∞ in vacuum. */
  readonly optimumEps: number
  /** Isp × bulk density, s·g/cm³. */
  readonly densityIsp: number
  /** null for the solid and Custom (no O/F split). */
  readonly massFlowOx: number | null
  readonly massFlowFuel: number | null
  /** App vacuum Isp at EPS_REF with α = 0 and η = 100 %, matched to CEA's. */
  readonly appIspRef: number
  readonly ceaIspRef: number | null
}

export interface EngineState {
  readonly setup: EngineSetup
  /** Properties used, after any Tc override. */
  readonly props: ChamberProperties
  readonly input: NozzleInput
  readonly solution: NozzleSolution
  /** null when the nozzle is unchoked. */
  readonly performance: EnginePerformance | null
}

type Check = FieldResult<number, EngineField>

function inRange(text: string, name: string, field: EngineField, ok: (v: number) => boolean, message: string): Check {
  const v = parseField(text, name)
  if (!v.ok) return { ok: false, field, message: v.error.message }
  return ok(v.value) ? { ok: true, value: v.value } : { ok: false, field, message }
}

function fail(field: EngineField, message: string): FieldResult<never, EngineField> {
  return { ok: false, field, message }
}

/** Chamber properties for a setup at (O/F, pc), with Custom and the Tc override applied. */
export function propertiesFor(setup: EngineSetup, of: number | null, pcEffBar: number): Result<ChamberProperties> {
  const base: Result<ChamberProperties> =
    setup.propellant === null || setup.custom !== null
      ? {
          ok: true,
          value: {
            tc: setup.custom?.tc ?? 0,
            mw: setup.custom?.mw ?? 0,
            gamma: setup.custom?.gamma ?? 0,
            rhoBulk: setup.custom?.rho ?? 0,
            ispVacCea: null,
          },
        }
      : chamberProperties(setup.propellant, of, pcEffBar, setup.mode)
  if (!base.ok || setup.tcOverride === null) return base
  return { ok: true, value: { ...base.value, tc: setup.tcOverride } }
}

export function nozzleInputFor(setup: EngineSetup, props: ChamberProperties, patch: Partial<NozzleInput> = {}): NozzleInput {
  return {
    gas: { gamma: props.gamma, molarMass: props.mw, chamberTemperature: props.tc },
    chamberPressure: setup.pcEffBar * 1e5,
    throatArea: setup.throatAreaM2,
    areaRatio: setup.areaRatio,
    halfAngleDeg: setup.halfAngleDeg,
    cStarEfficiency: setup.cStarEfficiency,
    ambientPressure: setup.ambientPa,
    ...patch,
  }
}

/** Choked solution of a nozzle input, or null (unchoked or invalid). */
export function chokedOf(input: NozzleInput): ChokedNozzle | null {
  const r = solveNozzle(input)
  return r.ok && r.value.kind === 'choked' ? r.value : null
}

function parseCustom(t: EngineText): FieldResult<CustomGas, EngineField> {
  const tc = inRange(t.customTc, 'chamber temperature', 'customTc', (v) => v >= 300 && v <= 6000, 'Tc must be between 300 and 6000 K')
  if (!tc.ok) return tc
  const gamma = inRange(t.customGamma, 'γ', 'customGamma', (v) => v > 1 && v <= 2, 'γ must be greater than 1 and at most 2')
  if (!gamma.ok) return gamma
  const mw = inRange(t.customMw, 'molar mass', 'customMw', (v) => v >= 1 && v <= 200, 'MW must be between 1 and 200 kg/kmol')
  if (!mw.ok) return mw
  const rho = inRange(t.customRho, 'density', 'customRho', (v) => v > 0 && v <= 20, 'Density must be greater than 0 and at most 20 g/cm³')
  if (!rho.ok) return rho
  return { ok: true, value: { tc: tc.value, gamma: gamma.value, mw: mw.value, rho: rho.value } }
}

function parseAmbient(t: EngineText): FieldResult<{ pa: number; altitudeKm: number | null }, EngineField> {
  if (t.ambientMode === 'pa') {
    const pa = inRange(t.pa, 'ambient pressure', 'pa', (v) => v >= 0 && v <= 200, 'Ambient pressure must be between 0 and 200 kPa')
    return pa.ok ? { ok: true, value: { pa: pa.value * 1000, altitudeKm: null } } : pa
  }
  const max = ATMOSPHERE_MAX_KM
  const alt = inRange(t.alt, 'altitude', 'alt', (v) => v >= 0 && v <= max, `Altitude must be between 0 and ${max} km`)
  if (!alt.ok) return alt
  const atm = standardAtmosphere(alt.value)
  return atm.ok ? { ok: true, value: { pa: atm.value.pressurePa, altitudeKm: alt.value } } : fail('alt', atm.error.message)
}

/** Validate every field, in the order they appear in the form. */
export function parseSetup(t: EngineText): FieldResult<EngineSetup, EngineField> {
  // An unknown id (a typo in a shared link) falls back to the default propellant, never to Custom.
  const propellant = t.propellant === CUSTOM ? null : (propellantById(t.propellant) ?? propellantById(ENGINE_DEFAULTS.propellant) ?? null)
  let custom: CustomGas | null = null
  if (propellant === null) {
    const c = parseCustom(t)
    if (!c.ok) return c
    custom = c.value
  }
  let of: number | null = null
  if (propellant !== null && propellant.of !== null) {
    const o = inRange(t.of, 'O/F', 'of', (v) => v > 0, 'O/F must be greater than 0')
    if (!o.ok) return o
    of = o.value
  }
  const pc = inRange(t.pc, 'chamber pressure', 'pc', (v) => v > 0 && v <= 1000, 'pc must be greater than 0 and at most 1000 bar')
  if (!pc.ok) return pc
  const throttle = inRange(t.throttle, 'throttle', 'throttle', (v) => v > 0 && v <= 120, 'Throttle must be greater than 0 and at most 120 %')
  if (!throttle.ok) return throttle
  const at = inRange(t.at, 'throat area', 'at', (v) => v > 0 && v <= 1e5, 'Throat area must be greater than 0 and at most 100000 cm²')
  if (!at.ok) return at
  const eps =
    t.areaMode === 'eps'
      ? inRange(t.eps, 'expansion ratio', 'eps', (v) => v >= 1 && v <= 1000, 'ε must be between 1 and 1000')
      : inRange(t.ae, 'exit area', 'ae', (v) => v >= at.value && v <= 1000 * at.value, 'Exit area must be between At and 1000 × At')
  if (!eps.ok) return eps
  const alpha = inRange(t.alpha, 'half-angle', 'alpha', (v) => v >= 0 && v <= 45, 'Half-angle must be between 0 and 45°')
  if (!alpha.ok) return alpha
  const eta = inRange(t.eta, 'c* efficiency', 'eta', (v) => v >= 50 && v <= 100, 'c* efficiency must be between 50 and 100 %')
  if (!eta.ok) return eta
  let tcOverride: number | null = null
  if (t.tcOverride.trim() !== '') {
    const tc = inRange(t.tcOverride, 'chamber temperature', 'tcOverride', (v) => v >= 300 && v <= 6000, 'Tc must be between 300 and 6000 K')
    if (!tc.ok) return tc
    tcOverride = tc.value
  }
  const ambient = parseAmbient(t)
  if (!ambient.ok) return ambient
  return {
    ok: true,
    value: {
      propellant,
      custom,
      of,
      pcBar: pc.value,
      throttlePct: throttle.value,
      pcEffBar: (pc.value * throttle.value) / 100,
      mode: t.mode,
      tcOverride,
      areaRatio: t.areaMode === 'eps' ? eps.value : eps.value / at.value,
      throatAreaM2: at.value * 1e-4,
      halfAngleDeg: alpha.value,
      cStarEfficiency: eta.value / 100,
      ambientPa: ambient.value.pa,
      altitudeKm: ambient.value.altitudeKm,
    },
  }
}

/** Grid errors belong to O/F or pc; at a reduced throttle, say the throttled pc is what's out. */
function gridError(setup: EngineSetup, message: string): FieldResult<never, EngineField> {
  if (message.startsWith('O/F')) return fail('of', message)
  const range = `${message.replace('chamber pressure (bar)', 'pc')} bar (the CEA table's range)`
  if (setup.throttlePct === 100) return fail('pc', range)
  const pcEff = Number(setup.pcEffBar.toPrecision(4))
  return fail('pc', `At ${setup.throttlePct} % throttle, pc is ${pcEff} bar; ${range}`)
}

function performanceOf(setup: EngineSetup, props: ChamberProperties, input: NozzleInput, n: ChokedNozzle): EnginePerformance {
  const sea = chokedOf({ ...input, ambientPressure: SEA_LEVEL_PA })
  const vac = chokedOf({ ...input, ambientPressure: 0 })
  const ref = chokedOf({ ...input, areaRatio: EPS_REF, ambientPressure: 0, halfAngleDeg: 0, cStarEfficiency: 1 })
  const opt = optimumAreaRatio(Math.min(input.ambientPressure / input.chamberPressure, 0.999999), props.gamma)
  const split = setup.of !== null
  return {
    ispSeaLevel: sea?.isp ?? null,
    ispVacuum: vac?.isp ?? n.isp,
    optimumEps: opt.ok ? opt.value : 1,
    densityIsp: n.isp * props.rhoBulk,
    massFlowOx: split ? (n.massFlow * (setup.of ?? 0)) / (1 + (setup.of ?? 0)) : null,
    massFlowFuel: split ? n.massFlow / (1 + (setup.of ?? 0)) : null,
    appIspRef: ref?.isp ?? 0,
    ceaIspRef: setup.tcOverride === null ? props.ispVacCea : null,
  }
}

export function solveEngineText(t: EngineText): FieldResult<EngineState, EngineField> {
  const parsed = parseSetup(t)
  if (!parsed.ok) return parsed
  const setup = parsed.value
  const props = propertiesFor(setup, setup.of, setup.pcEffBar)
  if (!props.ok) return gridError(setup, props.error.message)
  const input = nozzleInputFor(setup, props.value)
  const solution = solveNozzle(input)
  // Every input was range-checked above, so the nozzle accepts it.
  if (!solution.ok) return fail('pc', solution.error.message)
  const n = solution.value
  return {
    ok: true,
    value: {
      setup,
      props: props.value,
      input,
      solution: n,
      performance: n.kind === 'choked' ? performanceOf(setup, props.value, input, n) : null,
    },
  }
}
