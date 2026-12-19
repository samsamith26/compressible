/**
 * Propellant chamber properties interpolated from the CEA grid
 * (scripts/cea_engine_grid.py → data/cea-propellants.json).
 */

import { bilinear, err, ok, type GridAxis, type Result } from '@/physics'
import grid from './data/cea-propellants.json'

export type ExpansionMode = 'frozen' | 'equilibrium'
export type PropellantKind = 'liquid' | 'hybrid' | 'solid'

type Table = readonly (readonly number[])[]
type NullableTable = readonly (readonly (number | null)[])[]

export interface Propellant {
  readonly id: string
  readonly name: string
  readonly kind: PropellantKind
  /** O/F grid; null for the solid, which has a fixed composition. */
  readonly of: readonly number[] | null
  readonly ofStoich: number | null
  /** Bulk density per O/F node (one value for the solid), g/cm³. */
  readonly rhoBulk: readonly number[]
  readonly tc: Table
  readonly mw: Table
  readonly gammaFrozen: Table
  readonly gammaEq: Table
  readonly ispVacFrozen: NullableTable
  readonly ispVacEq: Table
}

export interface ChamberProperties {
  /** K */
  readonly tc: number
  /** kg/kmol */
  readonly mw: number
  /** Frozen or equilibrium γ at the chamber, per the mode. */
  readonly gamma: number
  /** g/cm³ */
  readonly rhoBulk: number
  /** CEA vacuum Isp at EPS_REF for this mode, s; null when CEA has none (APCP frozen). */
  readonly ispVacCea: number | null
}

export const PC_GRID_BAR: readonly number[] = grid.pc
/** Expansion ratio of CEA's tabulated Isp. */
export const EPS_REF: number = grid.epsRef

const KINDS: readonly PropellantKind[] = ['liquid', 'hybrid', 'solid']

function kindOf(text: string): PropellantKind {
  const kind = KINDS.find((k) => k === text)
  if (kind === undefined) throw new Error(`Invariant failed: unknown propellant kind ${text}`)
  return kind
}

export const PROPELLANTS: readonly Propellant[] = grid.propellants.map((p) => ({
  id: p.id,
  name: p.name,
  kind: kindOf(p.kind),
  of: p.of,
  ofStoich: p.ofStoich,
  rhoBulk: p.rhoBulk,
  tc: p.tc,
  mw: p.mw,
  gammaFrozen: p.gammaFrozen,
  gammaEq: p.gammaEq,
  ispVacFrozen: p.ispVacFrozen,
  ispVacEq: p.ispVacEq,
}))

export function propellantById(id: string): Propellant | undefined {
  return PROPELLANTS.find((p) => p.id === id)
}

/** [min, max] of the O/F grid; null for the solid. */
export function ofRange(p: Propellant): readonly [number, number] | null {
  return p.of === null ? null : [Math.min(...p.of), Math.max(...p.of)]
}

const PC_AXIS: GridAxis = { values: PC_GRID_BAR, name: 'chamber pressure (bar)', log: true }
const NO_OF: GridAxis = { values: [0], name: 'O/F' }
const ONE: GridAxis = { values: [0], name: '' }

function nonNull(table: NullableTable): Table | null {
  const rows: number[][] = []
  for (const row of table) {
    const clean: number[] = []
    for (const v of row) {
      if (v === null) return null
      clean.push(v)
    }
    rows.push(clean)
  }
  return rows
}

function tcError(tc: number): Result<ChamberProperties> {
  return err('OUT_OF_RANGE', `propellant tables disagree at Tc = ${tc}`)
}

/** Chamber properties at (O/F, pc). O/F is ignored for the solid. */
export function chamberProperties(
  p: Propellant,
  of: number | null,
  pcBar: number,
  mode: ExpansionMode,
): Result<ChamberProperties> {
  const ofAxis: GridAxis = p.of === null ? NO_OF : { values: p.of, name: 'O/F' }
  const x = of ?? 0
  const at = (table: Table) => bilinear(ofAxis, PC_AXIS, table, x, pcBar)
  const tc = at(p.tc)
  const mw = at(p.mw)
  const gamma = at(mode === 'frozen' ? p.gammaFrozen : p.gammaEq)
  const rho = bilinear(ofAxis, ONE, p.rhoBulk.map((r) => [r]), x, 0)
  const ispTable = mode === 'frozen' ? nonNull(p.ispVacFrozen) : p.ispVacEq
  const isp = ispTable === null ? ok(null) : at(ispTable)
  // Every table shares the axes, so they succeed or fail together; Tc's error names the input.
  if (!tc.ok) return tc
  if (!mw.ok || !gamma.ok || !rho.ok || !isp.ok) return tcError(tc.value)
  return ok({
    tc: tc.value,
    mw: mw.value,
    gamma: gamma.value,
    rhoBulk: rho.value,
    ispVacCea: isp.value,
  })
}
