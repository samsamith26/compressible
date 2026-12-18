// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { InletCalculator } from '../InletCalculator'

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
  window.history.replaceState(null, '', `/?calc=inlet${search}`)
  return render(<InletCalculator />)
}

const param = (key: string) => new URLSearchParams(window.location.search).get(key)

function regionRows(): HTMLElement[] {
  return within(screen.getByRole('table', { name: /regions/i })).getAllByRole('row').slice(1)
}

describe('Inlet modes', () => {
  it('starts in ramp series with its explanation and the modelling note', () => {
    open()
    expect(screen.getByRole('radio', { name: 'Ramp series' }).getAttribute('aria-checked')).toBe('true')
    expect(screen.getByText('External compression: the shocks focus toward the cowl lip.')).toBeTruthy()
    expect(screen.getByText(/Shock–boundary-layer interaction at reflections is ignored/)).toBeTruthy()
  })

  it('explains the tradeoff between the two modes under the switch', () => {
    open()
    const note = screen.getByText(/compresses ahead of the cowl/)
    expect(note.textContent).toMatch(/stable, but higher cowl drag/)
    expect(note.textContent).toMatch(/inside the duct/)
    expect(note.textContent).toMatch(/can unstart/)
    fireEvent.click(screen.getByRole('radio', { name: 'Reflecting shocks' }))
    expect(screen.getByText(/compresses ahead of the cowl/)).toBeTruthy()
  })

  it('switches to reflecting shocks, writes the mode, and keeps the ramp inputs', () => {
    open('&in.t=8,9,10')
    fireEvent.click(screen.getByRole('radio', { name: 'Reflecting shocks' }))
    expect(param('in.mode')).toBe('reflect')
    expect(screen.getByText('Internal compression: the shock bounces inside the duct.')).toBeTruthy()
    expect(param('in.t')).toBe('8,9,10')
    fireEvent.click(screen.getByRole('radio', { name: 'Ramp series' }))
    expect(screen.getByRole<HTMLInputElement>('textbox', { name: /ramp 2 angle/ }).value).toBe('9')
  })
})

