import { useElementWidth } from '@/hooks/useElementWidth'
import { formatValue } from '@/lib/format'
import type { AltitudePoint } from '../sweeps'
import { LineChart, type ChartMarker } from './LineChart'

interface AltitudeChartProps {
  readonly points: readonly AltitudePoint[]
  /** The solved state at the current altitude; null when ambient is a pressure. */
  readonly current: { readonly km: number; readonly thrust: number | null; readonly isp: number | null } | null
  readonly optimumKm: number | null
  readonly stale: boolean
}

/** Thrust (top) and Isp (bottom) from sea level to 86 km, with the current and optimum (pe = pa) altitudes. */
export function AltitudeChart({ points, current, optimumKm, stale }: AltitudeChartProps) {
  const [ref, width] = useElementWidth<HTMLDivElement>()
  const vLines = optimumKm === null ? [] : [{ x: optimumKm, label: `pe = pa at ${formatValue(optimumKm, 3)} km` }]
  const mark = (value: number | null, fmt: (v: number | null) => string): ChartMarker[] =>
    current === null ? [] : [{ x: current.km, y: value, label: fmt(value), tone: 'up' }]
  return (
    <div ref={ref} className="grid">
      <LineChart
        label="Thrust against altitude"
        width={width}
        height={170}
        points={points.map((p) => ({ x: p.altitudeKm, y: p.thrust === null ? null : p.thrust / 1000 }))}
        xTitle="altitude (km)"
        yTitle="F (kN)"
        markers={mark(current?.thrust == null ? null : current.thrust / 1000, (v) => `${formatValue(v, 4)} kN`)}
        vLines={vLines}
        hideXAxis
        stale={stale}
      />
      <LineChart
        label="Isp against altitude"
        width={width}
        height={190}
        points={points.map((p) => ({ x: p.altitudeKm, y: p.isp }))}
        xTitle="altitude (km)"
        yTitle="Isp (s)"
        markers={mark(current?.isp ?? null, (v) => `${formatValue(v, 4)} s`)}
        vLines={vLines.map((v) => ({ ...v, label: '' }))}
        stale={stale}
      />
      {current === null ? <p className="px-1 text-xs text-muted">Ambient is set as a pressure, so no altitude is marked.</p> : null}
    </div>
  )
}
