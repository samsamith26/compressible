// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { EngineCalculator } from '../EngineCalculator'
import { exitAreaText } from '../useEngine'
import { flowModel } from '../views/flowModel'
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

function open(search = '') {
  window.history.replaceState(null, '', `/?calc=engine${search}`)
  return render(<EngineCalculator />)
}
const param = (key: string) => new URLSearchParams(window.location.search).get(key)

describe('review fixes', () => {
  it('keeps a valid O/F when the propellant changes', () => {
    open()
    fireEvent.change(screen.getByRole('combobox', { name: 'Propellant' }), { target: { value: 'lox-lh2' } })
    const of = Number(param('en.of'))
    expect(of).toBeGreaterThanOrEqual(3)
    expect(of).toBeLessThanOrEqual(8)
    expect(document.querySelector('[aria-invalid="true"]')).toBeNull()
  })

  it('keeps an in-range O/F as typed', () => {
    open('&en.p=lox-ch4&en.of=3')
    fireEvent.change(screen.getByRole('combobox', { name: 'Propellant' }), { target: { value: 'lox-rp1' } })
    expect(param('en.of')).toBe('3')
  })

  it('carries ε into the exit area and altitude into pressure when the entry mode switches', () => {
    open('&en.eps=40&en.alt=20')
    fireEvent.click(screen.getByRole('radio', { name: 'Exit area' }))
    expect(Number(param('en.ae'))).toBe(20000)
    fireEvent.click(screen.getByRole('radio', { name: 'Pressure' }))
    expect(Number(param('en.pa'))).toBeCloseTo(5.5293, 3)
    fireEvent.click(screen.getByRole('radio', { name: 'Altitude' }))
    expect(Number(param('en.alt'))).toBeCloseTo(20, 2)
    fireEvent.click(screen.getByRole('radio', { name: 'Area ratio ε' }))
    expect(Number(param('en.eps'))).toBe(40)
  })

  it('writes an exit area that always passes the range check', () => {
    expect(exitAreaText(1, '1.2344')).toBe('1.2344')
    expect(Number(exitAreaText(1000, '1.2344'))).toBeLessThanOrEqual(1234.4)
    expect(exitAreaText(16, '500')).toBe('8000')
    expect(exitAreaText(2, 'junk')).toBeNull()
  })

  it('falls back to the default propellant for an unknown id', () => {
    const r = solveEngineText({ ...ENGINE_DEFAULTS, propellant: 'lox-ch4x' })
    expect(r.ok && r.value.setup.propellant?.id).toBe('lox-rp1')
  })
})

describe('flowModel', () => {
  it('is subsonic throughout an unchoked nozzle, reaching pa at the exit', () => {
    const at = flowModel(1.2, null, { eps: 16, paPc: 0.9996 })
    const exit = at(16, 'diverging')
    expect(exit?.pPc).toBeCloseTo(0.9996, 9)
    const throat = at(1, 'converging')
    expect(throat?.mach ?? 1).toBeLessThan(1)
    expect(at(4, 'diverging')?.mach ?? 1).toBeLessThan(throat?.mach ?? 0)
  })

  it('is the choked flow otherwise', () => {
    const at = flowModel(1.4, null, null)
    expect(at(25, 'diverging')?.mach).toBeCloseTo(5, 9)
  })
})
