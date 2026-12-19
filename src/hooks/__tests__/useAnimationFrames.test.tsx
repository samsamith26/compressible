// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react'
import { useRef } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useAnimationFrames } from '../useAnimationFrames'

type IoCallback = (entries: { isIntersecting: boolean }[]) => void
let ioCallback: IoCallback = () => {}
let frames = new Map<number, FrameRequestCallback>()
let nextId = 1

function stubBrowser(reduce: boolean): void {
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: reduce && q.includes('reduce'),
    addEventListener: () => {},
    removeEventListener: () => {},
  }))
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(cb: IoCallback) {
        ioCallback = cb
      }
      observe(): void {}
      disconnect(): void {}
    },
  )
  frames = new Map()
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    frames.set(nextId, cb)
    return nextId++
  })
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id))
}

function step(ms: number): void {
  const due = [...frames.values()]
  frames = new Map()
  act(() => due.forEach((f) => f(ms)))
}

function Probe({ onFrame }: { readonly onFrame: (t: number) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const animating = useAnimationFrames(ref, onFrame)
  return <div ref={ref} data-animating={String(animating)} />
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('useAnimationFrames', () => {
  it('runs while on screen, reporting elapsed seconds', () => {
    stubBrowser(false)
    const onFrame = vi.fn()
    const { container } = render(<Probe onFrame={onFrame} />)
    act(() => ioCallback([{ isIntersecting: true }]))
    expect(container.firstElementChild?.getAttribute('data-animating')).toBe('true')
    step(1000)
    step(1050)
    expect(onFrame).toHaveBeenLastCalledWith(expect.closeTo(0.05, 9))
    // A long stall (a dropped frame burst) advances at most 0.1 s, so nothing jumps.
    step(4000)
    expect(onFrame).toHaveBeenLastCalledWith(expect.closeTo(0.15, 9))
  })

  it('pauses off screen and resumes without jumping', () => {
    stubBrowser(false)
    const onFrame = vi.fn()
    const { container } = render(<Probe onFrame={onFrame} />)
    act(() => ioCallback([{ isIntersecting: true }]))
    step(0)
    step(50)
    act(() => ioCallback([{ isIntersecting: false }]))
    expect(container.firstElementChild?.getAttribute('data-animating')).toBe('false')
    act(() => ioCallback([{ isIntersecting: true }]))
    step(5000)
    step(5050)
    expect(onFrame).toHaveBeenLastCalledWith(expect.closeTo(0.1, 9))
  })

  it('returns to the rest frame (t = 0) when motion is turned off', () => {
    stubBrowser(false)
    let listener: () => void = () => {}
    let reduce = false
    vi.stubGlobal('matchMedia', () => ({
      get matches() {
        return reduce
      },
      addEventListener: (_: string, l: () => void) => {
        listener = l
      },
      removeEventListener: () => {},
    }))
    const onFrame = vi.fn()
    render(<Probe onFrame={onFrame} />)
    act(() => ioCallback([{ isIntersecting: true }]))
    step(0)
    step(50)
    reduce = true
    act(() => listener())
    expect(onFrame).toHaveBeenLastCalledWith(0)
  })

  it('never animates under prefers-reduced-motion', () => {
    stubBrowser(true)
    const onFrame = vi.fn()
    const { container } = render(<Probe onFrame={onFrame} />)
    act(() => ioCallback([{ isIntersecting: true }]))
    step(1000)
    expect(container.firstElementChild?.getAttribute('data-animating')).toBe('false')
    // Only ever the rest frame.
    expect(onFrame.mock.calls.every(([t]) => t === 0)).toBe(true)
  })
})
