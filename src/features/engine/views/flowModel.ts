/**
 * Local flow at an area ratio A/At for drawing: the choked solution (with any internal shock), or,
 * when the throat does not choke, subsonic flow everywhere with a virtual sonic area below the
 * throat, set so the exit pressure equals ambient.
 */

import { areaRatio, flowAtArea, machFromAreaRatio, machFromPP0, pressureRatio, type FlowPoint, type NormalShockInNozzle } from '@/physics'

export type FlowAt = (aAt: number, side: 'converging' | 'diverging') => FlowPoint | null

export function flowModel(gamma: number, shock: NormalShockInNozzle | null, unchoked: { readonly eps: number; readonly paPc: number } | null): FlowAt {
  if (unchoked === null) {
    return (a, side) => {
      const r = flowAtArea(Math.max(1, a), side, gamma, shock)
      return r.ok ? r.value : null
    }
  }
  const me = machFromPP0(Math.min(unchoked.paPc, 1 - 1e-12), gamma)
  if (!me.ok) return () => null
  // A*/At < 1: the sonic area the subsonic flow would reach, below the real throat.
  const aStar = unchoked.eps / areaRatio(me.value, gamma)
  return (a) => {
    const m = machFromAreaRatio(Math.max(1, a / aStar), gamma, 'subsonic')
    return m.ok ? { mach: m.value, pPc: pressureRatio(m.value, gamma), tTc: 1 / (1 + 0.5 * (gamma - 1) * m.value ** 2) } : null
  }
}
