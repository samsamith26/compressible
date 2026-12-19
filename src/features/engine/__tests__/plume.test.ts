import { describe, expect, it } from 'vitest'
import { solveNozzle, type ChokedNozzle } from '@/physics'
import { plumeKind, plumeStrength } from '../views/plume'

function nozzle(pa: number): ChokedNozzle {
  const r = solveNozzle({
    gas: { gamma: 1.21, molarMass: 22.7, chamberTemperature: 3600 },
    chamberPressure: 70e5,
    throatArea: 0.01,
    areaRatio: 16,
    halfAngleDeg: 15,
    cStarEfficiency: 1,
    ambientPressure: pa,
  })
  if (!r.ok || r.value.kind !== 'choked') throw new Error('expected choked')
  return r.value
}

describe('plumeKind', () => {
  const pe = nozzle(0).exit.pressure
  it('follows the regime, separation and vacuum', () => {
    expect(plumeKind(nozzle(0), 0)).toBe('vacuum')
    expect(plumeKind(nozzle(pe / 2), pe / 2)).toBe('underexpanded')
    expect(plumeKind(nozzle(pe), pe)).toBe('ideal')
    expect(plumeKind(nozzle(pe * 2), pe * 2)).toBe('overexpanded')
    expect(plumeKind(nozzle(pe * 3), pe * 3)).toBe('separated')
    expect(plumeKind(nozzle(0.3 * 70e5), 0.3 * 70e5)).toBe('internalShock')
  })

  it('grades how far off design the exit is', () => {
    expect(plumeStrength(nozzle(pe), pe)).toBeCloseTo(0, 9)
    expect(plumeStrength(nozzle(pe * 10), pe * 10)).toBeCloseTo(1, 6)
    expect(plumeStrength(nozzle(0), 0)).toBe(1)
  })
})
