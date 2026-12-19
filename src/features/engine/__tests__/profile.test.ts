import { describe, expect, it } from 'vitest'
import { solveNozzle, type ChokedNozzle } from '@/physics'
import { nozzleContour } from '../views/nozzleGeometry'
import { flowModel } from '../views/flowModel'
import { pressureProfile } from '../views/profile'

function nozzle(paPc: number): ChokedNozzle {
  const r = solveNozzle({
    gas: { gamma: 1.21, molarMass: 22.7, chamberTemperature: 3600 },
    chamberPressure: 70e5,
    throatArea: 0.01,
    areaRatio: 16,
    halfAngleDeg: 15,
    cStarEfficiency: 1,
    ambientPressure: paPc * 70e5,
  })
  if (!r.ok || r.value.kind !== 'choked') throw new Error('expected choked')
  return r.value
}

describe('pressureProfile', () => {
  const contour = nozzleContour(16, 15)

  it('starts near pc, passes the critical ratio at the throat and ends at pe', () => {
    const n = nozzle(0)
    const prof = pressureProfile(contour, flowModel(1.21, null, null), null, 0)
    expect(prof.points[0]?.pPc ?? 0).toBeGreaterThan(0.98)
    const throat = prof.points.find((p) => p.x === 0)
    expect(throat?.pPc).toBeCloseTo((2 / 2.21) ** (1.21 / 0.21), 9)
    expect(prof.points.at(-1)?.pPc).toBeCloseTo(n.exit.pressure / 70e5, 9)
    expect(prof.crossingX).toBeNull()
    expect(prof.shock).toBeNull()
  })

  it('marks where the wall pressure falls to ambient when over-expanded', () => {
    const n = nozzle(0)
    const paPc = (2 * n.exit.pressure) / 70e5
    const prof = pressureProfile(contour, flowModel(1.21, null, null), null, paPc)
    expect(prof.crossingX).not.toBeNull()
    expect(prof.crossingX ?? 0).toBeGreaterThan(0)
    expect(prof.crossingX ?? Infinity).toBeLessThan(contour.exit.x)
  })

  it('jumps up at an internal shock and ends at pa', () => {
    const n = nozzle(0.3)
    const prof = pressureProfile(contour, flowModel(1.21, n.shock, null), n.shock, 0.3)
    expect(prof.shock).not.toBeNull()
    expect(prof.shock?.after ?? 0).toBeGreaterThan(prof.shock?.before ?? Infinity)
    expect(prof.points.at(-1)?.pPc).toBeCloseTo(0.3, 6)
  })
})
