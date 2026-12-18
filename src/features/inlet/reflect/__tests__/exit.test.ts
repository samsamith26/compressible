import { describe, expect, it } from 'vitest'
import { exitState, solveReflect, type ReflectInput } from '../model'
import { REFLECT_DEFAULTS, solveReflectText } from '../text'

function exitOf(input: Partial<ReflectInput>) {
  const r = solveReflect({ m1: 3, thetaDeg: 10, height: 1, length: 5, ...input }, 1.4)
  if (!r.ok) throw new Error(r.error.message)
  return { solution: r.value, exit: exitState(r.value) }
}

describe('default reflect inputs', () => {
  it('end the duct before any reflection fails, after at least three reflections', () => {
    const r = solveReflectText(REFLECT_DEFAULTS)
    if (!r.ok) throw new Error(r.message)
    const s = r.value.solution
    expect(s.stop.kind).toBe('channelEnd')
    expect(s.chain.detachedAt).toBeNull()
    // Shock 1 is the leading-edge shock; every later one is a reflection.
    expect(s.shocks.length - 1).toBeGreaterThanOrEqual(3)
  })

  it('fail only once θ is raised', () => {
    const r = solveReflectText({ ...REFLECT_DEFAULTS, theta: '12' })
    expect(r.ok && r.value.solution.stop.kind).toBe('machReflection')
  })
})

describe('exitState', () => {
  it('is the flow leaving the duct when the last shock reaches the channel end', () => {
    const { solution, exit } = exitOf({ length: 3.85 })
    expect(exit.kind).toBe('exit')
    expect(exit.region).toBe(solution.chain.regions.at(-1))
    expect(exit.region.index).toBe(5)
    expect(exit.afterShock).toBe(4)
  })

  it('is the last regular region when a reflection fails first', () => {
    const { solution, exit } = exitOf({})
    expect(exit.kind).toBe('lastRegular')
    expect(exit.region).toBe(solution.chain.regions.at(-1))
    expect(exit.region.mach).toBeCloseTo(1.373, 3)
    expect(exit.region.p0P01).toBeCloseTo(0.9125, 4)
  })

  it('is the freestream when a bow shock stands at the leading edge', () => {
    const { exit } = exitOf({ m1: 1.5, thetaDeg: 15 })
    expect(exit.kind).toBe('lastRegular')
    expect(exit.region.index).toBe(1)
    expect(exit.afterShock).toBe(0)
  })

  it('is the last region drawn when the walls close in', () => {
    const { solution, exit } = exitOf({ m1: 10, thetaDeg: 5, length: 20 })
    expect(exit.kind).toBe('lastDrawn')
    expect(exit.afterShock).toBe(solution.shocks.length)
  })
})
