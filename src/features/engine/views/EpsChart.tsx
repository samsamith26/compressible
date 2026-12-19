import { useElementWidth } from '@/hooks/useElementWidth'
import { formatValue } from '@/lib/format'
import type { EpsPoint } from '../sweeps'
import { LineChart, type ChartMarker } from './LineChart'

interface EpsChartProps {
  readonly points: readonly EpsPoint[]
  readonly current: number
  readonly currentIsp: number | null
  readonly optimum: number
  readonly stale: boolean
}

/** Isp against ε (log) at the current ambient, with the current and optimum ε. */
export function EpsChart({ points, current, currentIsp, optimum, stale }: EpsChartProps) {
  const [ref, width] = useElementWidth<HTMLDivElement>()
  const markers: ChartMarker[] = [{ x: current, y: currentIsp, label: `ε ${formatValue(current, 3)}`, tone: 'up' }]
  const max = points.at(-1)?.eps ?? 1
  const vLines = Number.isFinite(optimum) && optimum > 1 && optimum <= max ? [{ x: optimum, label: `optimum ${formatValue(optimum, 3)}` }] : []
  return (
    <div ref={ref} className="grid gap-1">
      <LineChart
        label="Isp against expansion ratio"
        width={width}
        height={Math.round(Math.min(300, Math.max(220, width * 0.45)))}
        points={points.map((p) => ({ x: p.eps, y: p.isp }))}
        xTitle="ε (log)"
        yTitle="Isp (s)"
        xLog
        markers={markers}
        vLines={vLines}
        stale={stale}
      />
      {Number.isFinite(optimum) ? null : <p className="px-1 text-xs text-muted">In vacuum Isp keeps rising with ε; there is no optimum.</p>}
      {points.some((p) => p.isp === null) ? <p className="px-1 text-xs text-muted">Gaps: the throat does not choke at those ε.</p> : null}
    </div>
  )
}
