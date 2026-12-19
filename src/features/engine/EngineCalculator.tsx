import { useMemo } from 'react'
import { CalculatorLayout } from '@/components/CalculatorLayout'
import { Panel } from '@/components/Panel'
import { EngineInputs } from './inputs/EngineInputs'
import { Segmented } from './inputs/Segmented'
import { altitudeSweep, compareAll, epsSweep, ofSweep, optimumAltitude } from './sweeps'
import { NOZZLE_SHADES, useEngine } from './useEngine'
import { AltitudeChart } from './views/AltitudeChart'
import { EngineReadout } from './views/EngineReadout'
import { EpsChart } from './views/EpsChart'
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
    () => ({
      of: ofSweep(state),
      altitude: altitudeSweep(state),
      optimumKm: optimumAltitude(state),
      eps: epsSweep(state),
      compare: compareAll(state),
    }),
    [state],
  )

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
              gamma={state.props.gamma}
              shock={choked?.shock ?? null}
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
            gamma={state.props.gamma}
            shock={choked?.shock ?? null}
            paPc={setup.ambientPa / (setup.pcEffBar * 1e5)}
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
              <OfSweepChart points={sweeps.of} current={setup.of ?? 0} peak={e.peak} stoich={setup.propellant?.ofStoich ?? null} stale={stale} />
            )}
          </div>
        </Panel>
        <Panel title="Altitude" caption="1976 US Standard Atmosphere">
          <div className="graph-paper px-2 py-3 sm:px-4">
            <AltitudeChart points={sweeps.altitude} currentKm={setup.altitudeKm} optimumKm={sweeps.optimumKm} stale={stale} />
          </div>
        </Panel>
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <Panel title="Expansion ratio" caption="Isp at the current ambient">
          <div className="graph-paper px-2 py-3 sm:px-4">
            <EpsChart
              points={sweeps.eps.points}
              current={setup.areaRatio}
              currentIsp={choked?.isp ?? 0}
              optimum={state.performance?.optimumEps ?? Infinity}
              stale={stale}
            />
          </div>
        </Panel>
        <Panel title="Propellants compared" caption="each at its peak-Isp O/F">
          <PropellantCompare rows={sweeps.compare} currentId={setup.custom === null ? (setup.propellant?.id ?? null) : null} stale={stale} />
          <p className="px-4 pb-3 pt-1 text-xs text-muted">
            Same pc ({setup.pcEffBar} bar), ε, half-angle, η and surroundings for each, in {setup.mode} mode. Density Isp favours dense propellants
            for volume-limited stages.
          </p>
        </Panel>
      </div>
    </CalculatorLayout>
  )
}
