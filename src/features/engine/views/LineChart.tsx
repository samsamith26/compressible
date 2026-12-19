import { scaleLinear, scaleLog } from 'd3-scale'
import { line } from 'd3-shape'
import { useState, type PointerEvent } from 'react'
import { AxisBottom, AxisLeft } from '@/components/charts/Axis'
import { cn } from '@/lib/cn'
import { formatValue } from '@/lib/format'
import { decadeTicks } from '@/lib/ticks'

export interface ChartPoint {
  readonly x: number
  /** null leaves a gap (e.g. an unchoked point). */
  readonly y: number | null
}

export interface ChartMarker {
  readonly x: number
  readonly y: number | null
  readonly label: string
  readonly tone: 'up' | 'down' | 'ink'
  /** Put the label under the point, to keep it clear of a neighbouring marker's. */
  readonly labelBelow?: boolean
}

export interface LineChartProps {
  readonly label: string
  readonly width: number
  readonly height: number
  readonly points: readonly ChartPoint[]
  readonly xTitle: string
  readonly yTitle: string
  readonly xLog?: boolean
  readonly yLog?: boolean
  /** y domain override; defaults to the data range with a little headroom. */
  readonly yDomain?: readonly [number, number]
  readonly markers?: readonly ChartMarker[]
  /** Horizontal reference lines. */
  readonly hLines?: readonly { readonly y: number; readonly label: string }[]
  /** Vertical reference lines. */
  readonly vLines?: readonly { readonly x: number; readonly label: string }[]
  /** A lightly shaded x range (to the right edge), behind the line, with an optional label at its top. */
  readonly xBand?: { readonly from: number; readonly label?: string }
  readonly formatX?: (x: number) => string
  readonly formatY?: (y: number) => string
  /** Hide the x axis labels (for the upper panel of a stacked pair). */
  readonly hideXAxis?: boolean
  readonly stale: boolean
}

const MARGIN = { top: 22, right: 18, left: 56 }
const TONE: Readonly<Record<ChartMarker['tone'], string>> = { up: 'fill-up', down: 'fill-down', ink: 'fill-ink' }

function linearTicks(scale: { ticks: (n: number) => number[] }, n: number, fmt: (v: number) => string) {
  return scale.ticks(n).map((value) => ({ value, label: fmt(value) }))
}

/**
 * One-series line chart on graph paper: 2px line, markers with direct labels, reference lines, and a
 * crosshair that reads out the nearest point on hover.
 */
