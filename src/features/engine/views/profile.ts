/** p/pc along the nozzle contour, with the jump at an internal shock and the crossing with ambient. */

import type { NormalShockInNozzle } from '@/physics'
import type { FlowAt } from './flowModel'
import { shockX, type Contour } from './nozzleGeometry'

export interface ProfilePoint {
  readonly x: number
  readonly pPc: number
}

export interface PressureProfile {
  readonly points: readonly ProfilePoint[]
  /** First x in the divergent part where p falls to pa ahead of any shock; null if it never does. */
  readonly crossingX: number | null
  readonly shock: { readonly x: number; readonly before: number; readonly after: number } | null
}

export function pressureProfile(contour: Contour, flow: FlowAt, shock: NormalShockInNozzle | null, paPc: number): PressureProfile {
  const pAt = (a: number, side: 'converging' | 'diverging') => flow(a, side)?.pPc ?? 1
  const sx = shock === null ? null : shockX(contour, shock.areaRatio)
  const points: ProfilePoint[] = []
  let shockMark: PressureProfile['shock'] = null
  for (const p of contour.points) {
    if (sx !== null && shock !== null && shockMark === null && p.side === 'diverging' && p.x > sx) {
      const before = pAt(shock.areaRatio * (1 - 1e-9), 'diverging')
      const after = pAt(shock.areaRatio * (1 + 1e-9), 'diverging')
      points.push({ x: sx, pPc: before }, { x: sx, pPc: after })
      shockMark = { x: sx, before, after }
    }
    points.push({ x: p.x, pPc: pAt(p.r * p.r, p.side) })
  }
  let crossingX: number | null = null
  let prev: ProfilePoint | null = null
  for (const p of points) {
    if (crossingX === null && prev !== null && p.x > 0 && prev.pPc > paPc && p.pPc <= paPc && (sx === null || p.x <= sx)) {
      const t = (Math.log(prev.pPc) - Math.log(paPc)) / (Math.log(prev.pPc) - Math.log(p.pPc))
      crossingX = prev.x + t * (p.x - prev.x)
    }
    prev = p
  }
  return { points, crossingX, shock: shockMark }
}
