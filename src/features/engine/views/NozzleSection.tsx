import { useState, type KeyboardEvent, type PointerEvent } from 'react'
import { useDocumentTheme } from '@/hooks/useDocumentTheme'
import { useElementWidth } from '@/hooks/useElementWidth'
import { usePointerDrag } from '@/hooks/usePointerDrag'
import { cn } from '@/lib/cn'
import { formatValue } from '@/lib/format'
import { mix, SHADE_STOPS } from '@/lib/sequential'
import type { FlowPoint, NormalShockInNozzle } from '@/physics'
import type { FlowAt } from './flowModel'
import type { NozzleShade } from '../useEngine'
import { areaRatioFromRadius, nozzleContour, shockX, type Contour } from './nozzleGeometry'

interface NozzleSectionProps {
  readonly eps: number
  readonly alphaDeg: number
  readonly flow: FlowAt
  readonly shock: NormalShockInNozzle | null
  /** The solved exit Mach number, for the label at the lip. */
  readonly exitMach: number | null
  readonly shade: NozzleShade
  readonly onEps: (eps: number) => void
  readonly stale: boolean
}

interface Frame {
  readonly x0: number
  readonly scale: number
  readonly cy: number
  readonly pad: number
}

const PAD = 18
const MAX_HEIGHT = 300

const SHADE_LABEL: Readonly<Record<NozzleShade, string>> = { M: 'Mach number', p: 'p/pc', T: 'T/Tc' }

function fit(c: Contour, width: number): Frame {
  const x0 = c.points[0]?.x ?? 0
  const span = c.exit.x - x0
  const rMax = Math.max(c.exit.r, 2) * 1.12
  const scale = Math.min((width - 2 * PAD - 76) / span, (MAX_HEIGHT - 2 * PAD) / (2 * rMax))
  return { x0, scale, cy: PAD + rMax * scale, pad: PAD }
}

function shadeOf(f: FlowPoint, shade: NozzleShade): number {
  return shade === 'M' ? f.mach : shade === 'p' ? Math.log(f.pPc) : f.tTc
}

/**
 * Cross-section of the nozzle, to scale in throat radii, shaded along its length by the local
 * Mach number, pressure or temperature. The exit lip is a handle: drag it, or focus it and use the
 * arrow keys, to change ε. The scale is frozen while dragging.
 */