export function LineChart(props: LineChartProps) {
  const { width, height, points, markers = [], hLines = [], vLines = [], stale } = props
  const fx = props.formatX ?? ((v: number) => formatValue(v, 3))
  const fy = props.formatY ?? ((v: number) => formatValue(v, 4))
  const bottom = props.hideXAxis === true ? 24 : 40
  const inner = { width: Math.max(10, width - MARGIN.left - MARGIN.right), height: Math.max(10, height - MARGIN.top - bottom) }
  const [hover, setHover] = useState<ChartPoint | null>(null)

  const finiteYs = points.flatMap((p) => (p.y === null ? [] : [p.y]))
  if (finiteYs.length === 0) {
    return (
      <div style={{ height }} className="grid place-items-center text-sm text-muted" role="img" aria-label={props.label}>
        Nothing to plot: the throat does not choke anywhere in this range.
      </div>
    )
  }
  const xs = points.map((p) => p.x)
  const ys = [...points.flatMap((p) => (p.y === null ? [] : [p.y])), ...hLines.map((h) => h.y)]
  const xDomain: [number, number] = [Math.min(...xs), Math.max(...xs)]
  const yMin = Math.min(...ys)
  const yMax = Math.max(...ys)
  const yDomain: [number, number] =
    props.yDomain === undefined
      ? props.yLog === true
        ? [yMin / 1.5, yMax * 1.5]
        : [yMin - 0.06 * (yMax - yMin || 1), yMax + 0.06 * (yMax - yMin || 1)]
      : [props.yDomain[0], props.yDomain[1]]
  const x = (props.xLog === true ? scaleLog() : scaleLinear()).domain(xDomain).range([0, inner.width])
  const y = (props.yLog === true ? scaleLog() : scaleLinear()).domain(yDomain).range([inner.height, 0]).clamp(true)
  const xTicks = props.xLog === true ? decadeTicks(xDomain[0], xDomain[1]) : linearTicks(x, Math.max(3, Math.floor(inner.width / 80)), fx)
  const yTicks = props.yLog === true ? decadeTicks(yDomain[0], yDomain[1]) : linearTicks(y, Math.max(3, Math.floor(inner.height / 40)), fy)
  const path =
    line<ChartPoint>()
      .defined((p) => p.y !== null)
      .x((p) => x(p.x))
      .y((p) => y(p.y ?? 0))(points) ?? ''

  const onMove = (e: PointerEvent<SVGRectElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    const target = x.invert(e.clientX - box.left)
    let best: ChartPoint | null = null
    for (const p of points) if (p.y !== null && (best === null || Math.abs(p.x - target) < Math.abs(best.x - target))) best = p
    setHover(best)
  }

  return (
    <svg width={width} height={height} role="img" aria-label={props.label} className={cn('block transition-opacity', stale && 'opacity-45')}>
      <g transform={`translate(${MARGIN.left},${MARGIN.top})`}>
        <g transform={`translate(0,${inner.height})`}>
          {props.hideXAxis === true ? (
            <line x1={0} x2={inner.width} className="stroke-rule" />
          ) : (
            <AxisBottom ticks={xTicks} scale={x} gridLength={inner.height} title={props.xTitle} />
          )}
        </g>
        <AxisLeft ticks={yTicks} scale={y} gridLength={inner.width} title={props.yTitle} />
        {props.xBand === undefined || props.xBand.from >= xDomain[1] ? null : (
          <g data-band="">
            <rect x={x(Math.max(xDomain[0], props.xBand.from))} y={0} width={inner.width - x(Math.max(xDomain[0], props.xBand.from))} height={inner.height} className="fill-ink/[0.06]" />
            {props.xBand.label === undefined ? null : (
              <text x={x(Math.max(xDomain[0], props.xBand.from)) + 5} y={12} className="fill-muted text-[11px] [paint-order:stroke] stroke-panel stroke-[3px]">
                {props.xBand.label}
              </text>
            )}
          </g>
        )}
        {hLines.map((h) => (
          <g key={h.label}>
            <line x1={0} x2={inner.width} y1={y(h.y)} y2={y(h.y)} className="stroke-down" strokeDasharray="5 4" strokeWidth={1.5} />
            <text x={6} y={y(h.y) - 5} className="fill-ink text-[11px] [paint-order:stroke] stroke-panel stroke-[3px]">
              {h.label}
            </text>
          </g>
        ))}
        {vLines.map((v) => (
          <g key={v.label}>
            <line x1={x(v.x)} x2={x(v.x)} y1={0} y2={inner.height} className="stroke-muted" strokeDasharray="3 3" />
            <text x={x(v.x) + 4} y={inner.height - 6} className="fill-muted text-[11px] [paint-order:stroke] stroke-panel stroke-[3px]">
              {v.label}
            </text>
          </g>
        ))}
        <path d={path} fill="none" className="stroke-up" strokeWidth={2} strokeLinejoin="round" />
        {markers.map((m) =>
          m.y === null ? null : (
            <g key={m.label} transform={`translate(${x(m.x)},${y(m.y)})`}>
              <circle r={5} className={cn(TONE[m.tone], 'stroke-panel')} strokeWidth={2} />
              <text x={8} y={m.labelBelow === true ? 16 : -8} className="num fill-ink text-[11px] [paint-order:stroke] stroke-panel stroke-[3px]">
                {m.label}
              </text>
            </g>
          ),
        )}
        {hover === null || hover.y === null ? null : (
          <g pointerEvents="none">
            <line x1={x(hover.x)} x2={x(hover.x)} y1={0} y2={inner.height} className="stroke-ink/40" />
            <circle cx={x(hover.x)} cy={y(hover.y)} r={4} className="fill-ink" />
            <text
              x={x(hover.x) + (x(hover.x) > inner.width * 0.6 ? -8 : 8)}
              y={Math.max(12, y(hover.y) - 10)}
              textAnchor={x(hover.x) > inner.width * 0.6 ? 'end' : 'start'}
              className="num fill-ink text-[11px] [paint-order:stroke] stroke-panel stroke-[3px]"
            >
              {fx(hover.x)}, {fy(hover.y)}
            </text>
          </g>
        )}
        <rect width={inner.width} height={inner.height} fill="transparent" onPointerMove={onMove} onPointerLeave={() => setHover(null)} />
      </g>
    </svg>
  )
}
