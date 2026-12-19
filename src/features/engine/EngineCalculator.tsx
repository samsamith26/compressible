import { useMemo } from 'react'
import { formatValue } from '@/lib/format'
import { CalculatorLayout } from '@/components/CalculatorLayout'
import { Panel } from '@/components/Panel'
import { EngineInputs } from './inputs/EngineInputs'
import { Segmented } from './inputs/Segmented'
import { altitudeSweep, compareAll, epsSweep, ofSweep, optimumAltitude } from './sweeps'
import { NOZZLE_SHADES, useEngine } from './useEngine'
import { AltitudeChart } from './views/AltitudeChart'
import { EngineReadout } from './views/EngineReadout'
import { EpsChart } from './views/EpsChart'
import { flowModel } from './views/flowModel'
import { NozzleSection } from './views/NozzleSection'
import { OfSweepChart } from './views/OfSweepChart'
import { plumeKind, plumeStrength } from './views/plume'
import { PlumeSchematic } from './views/PlumeSchematic'
import { PressureChart } from './views/PressureChart'
import { PropellantCompare } from './views/PropellantCompare'
import { RegimeLine } from './views/RegimeLine'
import { UnchokedNotice } from './views/UnchokedNotice'

const SHADE_NAMES = { M: 'M', p: 'p/pc', T: 'T/Tc' } satisfies Record<(typeof NOZZLE_SHADES)[number], string>

/** The Engine tab: ideal rocket performance from CEA chamber properties and a quasi-1D nozzle. */
export function EngineCalculator() {
  const e = useEngine()
  const stale = e.error !== null
  const { state } = e
  const { setup } = state
  const n = state.solution
  const choked = n.kind === 'choked' ? n : null

  const sweeps = useMemo(
    () => ({ of: ofSweep(state), altitude: altitudeSweep(state), optimumKm: optimumAltitude(state), eps: epsSweep(state) }),
    [state],
  )
  // The comparison ignores O/F, the Tc override and the propellant choice, so it reruns only when the
  // engine around it changes (not on every O/F step).
  const compareKey = [setup.pcEffBar, setup.areaRatio, setup.halfAngleDeg, setup.cStarEfficiency, setup.ambientPa, setup.mode, setup.throatAreaM2].join('|')
  // oxlint-disable-next-line react-hooks/exhaustive-deps -- keyed on compareKey on purpose (see above)
  const compare = useMemo(() => compareAll(state), [compareKey])
  const paPc = setup.ambientPa / (setup.pcEffBar * 1e5)
  const flow = flowModel(state.props.gamma, choked?.shock ?? null, choked === null ? { eps: setup.areaRatio, paPc } : null)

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
      <Panel title="Engine performance" caption={setup.propellant?.name ?? 'Custom gas'}>
        {choked === null ? (
          <UnchokedNotice pa={setup.ambientPa} limit={n.kind === 'unchoked' ? n.maxAmbientPressure : 0} />
        ) : (
          <>
            <RegimeLine n={choked} pa={setup.ambientPa} />
            <EngineReadout state={state} stale={stale} />
          </>
        )}
      </Panel>

      <div className="grid gap-6 2xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Panel title="Nozzle" caption="to scale in throat radii">
          <div className="grid gap-3 px-4 py-3">
            <div className="w-56">
              <Segmented
                label="Shade by"
                options={NOZZLE_SHADES.map((s) => ({ value: s, name: SHADE_NAMES[s] }))}
                value={e.shade}
                onChange={e.setShade}
              />
            </div>
            <NozzleSection
              eps={setup.areaRatio}
              alphaDeg={setup.halfAngleDeg}
              flow={flow}
              shock={choked?.shock ?? null}
              exitMach={choked?.exit.mach ?? null}
              shade={e.shade}
              onEps={e.setAreaRatio}
              stale={stale}
            />
          </div>
        </Panel>
        <Panel title="Plume" caption="schematic">
          <div className="px-4 py-3">
            {choked === null ? (
              <p className="text-sm text-muted">No plume: the throat is not choked.</p>
            ) : (
              <PlumeSchematic kind={plumeKind(choked, setup.ambientPa)} strength={plumeStrength(choked, setup.ambientPa)} stale={stale} />
            )}
          </div>
        </Panel>
      </div>

      <Panel title="Pressure along the nozzle" caption="wall pressure, log scale">
        <div className="graph-paper px-2 py-3 sm:px-4">
          <PressureChart
            eps={setup.areaRatio}
            alphaDeg={setup.halfAngleDeg}
            flow={flow}
            shock={choked?.shock ?? null}
            paPc={paPc}
            stale={stale}
          />
        </div>
      </Panel>

      <div className="grid gap-6 xl:grid-cols-2">
        <Panel title="Mixture ratio" caption="at this pc, ε and ambient">
          <div className="graph-paper px-2 py-3 sm:px-4">
            {sweeps.of === null ? (
              <p className="p-2 text-sm text-muted">
                {setup.custom !== null ? 'A custom gas has no mixture ratio to sweep.' : 'The solid has a fixed composition: no O/F to sweep.'}
              </p>
            ) : (
              <OfSweepChart points={sweeps.of} current={{ of: setup.of ?? 0, isp: choked?.isp ?? null, tc: state.props.tc }} peak={e.peak} stoich={setup.propellant?.ofStoich ?? null} stale={stale} />
            )}
          </div>
        </Panel>
        <Panel title="Altitude" caption="1976 US Standard Atmosphere">
          <div className="graph-paper px-2 py-3 sm:px-4">
            <AltitudeChart
              points={sweeps.altitude}
              current={setup.altitudeKm === null ? null : { km: setup.altitudeKm, thrust: choked?.thrust ?? null, isp: choked?.isp ?? null }}
              optimumKm={sweeps.optimumKm} stale={stale} />
          </div>
        </Panel>
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <Panel title="Expansion ratio" caption="Isp at the current ambient">
          <div className="graph-paper px-2 py-3 sm:px-4">
            <EpsChart
              points={sweeps.eps.points}
              current={setup.areaRatio}
              currentIsp={choked?.isp ?? null}
              optimum={state.performance?.optimumEps ?? Infinity}
              stale={stale}
            />
          </div>
        </Panel>
        <Panel title="Propellants compared" caption="each at its peak-Isp O/F">
          <PropellantCompare rows={compare} currentId={setup.custom === null ? (setup.propellant?.id ?? null) : null} stale={stale} />
          <p className="px-4 pb-3 pt-1 text-xs text-muted">
            Same pc ({formatValue(setup.pcEffBar, 4)} bar), ε, half-angle, η and surroundings for each, in {setup.mode} mode. Density Isp favours dense propellants
            for volume-limited stages.
          </p>
        </Panel>
      </div>
    </CalculatorLayout>
  )
}
