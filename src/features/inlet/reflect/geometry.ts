/**
 * Drawing geometry for the reflecting-shock inlet (model units, y up): the ramp and cowl, the
 * regions between consecutive shocks, angle labels, where the chain stopped, and the maths for the
 * θ, H and L handles.
 */

import type { FieldShock } from '@/features/inlet/shared/InletField'
import type { FieldStop } from '@/features/inlet/shared/stopMarker'
import { FRAME_TOP, type Pt, type RegionShape } from '@/features/inlet/shared/types'
import type { ReflectSolution } from './model'

export interface ReflectGeometry {
  readonly bounds: { readonly x0: number; readonly x1: number; readonly y1: number }
  readonly lowerWall: readonly Pt[]
  readonly upperWall: readonly Pt[]
  readonly regions: readonly RegionShape[]
  readonly shocks: readonly FieldShock[]
  readonly stop: FieldStop | null
}

function centroid(points: readonly Pt[]): Pt {
  const n = points.length
  return { x: points.reduce((s, p) => s + p.x, 0) / n, y: points.reduce((s, p) => s + p.y, 0) / n }
}

const STOP_TEXT = {
  machReflection: 'Mach reflection (not modeled)',
  leadingEdge: 'bow shock',
  subsonic: 'subsonic',
} as const

export function reflectGeometry(s: ReflectSolution): ReflectGeometry {
  const { height: H, thetaDeg } = s.input
  const tan = Math.tan((thetaDeg * Math.PI) / 180)
  const x0 = -0.3 * H
  const x1 = s.channelEndX
  const lead: Pt = { x: 0, y: 0 }
  const rampEnd: Pt = { x: x1, y: x1 * tan }
  const cowlStart: Pt = { x: 0, y: H }
  const cowlEnd: Pt = { x: x1, y: H }
  const endOf = (wall: 'ramp' | 'cowl'): Pt => (wall === 'ramp' ? rampEnd : cowlEnd)
  const other = (wall: 'ramp' | 'cowl'): 'ramp' | 'cowl' => (wall === 'ramp' ? 'cowl' : 'ramp')
  const exited = s.stop.kind === 'channelEnd'
  const n = s.shocks.length

  const polygons: Pt[][] = []
  const first = s.shocks[0]
  // Region 1: the free stream, from the lead-in up to the top of the frame ahead of the lip, and the
  // wedge inside the duct ahead of the first shock. It also covers everything above the cowl's
  // underside (the cowl is drawn over it), so open flow fills whatever the cowl's band doesn't.
  const open: Pt[] = [cowlStart, cowlEnd, { x: x1, y: FRAME_TOP }, { x: x0, y: FRAME_TOP }]
  polygons.push(
    first === undefined
      ? [{ x: x0, y: 0 }, lead, rampEnd, cowlEnd, ...open]
      : [{ x: x0, y: 0 }, lead, first.to, ...(exited && n === 1 ? [cowlEnd] : []), ...open],
  )
  // Region k+1: between shock k and shock k+1 (a triangle on the walls, or cut by the channel end).
  for (let k = 1; k < n; k++) {
    const a = s.shocks[k - 1]
    const b = s.shocks[k]
    if (a === undefined || b === undefined) continue
    polygons.push(exited && k + 1 === n ? [a.from, a.to, b.to, endOf(a.fromWall)] : [a.from, a.to, b.to])
  }
  // The region behind the last shock reaches the channel end.
  const last = s.shocks[n - 1]
  if (last !== undefined) {
    polygons.push(exited ? [last.from, last.to, endOf(last.fromWall)] : [last.from, last.to, endOf(other(last.fromWall)), endOf(last.fromWall)])
  }

  // Region 1's label goes in the part of it inside the drawing's model box: the lead-in and the wedge
  // ahead of the first shock, not the open flow over the cowl.
  const firstLabel = centroid([{ x: x0, y: 0 }, lead, first?.to ?? rampEnd, cowlStart, { x: x0, y: H }])
  const regions = s.chain.regions.flatMap((r, i) => {
    const polygon = polygons[i]
    return polygon === undefined ? [] : [{ index: r.index, polygon, label: i === 0 ? firstLabel : centroid(polygon) }]
  })
  const gapAt = (x: number) => H - x * tan

  const stop: FieldStop | null =
    s.stop.kind === 'machReflection' || s.stop.kind === 'subsonic'
      ? {
          at: s.stop.at,
          text: STOP_TEXT[s.stop.kind],
          side: s.stop.at.y >= H * (1 - 1e-9) ? 'below' : 'above',
          gap: gapAt(s.stop.at.x),
        }
      : s.stop.kind === 'leadingEdge'
        ? { at: lead, text: STOP_TEXT.leadingEdge, side: 'above', gap: H }
        : null

  return {
    bounds: { x0, x1, y1: H },
    lowerWall: [{ x: x0, y: 0 }, lead, rampEnd],
    upperWall: [cowlStart, cowlEnd],
    regions,
    shocks: s.shocks.map((k) => ({
      index: k.index,
      from: k.from,
      to: k.to,
      label: `${k.wallAngleDeg.toFixed(1)}° to ${k.fromWall}`,
    })),
    stop,
  }
}

// --- Handles -------------------------------------------------------------------------------

export const LIMITS = {
  theta: { min: 0.5, max: 40, step: 0.5, big: 2 },
  height: { min: 0.05, max: 5, step: 0.05, big: 0.2 },
  length: { min: 0.2, max: 20, step: 0.1, big: 0.5 },
} as const

export type ReflectHandle = keyof typeof LIMITS

function clamp(v: number, which: ReflectHandle): number {
  return Math.min(LIMITS[which].max, Math.max(LIMITS[which].min, v))
}

/** θ from the pointer's angle seen from the leading edge. */
export function thetaFromPointer(p: Pt): number {
  return clamp((Math.atan2(p.y, p.x) * 180) / Math.PI, 'theta')
}

export function heightFromPointer(p: Pt): number {
  return clamp(p.y, 'height')
}

export function lengthFromPointer(p: Pt): number {
  return clamp(p.x, 'length')
}

/** Arrow keys step a handle's value (Shift for a bigger step); null for other keys. */
export function nudgeReflect(which: ReflectHandle, value: number, key: string, shift: boolean): number | null {
  const up = key === 'ArrowUp' || key === 'ArrowRight'
  const down = key === 'ArrowDown' || key === 'ArrowLeft'
  if (!up && !down) return null
  const step = shift ? LIMITS[which].big : LIMITS[which].step
  // A typed value can sit below the handle's minimum; stepping down must never raise it.
  const floor = Math.min(LIMITS[which].min, value)
  const next = Math.min(LIMITS[which].max, Math.max(floor, value + (up ? step : -step)))
  return Math.round(next * 1000) / 1000
}
