import { describe, expect, it } from 'vitest'
import { standardAtmosphere } from '@/physics'
import { altitudeSweep, compareAll, epsSweep, ofSweep, optimumAltitude, peakOf } from '../sweeps'
import { CUSTOM, ENGINE_DEFAULTS, solveEngineText, type EngineState, type EngineText } from '../text'

function solve(patch: Partial<EngineText> = {}): EngineState {
  const r = solveEngineText({ ...ENGINE_DEFAULTS, ...patch })
  if (!r.ok) throw new Error(`${r.field}: ${r.message}`)
  return r.value
}

describe('ofSweep and peakOf', () => {
  it('spans the O/F grid and finds the Isp peak', () => {
    const points = ofSweep(solve(), 41)
    if (points === null) throw new Error('expected a sweep')
    expect(points).toHaveLength(41)
    expect(points[0]?.of).toBe(1.5)
    expect(points.at(-1)?.of).toBe(4.5)
    const peak = peakOf(solve())
    if (peak === null) throw new Error('expected a peak')
    expect(peak.of).toBeGreaterThan(1.8)
    expect(peak.of).toBeLessThan(3.2)
    for (const p of points) expect(peak.isp).toBeGreaterThanOrEqual((p.isp ?? 0) - 1e-9)
  })

  it('is unavailable for the solid and Custom', () => {
    expect(ofSweep(solve({ propellant: 'apcp' }))).toBeNull()
    expect(peakOf(solve({ propellant: CUSTOM }))).toBeNull()
  })

  it('skips unchoked points', () => {
    const points = ofSweep(solve({ pc: '1' }), 11)
    expect(points?.every((p) => p.isp === null)).toBe(true)
    expect(peakOf(solve({ pc: '1' }))).toBeNull()
  })
})

describe('altitudeSweep and optimumAltitude', () => {
  it('rises in Isp with altitude and matches the current thrust at sea level', () => {
    const s = solve()
    const points = altitudeSweep(s, 87)
    expect(points[0]?.altitudeKm).toBe(0)
    expect(points.at(-1)?.altitudeKm).toBe(86)
    for (let k = 1; k < points.length; k++) expect(points[k]?.isp ?? 0).toBeGreaterThan(points[k - 1]?.isp ?? Infinity)
    if (s.solution.kind !== 'choked') throw new Error('expected choked')
    expect(points[0]?.thrust).toBeCloseTo(s.solution.thrust, 6)
  })

  it('finds the altitude where ambient pressure equals the exit pressure', () => {
    const s = solve()
    const z = optimumAltitude(s)
    if (z === null) throw new Error('expected an optimum altitude')
    const vac = solve({ ambientMode: 'pa', pa: '0' })
    if (vac.solution.kind !== 'choked') throw new Error('expected choked')
    const atm = standardAtmosphere(z)
    expect(atm.ok && atm.value.pressurePa).toBeCloseTo(vac.solution.exit.pressure, 3)
  })

  it('has no optimum altitude when the exit pressure is above sea level', () => {
    expect(optimumAltitude(solve({ eps: '2' }))).toBeNull()
    // γ = 2 at 1 bar and ε = 1000 exits below the 0.37 Pa at 86 km.
    expect(optimumAltitude(solve({ propellant: CUSTOM, customGamma: '2', eps: '1000', pc: '1', alt: '86' }))).toBeNull()
  })
})

describe('epsSweep', () => {
  it('covers the current ε and peaks at the optimum', () => {
    const s = solve()
    const { points, max } = epsSweep(s, 60)
    expect(points[0]?.eps).toBe(1)
    expect(points.at(-1)?.eps).toBeCloseTo(max, 9)
    expect(max).toBeGreaterThanOrEqual(48)
    const best = points.reduce((a, b) => ((b.isp ?? 0) > (a.isp ?? 0) ? b : a))
    const opt = s.performance?.optimumEps ?? 0
    expect(best.eps / opt).toBeGreaterThan(0.85)
    expect(best.eps / opt).toBeLessThan(1.15)
  })

  it('caps ε at 1000 in vacuum', () => {
    expect(epsSweep(solve({ ambientMode: 'pa', pa: '0', eps: '600' }), 20).max).toBe(1000)
  })
})

describe('compareAll', () => {
  it('rates every propellant at its own peak O/F', () => {
    const rows = compareAll(solve({ ambientMode: 'pa', pa: '0' }))
    expect(rows.map((r) => r.propellant.id)).toEqual(['lox-lh2', 'lox-rp1', 'lox-ch4', 'n2o4-mmh', 'n2o-htpb', 'apcp'])
    const isp = (id: string) => rows.find((r) => r.propellant.id === id)?.isp ?? 0
    const dIsp = (id: string) => rows.find((r) => r.propellant.id === id)?.densityIsp ?? 0
    expect(isp('lox-lh2')).toBeGreaterThan(isp('lox-ch4'))
    expect(isp('lox-ch4')).toBeGreaterThan(isp('lox-rp1'))
    expect(dIsp('lox-lh2')).toBeLessThan(dIsp('lox-rp1'))
    expect(rows.find((r) => r.propellant.id === 'apcp')?.of).toBeNull()
    expect(rows.every((r) => r.error === null)).toBe(true)
  })

  it('reports rows the CEA grid cannot cover', () => {
    const rows = compareAll(solve({ propellant: CUSTOM, pc: '500' }))
    expect(rows.every((r) => r.isp === null && r.error !== null)).toBe(true)
  })
})
