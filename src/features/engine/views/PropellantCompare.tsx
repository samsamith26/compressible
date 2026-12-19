import { cn } from '@/lib/cn'
import { formatValue } from '@/lib/format'
import type { CompareRow } from '../sweeps'

interface PropellantCompareProps {
  readonly rows: readonly CompareRow[]
  readonly currentId: string | null
  readonly stale: boolean
}

function Bar({ value, max, current }: { readonly value: number | null; readonly max: number; readonly current: boolean }) {
  if (value === null) return <span className="text-muted">—</span>
  return (
    <span className="flex items-center gap-2">
      <span className="h-3 flex-1 rounded-r-[4px] bg-grid">
        <span
          className={cn('block h-full rounded-r-[4px] transition-[width] duration-300', current ? 'bg-up' : 'bg-muted/60')}
          style={{ width: `${(100 * value) / max}%` }}
        />
      </span>
      <span className="num w-12 text-right">{formatValue(value, 3)}</span>
    </span>
  )
}

/**
 * Every tabulated propellant at its own peak-Isp O/F, for this engine's pc, ε, nozzle and surroundings:
 * Isp and density Isp side by side, as a table so the numbers are readable without the bars.
 */
export function PropellantCompare({ rows, currentId, stale }: PropellantCompareProps) {
  const maxIsp = Math.max(1, ...rows.map((r) => r.isp ?? 0))
  const maxD = Math.max(1, ...rows.map((r) => r.densityIsp ?? 0))
  return (
    <div className={cn('overflow-x-auto transition-opacity', stale && 'opacity-45')}>
      <table className="w-full min-w-[460px] text-sm">
        <caption className="sr-only">Propellants at their peak-Isp O/F</caption>
        <thead>
          <tr className="text-left text-xs text-muted">
            <th scope="col" className="px-4 py-2 font-medium">Propellant</th>
            <th scope="col" className="px-2 py-2 font-medium">O/F</th>
            <th scope="col" className="w-[34%] px-2 py-2 font-medium">Isp (s)</th>
            <th scope="col" className="w-[34%] px-4 py-2 font-medium">ρ·Isp (s·g/cm³)</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const current = r.propellant.id === currentId
            return (
              <tr key={r.propellant.id} className={cn('border-t border-rule', current && 'bg-up/6')}>
                <th scope="row" className={cn('px-4 py-2 text-left font-normal', current && 'font-semibold')}>
                  {r.propellant.name}
                </th>
                <td className="num px-2 py-2">{r.of === null ? 'fixed' : formatValue(r.of, 3)}</td>
                <td className="px-2 py-2">
                  {r.error === null ? <Bar value={r.isp} max={maxIsp} current={current} /> : <span className="text-xs text-muted">{r.error}</span>}
                </td>
                <td className="px-4 py-2">{r.error === null ? <Bar value={r.densityIsp} max={maxD} current={current} /> : null}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
