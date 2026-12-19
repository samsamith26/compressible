import { describe, expect, it } from 'vitest'
import { pressureRatio, solveNozzle, type ChokedNozzle } from '@/physics'
import { jetModel, jetOrigin, type Jet, type JetInput } from '../views/jet'
import { nozzleContour } from '../views/nozzleGeometry'
import type { PlumeKind } from '../views/plume'

const G = 1.2

function jet(kind: PlumeKind, pPc: number, paPc: number, p0Pc = 1): Jet {
  const input: JetInput = { kind, origin: { x: 10, r: 4 }, pPc, p0Pc, paPc, gamma: G, length: 60 }
  return jetModel(input)
}

/** Every shock cell starts where the previous one ended, and the first starts at the origin. */
function expectConnected(j: Jet): void {
  expect(j.cells.length).toBeGreaterThan(1)
  expect(j.cells[0]?.points[0]).toEqual(j.origin)
  for (let k = 1; k < j.cells.length; k++) {
    expect(j.cells[k]?.points[0]).toEqual(j.cells[k - 1]?.points.at(-1))
  }
}

/** Every reflection point lies on the jet boundary, and each cell ends on one. */
function expectReflectionsOnBoundary(j: Jet): void {
  for (const p of j.reflections) expect(Math.abs(p.r - j.boundary(p.x))).toBeLessThan(1e-9)
  j.cells.forEach((c, k) => {
    expect(c.points.at(-1)).toEqual(j.reflections[k + 1])
  })
}

describe('jetModel: over-expanded', () => {
  const pe = 0.006
  const j = jet('overexpanded', pe, pe * 1.8)

  it('is one continuous train from the lip that touches the boundary at every reflection', () => {
    expectConnected(j)
    expectReflectionsOnBoundary(j)
  })

  it('crosses the centreline mid-cell when weak, with no Mach disk', () => {
    expect(j.machDisk).toBeNull()
    for (const c of j.cells) expect(c.points.some((p) => p.r === 0)).toBe(true)
  })

  it('pinches at each reflection and bulges between them', () => {
    const [, b1, b2] = j.reflections
    if (b1 === undefined || b2 === undefined) throw new Error('need two reflections')
    expect(b1.r).toBeLessThan(j.origin.r)
    expect(j.boundary(0.5 * (b1.x + b2.x))).toBeGreaterThan(Math.max(b1.r, b2.r))
  })

  it('gets shorter and weaker downstream', () => {
    const len = j.cells.map((c) => (c.points.at(-1)?.x ?? 0) - (c.points[0]?.x ?? 0))
    for (let k = 1; k < len.length; k++) {
      expect(len[k] ?? 0).toBeLessThan(len[k - 1] ?? 0)
      expect(j.cells[k]?.strength ?? 1).toBeLessThan(j.cells[k - 1]?.strength ?? 0)
    }
  })

  it('covers the whole plume length', () => {
    expect(j.cells.at(-1)?.points.at(-1)?.x ?? 0).toBeGreaterThanOrEqual(j.end)
  })

  it('reflects each shock from the boundary as an expansion fan', () => {
    expect(j.fans.map((f) => f.origin)).toEqual(j.reflections.slice(1))
  })

  it('pinches harder the further pe is below pa', () => {
    const strong = jet('overexpanded', pe, pe * 2.4)
    expect(strong.strength).toBeGreaterThan(j.strength)
    expect(strong.reflections[1]?.r ?? 0).toBeLessThan(j.reflections[1]?.r ?? 0)
  })

  it('starts at pe, is compressed above pa behind the first crossing, and settles towards pa', () => {
    expect(j.flow(j.origin.x).pPc).toBeCloseTo(pe, 12)
    const c0 = j.cells[0]?.points ?? []
    const mid = 0.5 * ((c0[0]?.x ?? 0) + (c0.at(-1)?.x ?? 0))
    expect(j.flow(mid).pPc).toBeGreaterThan(pe * 1.8)
    const late = Math.abs(Math.log(j.flow(j.end).pPc / (pe * 1.8)))
    expect(late).toBeLessThan(Math.abs(Math.log(pe / (pe * 1.8))) * 0.2)
  })

  it('keeps Mach and temperature isentropic with the local pressure', () => {
    const f = j.flow(j.origin.x + 7)
    expect(pressureRatio(f.mach, G)).toBeCloseTo(f.pPc, 9)
    expect(f.tTc).toBeCloseTo(1 / (1 + 0.1 * f.mach ** 2), 12)
  })
})

