/** p/pc along the nozzle contour, with the jump at an internal shock and the crossing with ambient. */

import { flowAtArea, type NormalShockInNozzle } from '@/physics'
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

function pAt(aAStar: number, side: 'converging' | 'diverging', gamma: number, shock: NormalShockInNozzle | null): number {
  const r = flowAtArea(Math.max(1, aAStar), side, gamma, shock)
  return r.ok ? r.value.pPc : 1
}

export function pressureProfile(contour: Contour, gamma: number, shock: NormalShockInNozzle | null, paPc: number): PressureProfile {
  const sx = shock === null ? null : shockX(contour, shock.areaRatio)
  const points: ProfilePoint[] = []
  let shockMark: PressureProfile['shock'] = null
  for (const p of contour.points) {
    if (sx !== null && shock !== null && shockMark === null && p.side === 'diverging' && p.x > sx) {
      const before = pAt(shock.areaRatio * (1 - 1e-9), 'diverging', gamma, null)
      const after = pAt(shock.areaRatio * (1 + 1e-9), 'diverging', gamma, shock)
      points.push({ x: sx, pPc: before }, { x: sx, pPc: after })
      shockMark = { x: sx, before, after }
    }
    points.push({ x: p.x, pPc: pAt(p.r * p.r, p.side, gamma, shock) })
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
