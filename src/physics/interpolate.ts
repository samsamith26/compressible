/**
 * Interpolation on a rectangular grid of tabulated values (the CEA propellant tables).
 * Points outside the grid are errors: tabulated chemistry is never extrapolated.
 */

import { outOfRange, requireFinite } from './gas'
import { err, ok, type Result } from './result'

export interface GridAxis {
  /** Strictly increasing node values. */
  readonly values: readonly number[]
  /** Name used in error messages ("O/F must be between 3 and 8"). */
  readonly name: string
  /** Interpolate in ln(value) instead of value. */
  readonly log?: boolean
}

export interface Cell {
  /** Index of the cell's lower node. */
  readonly i: number
  /** Position within the cell, 0 at node i and 1 at node i + 1. */
  readonly t: number
}

function coord(axis: GridAxis, v: number): number {
  return axis.log === true ? Math.log(v) : v
}

/** The cell holding v. A one-node axis is constant, so any v maps to that node. */
export function locate(axis: GridAxis, v: number): Result<Cell> {
  const xs = axis.values
  if (xs.length <= 1) return ok({ i: 0, t: 0 })
  const finite = requireFinite(axis.name, v)
  if (!finite.ok) return finite
  const first = Math.min(...xs)
  const last = Math.max(...xs)
  if (v < first || v > last) {
    return outOfRange(axis.name, { lo: first, hi: last, loInclusive: true, hiInclusive: true })
  }
  let i = 0
  let lo = first
  let hi = last
  for (const x of xs.slice(1, -1)) {
    if (v <= x) {
      hi = x
      break
    }
    lo = x
    i++
  }
  return ok({ i, t: (coord(axis, v) - coord(axis, lo)) / (coord(axis, hi) - coord(axis, lo)) })
}

/** Weight of node k for a point in cell c (only the cell's two nodes are nonzero). */
function weight(c: Cell, k: number): number {
  if (k === c.i) return 1 - c.t
  return k === c.i + 1 ? c.t : 0
}

/**
 * Bilinear interpolation of table[xIndex][yIndex] at (x, y). At a node the other
 * weights are exactly zero, so grid values are reproduced exactly.
 */
export function bilinear(
  xAxis: GridAxis,
  yAxis: GridAxis,
  table: readonly (readonly number[])[],
  x: number,
  y: number,
): Result<number> {
  const mismatch = table.length !== xAxis.values.length || table.some((row) => row.length !== yAxis.values.length)
  if (mismatch) return err('OUT_OF_RANGE', 'table does not match its axes')
  const cx = locate(xAxis, x)
  if (!cx.ok) return cx
  const cy = locate(yAxis, y)
  if (!cy.ok) return cy
  let sum = 0
  table.forEach((row, r) => {
    const wx = weight(cx.value, r)
    if (wx !== 0) row.forEach((value, c) => (sum += value * wx * weight(cy.value, c)))
  })
  return ok(sum)
}
