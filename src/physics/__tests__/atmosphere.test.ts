import { describe, expect, it } from 'vitest'
import { ATMOSPHERE_MAX_KM, standardAtmosphere } from '../atmosphere'
import { expectBounds, expectError, expectRel, unwrap } from './helpers'

describe('standardAtmosphere (US Standard Atmosphere 1976)', () => {
  it('gives sea-level conditions at 0 km', () => {
    const a = unwrap(standardAtmosphere(0))
    expect(a.altitudeKm).toBe(0)
    expectRel(a.pressurePa, 101325, 1e-9)
    expectRel(a.temperatureK, 288.15, 1e-12)
    expectRel(a.densityKgM3, 1.225, 1e-4)
  })

  it('matches the published table at geometric altitudes', () => {
    const cases: readonly (readonly [number, number, number])[] = [
      [10, 26500, 223.25],
      [20, 5529.3, 216.65],
      [30, 1197.0, 226.51],
      [50, 79.779, 270.65],
      [70, 5.2209, 219.59],
    ]
    for (const [z, p, t] of cases) {
      const a = unwrap(standardAtmosphere(z))
      expectRel(a.pressurePa, p, 5e-4)
      expectRel(a.temperatureK, t, 2e-4)
    }
  })

  it('reaches 0.3734 Pa at the 86 km top', () => {
    expect(ATMOSPHERE_MAX_KM).toBe(86)
    const a = unwrap(standardAtmosphere(86))
    expectRel(a.pressurePa, 0.3734, 2e-3)
    expectRel(a.temperatureK, 186.87, 1e-3)
  })

  it('is continuous across layer boundaries', () => {
    // Geometric altitudes of the geopotential layer bases 11, 20, 32, 47, 51, 71 km.
    const r0 = 6356.766
    for (const h of [11, 20, 32, 47, 51, 71]) {
      const z = (r0 * h) / (r0 - h)
      const below = unwrap(standardAtmosphere(z - 1e-9))
      const above = unwrap(standardAtmosphere(z + 1e-9))
      expectRel(below.pressurePa, above.pressurePa, 1e-8)
      expectRel(below.temperatureK, above.temperatureK, 1e-8)
    }
  })

  it('decreases in pressure monotonically', () => {
    let last = Infinity
    for (let z = 0; z <= 86; z += 0.5) {
      const p = unwrap(standardAtmosphere(z)).pressurePa
      expect(p).toBeLessThan(last)
      last = p
    }
  })

  it('rejects altitudes outside 0–86 km and non-finite input', () => {
    const below = standardAtmosphere(-1)
    expectError(below, 'OUT_OF_RANGE')
    expectBounds(below, [0, 86])
    if (!below.ok) expect(below.error.message).toBe('altitude must be between 0 and 86')
    expectError(standardAtmosphere(86.01), 'OUT_OF_RANGE')
    expectError(standardAtmosphere(NaN), 'NOT_FINITE')
  })
})
