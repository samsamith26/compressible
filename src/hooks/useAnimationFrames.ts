import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react'

const REDUCE = '(prefers-reduced-motion: reduce)'

function subscribeReduced(onChange: () => void): () => void {
  if (typeof matchMedia !== 'function') return () => {}
  const mq = matchMedia(REDUCE)
  mq.addEventListener('change', onChange)
  return () => mq.removeEventListener('change', onChange)
}

const reducedNow = () => typeof matchMedia === 'function' && matchMedia(REDUCE).matches

/**
 * Calls `onFrame(seconds)` on every animation frame while the element is on screen, unless the
 * user prefers reduced motion. Time pauses while off screen (and while the tab is hidden, as
 * browsers stop frames then), so motion resumes where it left off. Returns whether it is running.
 * Without IntersectionObserver or requestAnimationFrame it never runs.
 */
export function useAnimationFrames(ref: RefObject<Element | null>, onFrame: (seconds: number) => void): boolean {
  const reduced = useSyncExternalStore(subscribeReduced, reducedNow, () => true)
  const [visible, setVisible] = useState(false)
  const callback = useRef(onFrame)
  const elapsed = useRef(0)

  // Before paint, so a frame never runs the previous render's callback (stale geometry).
  useLayoutEffect(() => {
    callback.current = onFrame
  })

  // Turning motion off returns the drawing to its rest frame.
  useEffect(() => {
    if (!reduced) return
    elapsed.current = 0
    callback.current(0)
  }, [reduced])

  useEffect(() => {
    const el = ref.current
    if (el === null || typeof IntersectionObserver !== 'function') return
    const io = new IntersectionObserver((entries) => {
      const last = entries.at(-1)
      if (last !== undefined) setVisible(last.isIntersecting)
    })
    io.observe(el)
    return () => io.disconnect()
  }, [ref])

  const running = visible && !reduced && typeof requestAnimationFrame === 'function'

  useEffect(() => {
    if (!running) return
    let id = 0
    let last: number | null = null
    const tick = (now: number) => {
      if (last !== null) elapsed.current += Math.min(0.1, (now - last) / 1000)
      last = now
      callback.current(elapsed.current)
      id = requestAnimationFrame(tick)
    }
    id = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(id)
  }, [running])

  return running
}
