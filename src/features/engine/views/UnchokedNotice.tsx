import { formatValue } from '@/lib/format'

/** Shown instead of results when the throat does not choke: the ideal-nozzle relations don't apply. */
export function UnchokedNotice({ pa, limit }: { readonly pa: number; readonly limit: number }) {
  return (
    <div role="status" className="m-4 rounded-md border border-down/50 bg-down/8 px-4 py-3 text-sm">
      <p className="font-semibold text-down">The throat is not choked.</p>
      <p className="mt-1">
        Ambient pressure {formatValue(pa / 1000, 4)} kPa is above the {formatValue(limit / 1000, 4)} kPa this chamber pressure and
        area ratio can push against, so the flow stays subsonic and the ideal-nozzle relations here don’t apply. Raise pc, lower ε,
        or climb.
      </p>
    </div>
  )
}
