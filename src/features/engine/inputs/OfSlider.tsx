import { useId } from 'react'
import { formatValue } from '@/lib/format'
import { OX_RICH_NOTE } from '../oxRich'

interface OfSliderProps {
  readonly range: readonly [number, number]
  readonly value: number
  readonly stoich: number | null
  readonly peak: number | null
  readonly onChange: (of: number) => void
}

/** O/F slider over the CEA grid, with the stoichiometric and peak-Isp ratios marked under the track and the oxidizer-rich side shaded. */
export function OfSlider({ range, value, stoich, peak, onChange }: OfSliderProps) {
  const id = useId()
  const [lo, hi] = range
  const pct = (v: number) => `${(100 * (v - lo)) / (hi - lo)}%`
  const marks = [
    { key: 'stoich', at: stoich, label: 'stoich', className: 'bg-ink/70' },
    { key: 'peak', at: peak, label: 'peak Isp', className: 'bg-down' },
  ].filter((m): m is { key: string; at: number; label: string; className: string } => m.at !== null && m.at >= lo && m.at <= hi)
  // The oxidizer-rich side of the table, past stoichiometric.
  const oxRich = stoich !== null && stoich > lo && stoich < hi
  return (
    <div className="grid gap-1">
      <label htmlFor={id} className="sr-only">
        O/F slider
      </label>
      <input
        id={id}
        type="range"
        min={lo}
        max={hi}
        step={0.01}
        value={Math.min(hi, Math.max(lo, value))}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-valuetext={`O/F ${formatValue(value, 3)}`}
        className="w-full accent-[var(--up)]"
      />
      <div className="relative h-8 text-[11px] text-muted" aria-hidden="true">
        {oxRich && stoich !== null ? (
          <span data-ox-rich="" className="absolute top-0 right-0 h-1.5 rounded-sm bg-ink/10" style={{ left: pct(stoich) }} />
        ) : null}
        {marks.map((m, k) => (
          <span key={m.key} className="absolute -translate-x-1/2 text-center" style={{ left: pct(m.at), top: k === 0 ? 0 : 14 }}>
            <span className={`mx-auto block h-1.5 w-px ${m.className}`} />
            <span className="num whitespace-nowrap">
              {m.label} {formatValue(m.at, 3)}
            </span>
          </span>
        ))}
      </div>
      <p className="flex justify-between text-[11px] text-muted">
        <span className="num">{lo}</span>
        <span>table range</span>
        <span className="num">{hi}</span>
      </p>
      {oxRich ? <p className="text-[11px] text-muted">Shaded past stoich. {OX_RICH_NOTE}</p> : null}
    </div>
  )
}
