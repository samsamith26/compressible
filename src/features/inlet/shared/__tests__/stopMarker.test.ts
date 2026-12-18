import { describe, expect, it } from 'vitest'
import { fieldFrame } from '../frame'
import { stopMarker } from '../stopMarker'

// A short duct (H = 1, 5 long) at phone width: the duct is only ~60 px tall.
const f = fieldFrame({ x0: -0.3, x1: 5, y1: 1 }, 343, 340, true)
const endY = (d: string) => Number(d.split(' ').at(-1)?.split(',')[1])

describe('stopMarker', () => {
  it('keeps a ramp-side marker inside the duct and puts its text in the cowl band', () => {
    const m = stopMarker({ at: { x: 4, y: 0.7 }, text: 'x', side: 'above', gap: 0.3 }, f)
    const start = f.toY(0.7)
    expect(endY(m.d)).toBeLessThan(0)
    expect(start + endY(m.d)).toBeGreaterThan(f.toY(1))
    expect(m.text.y).toBeLessThan(f.toY(1))
    expect(m.text.y).toBeGreaterThanOrEqual(12)
  })

  it('drops a cowl-side marker into the duct, text in the band above the point', () => {
    const m = stopMarker({ at: { x: 3, y: 1 }, text: 'x', side: 'below', gap: 0.47 }, f)
    expect(endY(m.d)).toBeGreaterThan(0)
    expect(f.toY(1) + endY(m.d)).toBeLessThan(f.toY(1 - 0.47))
    expect(m.text.y).toBeLessThan(f.toY(1))
  })

  it('uses a fixed reach in open flow, text above, anchored inside the drawing', () => {
    const open = fieldFrame({ x0: -0.3, x1: 2, y1: 1 }, 600, 340)
    const m = stopMarker({ at: { x: 1.9, y: 0.5 }, text: 'x', side: 'above' }, open)
    expect(endY(m.d)).toBe(-56)
    expect(m.text.anchor).toBe('end')
    expect(m.text.y).toBeCloseTo(open.toY(0.5) - 62, 9)
  })
})