export function NozzleSection({ eps, alphaDeg, flow, shock, exitMach, shade, onEps, stale }: NozzleSectionProps) {
  const [ref, width] = useElementWidth<HTMLDivElement>()
  const theme = useDocumentTheme()
  const drag = usePointerDrag()
  const [frozen, setFrozen] = useState<Frame | null>(null)
  const contour = nozzleContour(eps, alphaDeg)
  const live = fit(contour, width)
  const f = drag.dragging && frozen !== null ? frozen : live
  const X = (x: number) => f.pad + (x - f.x0) * f.scale
  const Y = (r: number) => f.cy - r * f.scale
  const height = Math.round(f.cy * 2)

  const flows = contour.points.slice(1).map((p, k) => {
    const prev = contour.points[k] ?? p
    const rMid = 0.5 * (p.r + prev.r)
    return { prev, p, flow: flow(rMid * rMid, p.side) }
  })
  const values = flows.flatMap((s) => (s.flow === null ? [] : [shadeOf(s.flow, shade)]))
  const lo = Math.min(...values)
  const hi = Math.max(...values)
  const color = (v: number) => mix(SHADE_STOPS[theme][0], SHADE_STOPS[theme][1], hi - lo > 1e-12 ? (v - lo) / (hi - lo) : 0.5)

  const wall = (sign: 1 | -1) => contour.points.map((p, k) => `${k === 0 ? 'M' : 'L'}${X(p.x)},${Y(sign * p.r)}`).join('')
  const lip = { x: X(contour.exit.x), y: Y(contour.exit.r) }
  const sx = shock === null ? null : X(shockX(contour, shock.areaRatio))

  const onKeyDown = (e: KeyboardEvent<SVGGElement>) => {
    const factor = e.shiftKey ? 1.25 : 1.05
    const next = e.key === 'ArrowUp' || e.key === 'ArrowRight' ? eps * factor : e.key === 'ArrowDown' || e.key === 'ArrowLeft' ? eps / factor : null
    if (next === null) return
    e.preventDefault()
    onEps(Math.min(1000, Math.max(1, next)))
  }

  const bound = drag.bind(
    (pt) => onEps(areaRatioFromRadius((f.cy - pt.y) / f.scale)),
    () => setFrozen(live),
  )
  // Only the lip starts a drag; elsewhere the drawing lets the page scroll.
  const handlers = {
    ...bound,
    onPointerDown: (ev: PointerEvent<SVGSVGElement>) => {
      if (ev.target instanceof Element && ev.target.closest('[data-lip]') !== null) bound.onPointerDown(ev)
    },
  }

  return (
    <div ref={ref} className="grid gap-2">
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`Nozzle cross-section, ε ${formatValue(eps, 4)}, shaded by ${SHADE_LABEL[shade]}`}
        className={cn('block select-none transition-opacity', stale && 'opacity-45')}
        {...handlers}
      >
        {flows.map(({ prev, p, flow }) =>
          flow === null ? null : (
            <path
              key={p.x}
              d={`M${X(prev.x)},${Y(prev.r)}L${X(p.x)},${Y(p.r)}L${X(p.x)},${Y(-p.r)}L${X(prev.x)},${Y(-prev.r)}Z`}
              fill={color(shadeOf(flow, shade))}
              stroke={color(shadeOf(flow, shade))}
              strokeWidth={0.6}
            />
          ),
        )}
        <line x1={X(contour.points[0]?.x ?? 0)} x2={lip.x + 40} y1={f.cy} y2={f.cy} className="stroke-ink/30" strokeDasharray="4 4" />
        <path d={wall(1)} fill="none" className="stroke-ink" strokeWidth={3} strokeLinejoin="round" />
        <path d={wall(-1)} fill="none" className="stroke-ink" strokeWidth={3} strokeLinejoin="round" />
        <text x={X(0)} y={Y(-1) + 16} textAnchor="middle" className="fill-muted text-[11px]">
          throat
        </text>
        {sx === null || shock === null ? null : (
          <g>
            <line x1={sx} x2={sx} y1={Y(Math.sqrt(shock.areaRatio))} y2={Y(-Math.sqrt(shock.areaRatio))} className="stroke-down" strokeWidth={2.5} />
            <text x={sx} y={Y(-Math.sqrt(shock.areaRatio)) + 16} textAnchor="middle" className="fill-down text-[11px] font-medium">
              normal shock
            </text>
          </g>
        )}
        <g
          role="slider"
          data-lip=""
          style={{ touchAction: 'none' }}
          tabIndex={0}
          aria-label="Nozzle exit lip (expansion ratio)"
          aria-valuemin={1}
          aria-valuemax={1000}
          aria-valuenow={Number(eps.toPrecision(4))}
          aria-valuetext={`ε ${formatValue(eps, 4)}`}
          onKeyDown={onKeyDown}
          className="cursor-ns-resize outline-none [&:focus-visible>circle:last-child]:stroke-ring"
        >
          <circle cx={lip.x} cy={lip.y} r={16} fill="transparent" />
          <circle cx={lip.x} cy={lip.y} r={6.5} className="fill-panel stroke-up" strokeWidth={2.5} />
        </g>
        <text x={lip.x + 12} y={Math.max(12, lip.y - 10)} className="num fill-ink text-[12px]">
          ε {formatValue(eps, 4)}
        </text>
        {exitMach === null ? null : (
          <text x={lip.x + 12} y={f.cy + 4} className="num fill-muted text-[11px]">
            Me {formatValue(exitMach, 3)}
          </text>
        )}
      </svg>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-xs text-muted">
        <span>Shaded by {SHADE_LABEL[shade]}</span>
        <span className="num">{formatValue(shade === 'p' ? Math.exp(lo) : lo, 3)}</span>
        <span aria-hidden="true" className="h-2.5 w-28 rounded-sm" style={{ background: `linear-gradient(to right, ${SHADE_STOPS[theme][0]}, ${SHADE_STOPS[theme][1]})` }} />
        <span className="num">{formatValue(shade === 'p' ? Math.exp(hi) : hi, 3)}</span>
        {shade === 'p' ? <span>(log scale)</span> : null}
        {contour.notToScale ? <span>Half-angle drawn at 6°: length not to scale.</span> : null}
      </div>
      <p className="px-1 text-xs text-muted">Drag the exit lip, or focus it and use ↑/↓ (Shift for bigger steps).</p>
    </div>
  )
}
