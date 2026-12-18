import { Panel } from '@/components/Panel'
import { Readout } from '@/components/Readout'
import type { ExitState } from './model'

/** What the readout shows, in words: the duct exit, or the last region before the chain stopped. */
function exitCaption(exit: ExitState): string {
  if (exit.kind === 'exit') return `Flow leaving the duct, behind shock ${exit.afterShock}`
  if (exit.kind === 'lastDrawn') return `Last region drawn (region ${exit.region.index})`
  if (exit.afterShock === 0) return 'Freestream: no attached shock forms'
  return `Last regular region (region ${exit.region.index})`
}

/** Mach, p/p₁, T/T₁ and p₀/p₀₁ of the inlet's output flow. */
export function ExitReadout({ exit, stale }: { readonly exit: ExitState; readonly stale: boolean }) {
  const r = exit.region
  return (
    <Panel title="Exit state" caption={exitCaption(exit)}>
      <Readout
        stale={stale}
        rows={[
          { key: 'M', quantity: { label: 'M', name: 'Mach number' }, value: r.mach },
          { key: 'p', quantity: { label: 'p/p₁', name: 'static pressure ratio to the freestream' }, value: r.pP1 },
          { key: 'T', quantity: { label: 'T/T₁', name: 'static temperature ratio to the freestream' }, value: r.tT1 },
          { key: 'p0', quantity: { label: 'p₀/p₀₁', name: 'total-pressure recovery' }, value: r.p0P01 },
        ]}
      />
      {exit.kind === 'exit' && exit.afterShock > 0 ? (
        <p className="border-t border-rule px-4 py-2 text-xs text-muted">
          Shock {exit.afterShock} crosses the exit plane, so the part of the exit ahead of it still carries region{' '}
          {exit.region.index - 1}.
        </p>
      ) : null}
    </Panel>
  )
}
