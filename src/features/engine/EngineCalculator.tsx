import { CalculatorLayout } from '@/components/CalculatorLayout'
import { Panel } from '@/components/Panel'
import { EngineInputs } from './inputs/EngineInputs'
import { useEngine } from './useEngine'
import { EngineReadout } from './views/EngineReadout'
import { RegimeLine } from './views/RegimeLine'
import { UnchokedNotice } from './views/UnchokedNotice'

/** The Engine tab: ideal rocket performance from CEA chamber properties and a quasi-1D nozzle. */
export function EngineCalculator() {
  const e = useEngine()
  const stale = e.error !== null
  const { state } = e
  const n = state.solution

  return (
    <CalculatorLayout
      inputs={<EngineInputs e={e} />}
      intro={
        <>
          <p>
            Chamber temperature, molar mass and γ come from NASA CEA tables, interpolated in O/F and pc. The nozzle is ideal: quasi-1D,
            isentropic, calorically perfect gas, with a conical divergence loss.
          </p>
          <p className="mt-2">Ideal-nozzle results run a few percent above real engines, which lose to boundary layers, kinetics and mixing.</p>
        </>
      }
    >
      <Panel title="Engine performance" caption={state.setup.propellant?.name ?? 'Custom gas'}>
        {n.kind === 'unchoked' ? (
          <UnchokedNotice pa={state.setup.ambientPa} limit={n.maxAmbientPressure} />
        ) : (
          <>
            <RegimeLine n={n} pa={state.setup.ambientPa} />
            <EngineReadout state={state} stale={stale} />
          </>
        )}
      </Panel>
    </CalculatorLayout>
  )
}
