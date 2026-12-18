// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { InletCalculator } from '@/features/inlet/InletCalculator'
import { fieldFrame } from '@/features/inlet/shared/frame'
import { stopMarker } from '@/features/inlet/shared/stopMarker'
import { stopCaption } from '../stopCaption'

if (!('ResizeObserver' in globalThis)) {
  Object.defineProperty(globalThis, 'ResizeObserver', {
    value: class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    },
  })
}

afterEach(() => {
  cleanup()
  window.history.replaceState(null, '', '/')
})

describe('reflect revision review fixes', () => {
  it('counts reflections as shocks after the first, naming the shock too', () => {
    const at = { x: 4, y: 0.7 }
    expect(stopCaption({ kind: 'machReflection', at, upstreamMach: 1.37, thetaMaxDeg: 8.67 }, 4)).toBe(
      'Chain ends at reflection 4 (shock 5): Mach reflection (not modeled).',
    )
    expect(stopCaption({ kind: 'shockLimit', limit: 100 }, 100)).toMatch(/^Stopped after 100 shocks/)
  })

  it('notes the freestream still crossing the exit when only shock 1 reaches it', () => {
    window.history.replaceState(null, '', '/?calc=inlet&in.mode=reflect&rf.l=1')
    render(<InletCalculator />)
    expect(screen.getByRole('region', { name: /exit state/i }).textContent).toMatch(/ahead of it still carries region 1/)
  })

  it('keeps the caption live region mounted even with no caption line', () => {
    window.history.replaceState(null, '', '/?calc=inlet&in.mode=reflect&rf.m=1.5&rf.t=15')
    render(<InletCalculator />)
    const field = screen.getByRole('region', { name: /flow field/i })
    expect(field.querySelector('figcaption [role="status"]')).not.toBeNull()
  })

  it('keeps a cowl-side label out of the duct when the cowl is dragged near the top', () => {
    const f = fieldFrame({ x0: -0.3, x1: 5, y1: 1 }, 800, 340, true)
    // Cowl underside raised to 8 px from the top mid-drag.
    const h = f.toModel(0, 8).y
    const m = stopMarker({ at: { x: 3, y: h }, text: 'x', side: 'below', gap: 0.6 }, f)
    const markerEnd = f.toY(h) + Number(m.d.split(' ').at(-1)?.split(',')[1])
    expect(m.text.y).toBeGreaterThan(markerEnd)
  })
})
