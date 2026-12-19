// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { EngineCalculator } from '../EngineCalculator'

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
const field = (name: RegExp) => screen.getByRole('textbox', { name })

describe('Engine tab', () => {
  it('opens on the default engine with its regime and readout', () => {
    open()
    expect(screen.getByRole('combobox', { name: 'Propellant' })).toHaveProperty('value', 'lox-rp1')
    expect(screen.getByText('Over-expanded.')).toBeTruthy()
    expect(screen.getByTitle('thrust')).toBeTruthy()
    expect(screen.getByText(/Ideal-nozzle results run a few percent above real engines/)).toBeTruthy()
    expect(screen.getByText(/Against CEA/)).toBeTruthy()
  })

  it('shows an invalid pc under the field, mirrors it to the URL and dims the results', () => {
    open()
    fireEvent.change(field(/^pc/), { target: { value: '0' } })
    expect(param('en.pc')).toBe('0')
    expect(screen.getByText('pc must be greater than 0 and at most 1000 bar')).toBeTruthy()
    expect(document.querySelector('[aria-busy="true"]')).not.toBeNull()
  })

  it('replaces results with the unchoked notice at 1 bar at sea level', () => {
    open('&en.pc=1')
    expect(screen.getByText('The throat is not choked.')).toBeTruthy()
    expect(screen.queryByText('Over-expanded.')).toBeNull()
  })

  it('round-trips inputs through the URL', () => {
    open('&en.p=lox-lh2&en.of=6&en.pc=206&en.eps=69&en.x=frozen&en.amb=pa&en.pa=0')
    expect(screen.getByRole('combobox', { name: 'Propellant' })).toHaveProperty('value', 'lox-lh2')
    expect(field(/^O\/F/)).toHaveProperty('value', '6')
    expect(screen.getByText('Under-expanded.')).toBeTruthy()
  })

  it('labels the Tc override as decoupled from chemistry', () => {
    open()
    expect(screen.getByText('manual: decoupled from chemistry')).toBeTruthy()
    fireEvent.change(field(/^Tc override/), { target: { value: '3000' } })
    expect(param('en.tc')).toBe('3000')
    expect(screen.getByText('No CEA value: Tc is set by hand.')).toBeTruthy()
  })

  it('hides O/F for the solid and shows custom fields for Custom', () => {
    open('&en.p=apcp')
    expect(screen.queryByRole('textbox', { name: /^O\/F/ })).toBeNull()
    cleanup()
    open('&en.p=custom')
    expect(field(/^MW/)).toBeTruthy()
    expect(screen.getByText('No CEA value for a custom gas.')).toBeTruthy()
  })

  it('switches the segmented controls with the keyboard', () => {
    open()
    const frozen = screen.getByRole('radio', { name: 'Frozen' })
    fireEvent.keyDown(frozen, { key: 'ArrowRight' })
    expect(param('en.x')).toBe('equilibrium')
    fireEvent.click(screen.getByRole('radio', { name: 'Pressure' }))
    expect(param('en.amb')).toBe('pa')
  })

  it('shades the oxidizer-rich side past stoichiometric in the slider and both O/F charts, with a note', () => {
    const { container } = open()
    expect(container.querySelectorAll('[data-band]').length).toBe(2)
    expect(container.querySelector('[data-ox-rich]')).not.toBeNull()
    expect(screen.getAllByText(/Oxidizer-rich: lower Isp and very corrosive; main chambers run fuel-rich./).length).toBe(2)
    expect(screen.getByText('oxidizer-rich')).toBeTruthy()
  })

  it('has no oxidizer-rich shading for the solid', () => {
    const { container } = open('&en.p=apcp')
    expect(container.querySelector('[data-band]')).toBeNull()
    expect(container.querySelector('[data-ox-rich]')).toBeNull()
    expect(screen.queryByText(/Oxidizer-rich:/)).toBeNull()
  })
})
