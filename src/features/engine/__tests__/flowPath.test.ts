import { describe, expect, it } from 'vitest'
import { flowModel } from '../views/flowModel'
import { flowStations, radiusAt, transit, xAtTau } from '../views/flowPath'
import { jetModel } from '../views/jet'
import { nozzleContour } from '../views/nozzleGeometry'
import { ripple } from '../views/ripple'

const G = 1.2
const contour = nozzleContour(16, 15)
const lip = contour.exit

describe('flowStations', () => {
  const nozzle = flowModel(G, null, null)
  const jet = jetModel({ kind: 'overexpanded', origin: lip, pPc: 0.006, p0Pc: 1, paPc: 0.01, gamma: G, length: 40 })
  const st = flowStations(contour, nozzle, jet)

  it('runs from the chamber through the nozzle and out to the end of the plume, in order', () => {
    expect(st[0]?.x).toBe(contour.points[0]?.x)
    expect(st.at(-1)?.x).toBeCloseTo(jet.end, 9)
    for (let k = 1; k < st.length; k++) expect(st[k]?.x ?? 0).toBeGreaterThanOrEqual(st[k - 1]?.x ?? 0)
  })

  it('follows the wall in the nozzle and the jet boundary in the plume', () => {
    const inPlume = st.filter((s) => s.x > lip.x)
    expect(inPlume.length).toBeGreaterThan(20)
    for (const s of inPlume) expect(s.r).toBeCloseTo(jet.boundary(s.x), 12)
    expect(radiusAt(st, 0)).toBeCloseTo(1, 6)
  })

  it('is slow in the chamber, sonic-fast after the throat, fastest past the exit', () => {
    const speed = (x: number) => st.reduce((best, s) => (Math.abs(s.x - x) < Math.abs(best.x - x) ? s : best)).speed
    expect(speed(contour.points[0]?.x ?? 0)).toBeLessThan(0.2)
    expect(speed(0)).toBeGreaterThan(0.85)
    expect(speed(lip.x - 0.01)).toBeGreaterThan(1.5)
  })

  it('starts the jet inside the nozzle when it separates', () => {
    const sep = jetModel({ kind: 'separated', origin: { x: lip.x - 3, r: 3.2 }, pPc: 0.004, p0Pc: 1, paPc: 0.01, gamma: G, length: 40 })
    const s2 = flowStations(contour, nozzle, sep)
    expect(radiusAt(s2, lip.x - 1)).toBeCloseTo(sep.boundary(lip.x - 1), 6)
    expect(radiusAt(s2, lip.x - 1)).toBeLessThan(lip.r - 0.5)
  })

  it('ends at the exit when there is no plume', () => {
    const s3 = flowStations(contour, nozzle, null)
    expect(s3.at(-1)?.x).toBe(lip.x)
  })
})

describe('transit', () => {
  it('takes time inversely proportional to speed', () => {
    const stations = [
      { x: 0, r: 1, flow: null, speed: 1 },
      { x: 1, r: 1, flow: null, speed: 1 },
      { x: 2, r: 1, flow: null, speed: 4 },
      { x: 3, r: 1, flow: null, speed: 4 },
    ]
    const t = transit(stations)
    expect(t.total).toBeCloseTo(1 + 0.625 + 0.25, 9)
    expect(xAtTau(t, 0)).toBe(0)
    expect(xAtTau(t, 0.5)).toBeCloseTo(0.5, 9)
    expect(xAtTau(t, t.total)).toBeCloseTo(3, 9)
    // Wraps around: particles leave the end and re-enter at the chamber.
    expect(xAtTau(t, t.total + 0.5)).toBeCloseTo(0.5, 9)
  })

  it('never stalls on a zero speed', () => {
    const t = transit([
      { x: 0, r: 1, flow: null, speed: 0 },
      { x: 1, r: 1, flow: null, speed: 0 },
    ])
    expect(Number.isFinite(t.total)).toBe(true)
  })
})

describe('ripple', () => {
  it('is zero at the jet origin and grows downstream within its envelope', () => {
    for (const phase of [0, 0.3, 1.7]) {
      expect(ripple(0, phase, 1)).toBe(0)
      for (const xi of [0.1, 0.5, 0.9]) expect(Math.abs(ripple(xi, phase, 1))).toBeLessThanOrEqual(xi ** 1.5 + 1e-12)
    }
    const rms = (xi: number) => Math.sqrt(Array.from({ length: 50 }, (_, k) => ripple(xi, k / 50, 2) ** 2).reduce((a, b) => a + b) / 50)
    expect(rms(0.8)).toBeGreaterThan(rms(0.2) * 3)
  })

  it('travels downstream as the phase advances', () => {
    // The dominant wavelength moves the pattern to larger ξ as the phase grows.
    const crest = (phase: number) => {
      let best = 0
      for (let k = 0; k <= 400; k++) {
        const xi = 0.55 + (0.3 * k) / 400
        if (ripple(xi, phase, 0) / xi ** 1.5 > ripple(best || 0.55, phase, 0) / (best || 0.55) ** 1.5) best = xi
      }
      return best
    }
    expect(crest(0.02)).toBeGreaterThan(crest(0))
  })

  it('differs between the two edges (different seeds)', () => {
    expect(ripple(0.6, 0.2, 0)).not.toBeCloseTo(ripple(0.6, 0.2, 2.4), 3)
  })
})