describe('Reflecting shocks view', () => {
  it('shows the default chain: five regions ending at p0/p01 0.912…', () => {
    open('&in.mode=reflect')
    const rows = regionRows()
    expect(rows).toHaveLength(5)
    expect(within(rows[4]!).getAllByRole('cell')[7]?.textContent).toMatch(/^0\.912/)
  })

  it('opens with no failure: the duct ends after three reflections', () => {
    open('&in.mode=reflect')
    expect(screen.queryByText(/Mach reflection/i)).toBeNull()
    expect(screen.queryByText(/Chain ends at reflection/)).toBeNull()
    expect(within(screen.getByRole('radiogroup', { name: 'Selected shock' })).getAllByRole('radio')).toHaveLength(4)
  })

  it('marks a failed reflection with one caption line and no banner', () => {
    open('&in.mode=reflect&rf.l=5')
    expect(screen.queryByText(/Regular reflection impossible/i)).toBeNull()
    const field = screen.getByRole('region', { name: /flow field/i })
    // The only status line about it is the caption's, inside the flow field.
    const mentions = screen.queryAllByRole('status').filter((n) => /Mach reflection/.test(n.textContent ?? ''))
    expect(mentions).toHaveLength(1)
    expect(field.contains(mentions[0]!)).toBe(true)
    expect(field.textContent).toContain('Chain ends at reflection 4 (shock 5): Mach reflection (not modeled).')
  })

  it('explains the failed reflection only in its own shock detail', () => {
    open('&in.mode=reflect&rf.l=5')
    const failure = /regular reflection is impossible/i
    expect(screen.getByRole('region', { name: /shock 1 detail/i }).textContent).not.toMatch(failure)
    fireEvent.click(screen.getByRole('radio', { name: 'Shock 5' }))
    const detail = screen.getByRole('region', { name: /shock 5 detail/i }).textContent ?? ''
    expect(detail).toMatch(failure)
    expect(detail).toMatch(/incoming M = 1\.373/)
    expect(detail).toMatch(/θ = 10°/)
    expect(detail).toMatch(/θmax = 8\.67°/)
    expect(detail).toContain('To keep regular reflections, shorten the duct, lower θ, or raise the cowl.')
    fireEvent.click(screen.getByRole('radio', { name: 'Shock 4' }))
    expect(screen.getByRole('region', { name: /shock 4 detail/i }).textContent).not.toMatch(failure)
    expect(screen.queryByText(/To keep regular reflections/)).toBeNull()
  })

  it('reads out the flow leaving the duct', () => {
    open('&in.mode=reflect')
    const exit = screen.getByRole('region', { name: /exit state/i })
    expect(exit.textContent).toMatch(/leaving the duct, behind shock 4/i)
    for (const label of ['M', 'p/p₁', 'T/T₁', 'p₀/p₀₁']) expect(within(exit).getByText(label)).toBeTruthy()
    expect(exit.textContent).toMatch(/M \(Mach number\)1\.3726/)
    expect(exit.textContent).toMatch(/10\.945/)
    expect(exit.textContent).toMatch(/T\/T₁ [^)]*\)2\.0337/)
    expect(exit.textContent).toMatch(/0\.91248/)
  })

  it('labels the readout as the last regular region when the chain fails first', () => {
    open('&in.mode=reflect&rf.l=5')
    const exit = screen.getByRole('region', { name: /exit state/i })
    expect(exit.textContent).toMatch(/last regular region \(region 5\)/i)
    expect(exit.textContent).not.toMatch(/leaving the duct/i)
  })

  it('puts every stop note under the drawing, so a drag never moves it (Review Focus: layout shift)', () => {
    const before = (a: Node, b: Node) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
    open('&in.mode=reflect')
    const field = screen.getByRole('region', { name: /flow field/i })
    const caption = field.querySelector('figcaption')
    expect(caption?.textContent).toContain('Shock 4 reaches the end of the channel before the opposite wall.')
    cleanup()
    open('&in.mode=reflect&rf.m=1.5&rf.t=15')
    const bow = screen.getAllByRole('status').find((n) => /bow shock/i.test(n.textContent ?? ''))
    expect(bow).toBeTruthy()
    expect(before(screen.getByRole('region', { name: /flow field/i }), bow!)).toBe(true)
  })

  it('steps the ramp angle with the arrow keys on its handle', () => {
    open('&in.mode=reflect')
    fireEvent.keyDown(screen.getByRole('slider', { name: 'Ramp angle handle' }), { key: 'ArrowUp' })
    expect(param('rf.t')).toBe('10.5')
    fireEvent.keyDown(screen.getByRole('slider', { name: 'Cowl height handle' }), { key: 'ArrowUp' })
    expect(param('rf.h')).toBe('1.05')
    fireEvent.keyDown(screen.getByRole('slider', { name: 'Channel end handle' }), { key: 'ArrowLeft' })
    expect(param('rf.l')).toBe('3.75')
  })

  it('reports a bow shock at the leading edge (Review Focus 5)', () => {
    open('&in.mode=reflect&rf.m=1.5&rf.t=15')
    const notes = screen.getAllByRole('status').map((s) => s.textContent ?? '')
    expect(notes.some((t) => /bow shock/i.test(t) && /leading edge/i.test(t))).toBe(true)
    expect(notes.some((t) => /Mach reflection forms here/i.test(t))).toBe(false)
    expect(regionRows()).toHaveLength(1)
  })

  it('validates its inputs inline', () => {
    open('&in.mode=reflect&rf.h=0')
    expect(screen.getByText('H must be greater than 0 and at most 5')).toBeTruthy()
  })

  it('shows any shock with the shared shock detail', () => {
    open('&in.mode=reflect')
    fireEvent.click(screen.getByRole('radio', { name: 'Shock 2' }))
    expect(param('rf.sel')).toBe('2')
    expect(screen.getByRole('region', { name: /shock 2 detail/i }).textContent).toContain('M₁ = 2.505')
  })
})
