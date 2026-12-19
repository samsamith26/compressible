// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { EngineCalculator } from '../EngineCalculator'
import { ENGINE_DEFAULTS, solveEngineText } from '../text'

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

function view(search = ''): SVGSVGElement {
  window.history.replaceState(null, '', `/?calc=engine${search}`)
  render(<EngineCalculator />)
  const svg = screen.getByRole('group', { name: /Nozzle and plume/ })
  if (!(svg instanceof SVGSVGElement)) throw new Error('expected the svg')
  return svg
}

const lipX = () => Number(screen.getByRole('slider', { name: /Nozzle exit lip/ }).querySelector('circle')?.getAttribute('cx'))
const originX = (svg: SVGSVGElement) => Number(svg.dataset['jetOrigin']?.split(',')[0])

/** Start and end points of each drawn shock cell path, per side. */
function cellEnds(svg: SVGSVGElement, side: string): [string, string][] {
  return [...svg.querySelectorAll(`[data-cell][data-side="${side}"]`)].map((p) => {
    const parts = (p.getAttribute('d') ?? '').slice(1).split('L')
    return [parts[0] ?? '', parts.at(-1) ?? '']
  })
}

function exitPressureKpa(): number {
  const r = solveEngineText(ENGINE_DEFAULTS)
  if (!r.ok || r.value.solution.kind !== 'choked') throw new Error('default engine should choke')
  return r.value.solution.exit.pressure / 1000
}

describe('combined nozzle and plume view', () => {
  it('draws the default over-expanded jet from the lip with connected shock cells', () => {
    const svg = view()
    expect(svg.dataset['kind']).toBe('overexpanded')
    expect(originX(svg)).toBeCloseTo(lipX(), 0)
    for (const side of ['1', '-1']) {
      const ends = cellEnds(svg, side)
      expect(ends.length).toBeGreaterThan(1)
      for (let k = 1; k < ends.length; k++) expect(ends[k]?.[0]).toBe(ends[k - 1]?.[1])
    }
    expect(screen.getByText(/Shock diamonds are standing waves/)).toBeTruthy()
  })

  it('is under-expanded at altitude, with shock cells', () => {
    const svg = view('&en.amb=alt&en.alt=20')
    expect(svg.dataset['kind']).toBe('underexpanded')
    expect(svg.querySelectorAll('[data-cell]').length).toBeGreaterThan(0)
    expect(screen.getByText(/under-expanded/i, { selector: 'p' })).toBeTruthy()
  })

  it('is a parallel jet without shocks when ideally expanded', () => {
    const svg = view(`&en.amb=pa&en.pa=${exitPressureKpa().toFixed(4)}`)
    expect(svg.dataset['kind']).toBe('ideal')
    expect(svg.querySelectorAll('[data-cell]').length).toBe(0)
    expect(screen.queryByText(/standing waves/)).toBeNull()
  })

  it('starts the jet at the separation point inside the nozzle, with a Mach disk', () => {
    const svg = view('&en.eps=60')
    expect(svg.dataset['kind']).toBe('separated')
    expect(originX(svg)).toBeLessThan(lipX() - 5)
    expect(svg.querySelector('[data-mach-disk]')).not.toBeNull()
    expect(screen.getByText('separation')).toBeTruthy()
  })

  it('starts a subsonic jet at a normal shock inside the nozzle', () => {
    const svg = view('&en.pc=3')
    expect(svg.dataset['kind']).toBe('internalShock')
    expect(originX(svg)).toBeLessThan(lipX() - 5)
    expect(svg.querySelectorAll('[data-cell]').length).toBe(0)
    expect(screen.getAllByText('normal shock').length).toBeGreaterThan(0)
  })

  it('spreads in vacuum, and has no plume when the throat is not choked', () => {
    expect(view('&en.amb=pa&en.pa=0').dataset['kind']).toBe('vacuum')
    cleanup()
    const svg = view('&en.pc=1')
    expect(svg.dataset['kind']).toBe('unchoked')
    expect(svg.querySelector('[data-jet]')).toBeNull()
    // Without a plume there is no tail to fade, so nothing hides the particles.
    expect(svg.querySelector('[data-particles]')?.closest('[mask]')).toBeNull()
  })

  it('exposes the exit lip as a slider inside a labelled group, not an image', () => {
    view()
    expect(screen.getByRole('group', { name: /Nozzle and plume/ })).toBeTruthy()
    expect(screen.getByRole('slider', { name: /Nozzle exit lip/ }).getAttribute('aria-valuetext')).toMatch(/^ε /)
  })

  it('keeps the exit lip working from the keyboard', () => {
    view()
    const lip = screen.getByRole('slider', { name: /Nozzle exit lip/ })
    fireEvent.keyDown(lip, { key: 'ArrowUp' })
    expect(Number(new URLSearchParams(window.location.search).get('en.eps'))).toBeGreaterThan(16)
  })

  it('stays still without animation support (and under reduced motion)', () => {
    const svg = view()
    expect(svg.dataset['animating']).toBe('false')
  })
})
