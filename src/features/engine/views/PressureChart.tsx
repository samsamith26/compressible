import { useElementWidth } from '@/hooks/useElementWidth'
import { formatValue } from '@/lib/format'
import type { NormalShockInNozzle } from '@/physics'
import type { FlowAt } from './flowModel'
import { LineChart, type ChartMarker } from './LineChart'
import { nozzleContour } from './nozzleGeometry'
import { pressureProfile } from './profile'

interface PressureChartProps {
  readonly eps: number
  readonly alphaDeg: number
  readonly flow: FlowAt
  readonly shock: NormalShockInNozzle | null
  readonly paPc: number
  readonly stale: boolean
}

/** Wall pressure along the nozzle (log scale) against the ambient line, with the crossing and any internal shock. */
export function PressureChart({ eps, alphaDeg, flow, shock, paPc, stale }: PressureChartProps) {
  const [ref, width] = useElementWidth<HTMLDivElement>()
  const contour = nozzleContour(eps, alphaDeg)
  const prof = pressureProfile(contour, flow, shock, paPc)
  const markers: ChartMarker[] = []
  if (prof.crossingX !== null) markers.push({ x: prof.crossingX, y: paPc, label: 'p = pa', tone: 'down' })
  if (prof.shock !== null) markers.push({ x: prof.shock.x, y: prof.shock.after, label: 'normal shock', tone: 'down' })
  const pe = prof.points.at(-1)?.pPc ?? 1
  const note =
    paPc === 0
      ? 'Vacuum: no ambient line.'
      : prof.shock !== null
        ? 'The shock raises the pressure so the subsonic flow leaves at pa.'
        : prof.crossingX !== null
          ? 'The wall pressure drops below ambient before the exit.'
          : `The exit pressure stays ${formatValue(pe / paPc, 3)} × pa: no crossing inside the nozzle.`
  return (
    <div ref={ref} className="grid gap-1">
      <LineChart
        label="Pressure along the nozzle"
        width={width}
        height={Math.round(Math.min(320, Math.max(220, width * 0.42)))}
        points={prof.points.map((p) => ({ x: p.x, y: p.pPc }))}
        xTitle="x / rt (throat at 0)"
        yTitle="p/pc"
        yLog
        hLines={paPc > 0 ? [{ y: paPc, label: `pa/pc ${formatValue(paPc, 3)}` }] : []}
        vLines={[{ x: 0, label: 'throat' }]}
        markers={markers}
        formatY={(v) => formatValue(v, 3)}
        stale={stale}
      />
      <p className="px-1 text-xs text-muted">{note}</p>
    </div>
  )
}
