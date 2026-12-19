import { describe, expect, it } from 'vitest'
import { flowModel } from '../views/flowModel'
import { fitFrame, jetEdges, motionModel, noiseTile, particles, px, textureOffset, TEXTURE_TILE } from '../views/flowMotion'
import { jetModel } from '../views/jet'
import { nozzleContour } from '../views/nozzleGeometry'

const G = 1.2
const contour = nozzleContour(16, 15)
const WIDTH = 900
const frame = fitFrame(contour, WIDTH)
const { X, worldX } = px(frame)
const jet = jetModel({ kind: 'overexpanded', origin: contour.exit, pPc: 0.006, p0Pc: 1, paPc: 0.01, gamma: G, length: (WIDTH - X(contour.exit.x)) / frame.scale })
const motion = motionModel({ contour, frame, width: WIDTH, nozzle: flowModel(G, null, null), jet, a0: 1150, jetVelocity: 2900, particles: 48 })

describe('fitFrame', () => {
  it('keeps the nozzle to about half the width and the plume running to the right edge', () => {
    expect(X(contour.exit.x)).toBeLessThanOrEqual(frame.pad + 0.52 * (WIDTH - 2 * frame.pad) + 1e-9)
    expect(X(jet.end)).toBeCloseTo(WIDTH, 6)
    expect(worldX(X(3))).toBeCloseTo(3, 12)
    expect(frame.height).toBeGreaterThanOrEqual(150)
    expect(frame.height).toBeLessThanOrEqual(330)
  })
})

describe('jetEdges', () => {
  const start = (d: string) => d.slice(1).split('L')[0]
  it('leaves the lip exactly, at every moment', () => {
    for (const t of [0, 0.7, 3.1]) {
      const e = jetEdges(motion, t)
      expect(start(e.upper)).toBe(`${X(contour.exit.x).toFixed(1)},${(frame.cy - contour.exit.r * frame.scale).toFixed(1)}`)
    }
  })

  it('ripples downstream as time passes, and differs between the two edges', () => {
    const a = jetEdges(motion, 0)
    const b = jetEdges(motion, 0.5)
    expect(a.upper).not.toBe(b.upper)
    expect(a.outline.endsWith('Z')).toBe(true)
    const tail = (d: string) => Number(d.split('L').at(-1)?.split(',')[1])
    expect(Math.abs(tail(a.upper) - frame.cy)).not.toBeCloseTo(Math.abs(tail(a.lower) - frame.cy), 1)
  })

  it('is empty without a jet', () => {
    const m = motionModel({ contour, frame, width: WIDTH, nozzle: flowModel(G, null, null), jet: null, a0: 1150, jetVelocity: 0, particles: 4 })
    expect(jetEdges(m, 1)).toEqual({ upper: '', lower: '', outline: '' })
  })
})

describe('particles', () => {
  it('stand still at t = 0 and move with time', () => {
    expect(particles(motion, 0)).toEqual(particles(motion, 0))
    expect(particles(motion, 0.3)).not.toEqual(particles(motion, 0))
  })

  it('streak longer where the flow is faster: after the throat more than in the chamber', () => {
    const len = (p: { x1: number; x2: number }) => p.x2 - p.x1
    const all = Array.from({ length: 40 }, (_, k) => particles(motion, k * 0.13)).flat()
    const chamber = all.filter((p) => p.x2 < X(contour.points[1]?.x ?? 0) && p.opacity > 0)
    const diverging = all.filter((p) => p.x2 > X(2) && p.x2 < X(contour.exit.x))
    expect(chamber.length).toBeGreaterThan(0)
    expect(diverging.length).toBeGreaterThan(0)
    const mean = (ps: typeof all) => ps.reduce((s, p) => s + len(p), 0) / ps.length
    expect(mean(diverging)).toBeGreaterThan(mean(chamber) * 5)
  })

  it('stay inside the flow', () => {
    for (const p of particles(motion, 1.1)) expect(Math.abs(p.y2 - frame.cy)).toBeLessThan(frame.cy)
  })
})

describe('texture', () => {
  it('drifts downstream and wraps every tile', () => {
    expect(textureOffset(motion, 0)).toBe(0)
    expect(textureOffset(motion, 0.1)).toBeGreaterThan(0)
    expect(textureOffset(motion, 1000)).toBeLessThan(TEXTURE_TILE)
    expect(noiseTile('#17191d')).toMatch(/^data:image\/svg\+xml,.*feTurbulence/)
  })
})