describe('jetModel: Mach disks', () => {
  it('replaces the first crossing with a Mach disk when strongly over-expanded', () => {
    const j = jet('separated', 0.004, 0.01)
    expectConnected(j)
    expectReflectionsOnBoundary(j)
    const disk = j.machDisk
    if (disk === null) throw new Error('expected a Mach disk')
    expect(disk.r).toBeGreaterThan(0)
    expect(disk.r).toBeLessThan(j.origin.r * 0.5)
    expect(j.cells[0]?.points).toContainEqual(disk)
    expect(j.cells[0]?.points.some((p) => p.r === 0)).toBe(false)
  })

  it('draws a barrel shock, Mach disk and bulging boundary when strongly under-expanded', () => {
    const j = jet('underexpanded', 0.05, 0.01)
    expectConnected(j)
    expectReflectionsOnBoundary(j)
    const disk = j.machDisk
    if (disk === null) throw new Error('expected a Mach disk')
    const barrel = j.cells[0]?.points ?? []
    const toDisk = barrel.slice(0, barrel.findIndex((p) => p === disk) + 1)
    expect(toDisk.length).toBeGreaterThan(3)
    expect(Math.max(...toDisk.map((p) => p.r))).toBeGreaterThan(j.origin.r * 0.98)
    expect(j.boundary(j.origin.x + 0.3 * (disk.x - j.origin.x) * 2)).toBeGreaterThan(j.origin.r * 1.2)
  })
})

describe('jetModel: under-expanded', () => {
  const j = jet('underexpanded', 0.012, 0.01)

  it('fans out from the lip, bulges, and has a continuous train without a disk', () => {
    expect(j.machDisk).toBeNull()
    expectConnected(j)
    expectReflectionsOnBoundary(j)
    expect(j.fans[0]?.origin).toEqual(j.origin)
    expect(j.fans[0]?.rays.length).toBeGreaterThanOrEqual(3)
    const b1 = j.reflections[1]
    if (b1 === undefined) throw new Error('need a reflection')
    expect(j.boundary(0.5 * (j.origin.x + b1.x))).toBeGreaterThan(j.origin.r)
  })

  it('curves the intercepting shock down to the axis', () => {
    const first = j.cells[0]?.points ?? []
    const axis = first.findIndex((p) => p.r === 0)
    expect(axis).toBeGreaterThan(2)
  })
})

describe('jetModel: shock-free plumes', () => {
  it('is a straight jet with no shocks when ideally expanded', () => {
    const j = jet('ideal', 0.01, 0.01)
    expect(j.cells).toEqual([])
    expect(j.machDisk).toBeNull()
    for (const x of [10, 30, 70]) expect(Math.abs(j.boundary(x) / 4 - 1)).toBeLessThan(0.03)
  })

  it('spreads and keeps expanding in vacuum', () => {
    const j = jet('vacuum', 0.002, 0)
    expect(j.cells).toEqual([])
    expect(j.strength).toBe(1)
    expect(j.boundary(30)).toBeGreaterThan(j.boundary(20))
    expect(j.boundary(70)).toBeGreaterThan(8)
    expect(j.flow(60).pPc).toBeLessThan(j.flow(20).pPc)
    expect(j.fans[0]?.origin).toEqual(j.origin)
  })

  it('stays subsonic after a normal shock in the nozzle', () => {
    const j = jet('internalShock', 0.4, 0.5, 0.6)
    expect(j.cells).toEqual([])
    for (const x of [10, 20, 40, 70]) expect(j.flow(x).mach).toBeLessThan(1)
    expect(j.flow(70).pPc / 0.5).toBeCloseTo(1, 2)
  })
})

describe('jetOrigin', () => {
  function nozzle(pa: number): ChokedNozzle {
    const r = solveNozzle({
      gas: { gamma: G, molarMass: 22, chamberTemperature: 3500 },
      chamberPressure: 1e6,
      throatArea: 0.01,
      areaRatio: 16,
      halfAngleDeg: 15,
      cStarEfficiency: 1,
      ambientPressure: pa,
    })
    if (!r.ok || r.value.kind !== 'choked') throw new Error('expected choked')
    return r.value
  }
  const contour = nozzleContour(16, 15)

  it('is the exit lip for an attached nozzle', () => {
    const n = nozzle(0.8 * nozzle(0).exit.pressure)
    const o = jetOrigin(contour, n, 'underexpanded', 0.08 * n.exit.pressure / 1e6, 1e6, G)
    expect(o).toEqual({ x: contour.exit.x, r: contour.exit.r, pPc: n.exit.pressure / 1e6, p0Pc: 1, at: 'lip' })
  })

  it('is the Summerfield point inside the nozzle when separated', () => {
    const pa = 4 * nozzle(0).exit.pressure
    const n = nozzle(pa)
    const o = jetOrigin(contour, n, 'separated', pa / 1e6, 1e6, G)
    expect(o.at).toBe('separation')
    expect(o.x).toBeLessThan(contour.exit.x)
    expect(o.r).toBeLessThan(contour.exit.r)
    expect(o.pPc).toBeCloseTo((0.4 * pa) / 1e6, 12)
  })

  it('is the normal shock when one stands in the nozzle', () => {
    const n = nozzle(0.5e6)
    const shock = n.shock
    if (shock === null) throw new Error('expected a shock')
    const o = jetOrigin(contour, n, 'internalShock', 0.5, 1e6, G)
    expect(o.at).toBe('shock')
    expect(o.r).toBeCloseTo(Math.sqrt(shock.areaRatio), 9)
    expect(o.p0Pc).toBeCloseTo(shock.p02P01, 12)
    expect(o.pPc).toBeCloseTo(shock.p02P01 * pressureRatio(shock.mach2, G), 12)
  })
})
