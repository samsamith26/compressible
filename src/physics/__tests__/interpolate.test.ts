import { describe, expect, it } from 'vitest'
import { bilinear, locate, type GridAxis } from '../interpolate'
import { expectBounds, expectError, expectRel, unwrap } from './helpers'

const OF: GridAxis = { values: [3, 4, 5, 6], name: 'O/F' }
const PC: GridAxis = { values: [1, 10, 100], name: 'pc', log: true }
// f(x, y) = 2x + 3·log10(y) + 1 is bilinear in (x, ln y), so interpolation is exact.
const f = (x: number, y: number) => 2 * x + 3 * Math.log10(y) + 1
const TABLE = OF.values.map((x) => PC.values.map((y) => f(x, y)))

describe('locate', () => {
  it('finds the cell and fraction', () => {
    expect(unwrap(locate(OF, 4.25))).toEqual({ i: 1, t: 0.25 })
    expect(unwrap(locate(OF, 3))).toEqual({ i: 0, t: 0 })
    expect(unwrap(locate(OF, 6))).toEqual({ i: 2, t: 1 })
  })

  it('uses log spacing on a log axis', () => {
    const c = unwrap(locate(PC, Math.sqrt(10)))
    expect(c.i).toBe(0)
    expectRel(c.t, 0.5, 1e-12)
  })

  it('names the axis and its range when outside', () => {
    const r = locate(OF, 8.5)
    expectError(r, 'OUT_OF_RANGE')
    expectBounds(r, [3, 6])
    if (!r.ok) expect(r.error.message).toBe('O/F must be between 3 and 6')
    expectError(locate(OF, 2.99), 'OUT_OF_RANGE')
    expectError(locate(OF, NaN), 'NOT_FINITE')
  })

  it('accepts anything on a one-point axis', () => {
    const single: GridAxis = { values: [7], name: 'O/F' }
    expect(unwrap(locate(single, 123))).toEqual({ i: 0, t: 0 })
    expect(unwrap(locate(single, Number.NaN))).toEqual({ i: 0, t: 0 })
  })
})

describe('bilinear', () => {
  it('reproduces every grid node exactly', () => {
    OF.values.forEach((x, i) =>
      PC.values.forEach((y, j) => expect(unwrap(bilinear(OF, PC, TABLE, x, y))).toBe(TABLE[i]?.[j])),
    )
  })

  it('is exact for functions bilinear in (x, ln y)', () => {
    for (const [x, y] of [[3.3, 2], [5.5, 55], [4, 31.6], [6, 1.5]]) {
      expectRel(unwrap(bilinear(OF, PC, TABLE, x ?? 0, y ?? 0)), f(x ?? 0, y ?? 0), 1e-12)
    }
  })

  it('interpolates a one-row table along y only', () => {
    const solid: GridAxis = { values: [0], name: 'O/F' }
    const row = [[10, 20, 30]]
    expectRel(unwrap(bilinear(solid, PC, row, 99, Math.sqrt(10))), 15, 1e-12)
  })

  it('passes axis errors through', () => {
    expectError(bilinear(OF, PC, TABLE, 9, 10), 'OUT_OF_RANGE')
    const r = bilinear(OF, PC, TABLE, 4, 1000)
    if (!r.ok) expect(r.error.message).toBe('pc must be between 1 and 100')
    else throw new Error('expected an error')
  })

  it('rejects a table that does not match its axes', () => {
    expectError(bilinear(OF, PC, [[1, 2, 3]], 4, 10), 'OUT_OF_RANGE')
    expectError(bilinear(OF, PC, OF.values.map(() => [1]), 4, 10), 'OUT_OF_RANGE')
  })
})
