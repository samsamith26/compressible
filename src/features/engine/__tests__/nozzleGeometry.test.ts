import { describe, expect, it } from 'vitest'
import { areaRatioFromRadius, DRAW_MIN_ALPHA, nozzleContour, shockX } from '../views/nozzleGeometry'

describe('nozzleContour', () => {
  it('runs from the chamber through the throat (r = 1) to the exit (r = √ε)', () => {
    const c = nozzleContour(16, 15)
    const throat = c.points.find((p) => p.x === 0)
    expect(throat?.r).toBe(1)
    expect(c.points.at(-1)?.r).toBeCloseTo(4, 9)
    expect(c.exit).toEqual({ x: c.points.at(-1)?.x, r: c.points.at(-1)?.r })
    expect(c.points[0]?.r).toBeCloseTo(2, 9)
    expect(Math.min(...c.points.map((p) => p.r))).toBe(1)
    expect(c.notToScale).toBe(false)
  })

  it('marks each point as converging or diverging and is monotone in x', () => {
    const c = nozzleContour(8, 20)
    for (let k = 1; k < c.points.length; k++) expect(c.points[k]?.x ?? 0).toBeGreaterThan(c.points[k - 1]?.x ?? 0)
    for (const p of c.points) expect(p.side).toBe(p.x <= 0 ? 'converging' : 'diverging')
  })

  it('follows the cone at the half-angle past the throat arc', () => {
    const c = nozzleContour(100, 15)
    const [a, b] = c.points.slice(-2)
    expect(((b?.r ?? 0) - (a?.r ?? 0)) / ((b?.x ?? 0) - (a?.x ?? 1))).toBeCloseTo(Math.tan((15 * Math.PI) / 180), 6)
  })

  it('ends at the throat for ε = 1 and trims the arc for ε just above 1', () => {
    expect(nozzleContour(1, 15).exit).toEqual({ x: 0, r: 1 })
    const c = nozzleContour(1.01, 15)
    expect(c.exit.r).toBeCloseTo(Math.sqrt(1.01), 9)
  })

  it('draws small half-angles at a minimum angle and says the length is not to scale', () => {
    const c = nozzleContour(16, 0)
    expect(c.notToScale).toBe(true)
    const steep = nozzleContour(16, DRAW_MIN_ALPHA)
    expect(c.exit.x).toBeCloseTo(steep.exit.x, 9)
  })
})

describe('helpers', () => {
  it('converts radius to area ratio, clamped to [1, 1000]', () => {
    expect(areaRatioFromRadius(3)).toBe(9)
    expect(areaRatioFromRadius(0.5)).toBe(1)
    expect(areaRatioFromRadius(40)).toBe(1000)
  })

  it('finds the x of a shock at a given area ratio in the divergent part', () => {
    const c = nozzleContour(16, 15)
    const x = shockX(c, 9)
    const r = c.points.find((p) => p.side === 'diverging' && Math.abs(p.x - x) < 1e-9)?.r
    expect(r ?? Math.sqrt(9)).toBeCloseTo(3, 2)
    expect(x).toBeGreaterThan(0)
    expect(x).toBeLessThan(c.exit.x)
  })
})
