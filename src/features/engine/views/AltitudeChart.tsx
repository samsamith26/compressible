import { useElementWidth } from '@/hooks/useElementWidth'
import { formatValue } from '@/lib/format'
import type { AltitudePoint } from '../sweeps'
import { LineChart, type ChartMarker } from './LineChart'

interface AltitudeChartProps {
  readonly points: readonly AltitudePoint[]
  readonly currentKm: number | null
  readonly optimumKm: number | null
  readonly stale: boolean
}

/** Thrust (top) and Isp (bottom) from sea level to 86 km, with the current and optimum (pe = pa) altitudes. */
export function AltitudeChart({ points, currentKm, optimumKm, stale }: AltitudeChartProps) {
  const [ref, width] = useElementWidth<HTMLDivElement>()
  const at = (z: number) => points.reduce((a, b) => (Math.abs(b.altitudeKm - z) < Math.abs(a.altitudeKm - z) ? b : a), points[0] ?? { altitudeKm: z, thrust: null, isp: null })
  const vLines = optimumKm === null ? [] : [{ x: optimumKm, label: `pe = pa at ${formatValue(optimumKm, 3)} km` }]
  const mark = (pick: (p: AltitudePoint) => number | null, fmt: (v: number | null) => string): ChartMarker[] =>
    currentKm === null ? [] : [{ x: currentKm, y: pick(at(currentKm)), label: fmt(pick(at(currentKm))), tone: 'up' }]
  return (
    <div ref={ref} className="grid">
      <LineChart
        label="Thrust against altitude"
        width={width}
        height={170}
        points={points.map((p) => ({ x: p.altitudeKm, y: p.thrust === null ? null : p.thrust / 1000 }))}
        xTitle="altitude (km)"
        yTitle="F (kN)"
        markers={mark((p) => (p.thrust === null ? null : p.thrust / 1000), (v) => `${formatValue(v, 4)} kN`)}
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
        markers={mark((p) => p.isp, (v) => `${formatValue(v, 4)} s`)}
        vLines={vLines.map((v) => ({ ...v, label: '' }))}
        stale={stale}
      />
      {currentKm === null ? <p className="px-1 text-xs text-muted">Ambient is set as a pressure, so no altitude is marked.</p> : null}
    </div>
  )
}
