import type { Frame } from './frame'
import type { Pt } from './types'

/** Where the chain stopped, with a short label (the full explanation lives outside the drawing). */
export interface FieldStop {
  readonly at: Pt
  readonly text: string
  /** Which way the marker points from `at`: up into the flow from the lower wall, down from the cowl. */
  readonly side: 'above' | 'below'
  /**
   * In a duct, the vertical gap between the walls at `at` (model units). The marker then stays
   * inside the duct and its text sits in the cowl's band. Without it (open flow) the marker has a
   * fixed length with its text above.
   */
  readonly gap?: number
}

export interface StopMarker {
  /** The dashed curve, in pixels. */
  readonly d: string
  readonly text: { readonly x: number; readonly y: number; readonly anchor: 'start' | 'end' }
}

const REACH = 56

/**
 * Text in the cowl band when the band has room (12 px from the top); otherwise (a cowl raised near
 * the top mid-drag) below the end of a dropping marker, or above the end of a rising one.
 */
function textY(stop: FieldStop, py: number, reach: number, cowlPx: number | null): number {
  if (cowlPx !== null && cowlPx - 14 >= 12) return cowlPx - 14
  return stop.side === 'below' ? py + reach + 12 : Math.max(py - reach - 6, 12)
}

/** Lays out a stop marker in a drawing's pixel frame. */
export function stopMarker(stop: FieldStop, f: Frame): StopMarker {
  const px = f.toX(stop.at.x)
  const py = f.toY(stop.at.y)
  const dir = stop.side === 'above' ? -1 : 1
  const gapPx = stop.gap === undefined ? null : f.toY(0) - f.toY(stop.gap)
  const reach = gapPx === null ? REACH : Math.min(REACH, 0.75 * gapPx)
  const right = px > f.width * 0.6
  const cowlPx = stop.gap === undefined ? null : f.toY(stop.side === 'above' ? stop.at.y + stop.gap : stop.at.y)
  return {
    d: `M${(px - 10).toFixed(1)},${py.toFixed(1)} q-12,${((dir * reach) / 2).toFixed(1)} 4,${(dir * reach).toFixed(1)}`,
    text: {
      x: right ? Math.min(px + 4, f.width - 2) : Math.max(px - 14, 2),
      y: textY(stop, py, reach, cowlPx),
      anchor: right ? 'end' : 'start',
    },
  }
}
