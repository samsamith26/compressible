import { useElementWidth } from '@/hooks/useElementWidth'
import { formatValue } from '@/lib/format'
import type { OfPoint } from '../sweeps'
import { LineChart, type ChartMarker } from './LineChart'

interface OfSweepChartProps {
  readonly points: readonly OfPoint[]
  readonly current: number
  readonly peak: { readonly of: number; readonly isp: number } | null
  readonly stoich: number | null
  readonly stale: boolean
}

/** Isp (top) and Tc (bottom) against O/F, sharing one x axis, with the current, peak and stoichiometric O/F marked. */
export function OfSweepChart({ points, current, peak, stoich, stale }: OfSweepChartProps) {
  const [ref, width] = useElementWidth<HTMLDivElement>()
  const nearest = (o: number) => points.reduce((a, b) => (Math.abs(b.of - o) < Math.abs(a.of - o) ? b : a), points[0] ?? { of: o, isp: null, tc: 0 })
  const now = nearest(current)
  const ispMarkers: ChartMarker[] = [{ x: current, y: now.isp, label: `${formatValue(now.isp, 4)} s`, tone: 'up' }]
  const span = (points.at(-1)?.of ?? 1) - (points[0]?.of ?? 0)
  const close = peak !== null && Math.abs(peak.of - current) < 0.15 * span
  if (peak !== null) ispMarkers.push({ x: peak.of, y: peak.isp, label: `peak ${formatValue(peak.of, 3)}`, tone: 'down', labelBelow: close })
  const vLines = stoich === null ? [] : [{ x: stoich, label: 'stoich' }]
  return (
    <div ref={ref} className="grid">
      <LineChart
        label="Isp against O/F"
        width={width}
        height={170}
        points={points.map((p) => ({ x: p.of, y: p.isp }))}
        xTitle="O/F"
        yTitle="Isp (s)"
        markers={ispMarkers}
        vLines={vLines}
        hideXAxis
        stale={stale}
      />
      <LineChart
        label="Chamber temperature against O/F"
        width={width}
        height={190}
        points={points.map((p) => ({ x: p.of, y: p.tc }))}
        xTitle="O/F"
        yTitle="Tc (K)"
        markers={[{ x: current, y: now.tc, label: `${formatValue(now.tc, 4)} K`, tone: 'up' }]}
        vLines={vLines}
        formatY={(v) => formatValue(v, 4)}
        stale={stale}
      />
    </div>
  )
}
