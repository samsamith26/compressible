import type { ReactNode } from 'react'
import { Readout, type ReadoutRow } from '@/components/Readout'
import { cn } from '@/lib/cn'
import { formatValue } from '@/lib/format'
import { EPS_REF } from '../propellants'
import type { EngineState } from '../text'

function row(key: string, label: string, name: string, value: number | null, unit?: string): ReadoutRow {
  return { key, quantity: unit === undefined ? { label, name } : { label, name, unit }, value }
}

/** All Engine outputs, in the calculators' key/value style, grouped by what they describe. */
export function EngineReadout({ state, stale }: { readonly state: EngineState; readonly stale: boolean }) {
  const n = state.solution
  const p = state.performance
  if (n.kind !== 'choked' || p === null) return null
  const performance = [
    row('F', 'F', 'thrust', n.thrust / 1000, 'kN'),
    row('isp', 'Isp', 'specific impulse here', n.isp, 's'),
    row('ispSL', 'Isp sea level', 'at 101.325 kPa', p.ispSeaLevel, 's'),
    row('ispVac', 'Isp vacuum', 'at pa = 0', p.ispVacuum, 's'),
    row('dIsp', 'ρ·Isp', 'density impulse', p.densityIsp, 's·g/cm³'),
    row('cf', 'CF', 'thrust coefficient', n.thrustCoefficient),
    row('cstar', 'c*', 'characteristic velocity', n.cStar, 'm/s'),
    row('mdot', 'ṁ', 'mass flow', n.massFlow, 'kg/s'),
    ...(p.massFlowOx === null ? [] : [row('mox', 'ṁ ox', 'oxidizer flow', p.massFlowOx, 'kg/s'), row('mfuel', 'ṁ fuel', 'fuel flow', p.massFlowFuel, 'kg/s')]),
  ]
  const exit = [
    row('me', 'Me', 'exit Mach number', n.exit.mach),
    row('pe', 'pe', 'exit pressure', n.exit.pressure / 1000, 'kPa'),
    row('pa', 'pa', 'ambient pressure', state.setup.ambientPa / 1000, 'kPa'),
    row('te', 'Te', 'exit temperature', n.exit.temperature, 'K'),
    row('ve', 've', 'exit velocity', n.exit.velocity, 'm/s'),
    row('eps', 'ε', 'area ratio', state.setup.areaRatio),
    row('epsOpt', 'ε optimum', 'pe = pa here', Number.isFinite(p.optimumEps) ? p.optimumEps : null),
    row('lambda', 'λ', 'divergence factor', n.divergenceFactor),
  ]
  const chem = [
    row('tc', 'Tc', state.setup.tcOverride === null ? 'chamber temperature' : 'manual Tc', state.props.tc, 'K'),
    row('mw', 'MW', 'molar mass', state.props.mw, 'kg/kmol'),
    row('gamma', 'γ', state.setup.mode === 'frozen' ? 'frozen, chamber' : 'equilibrium, chamber', state.props.gamma),
    row('rho', 'ρ', 'bulk density', state.props.rhoBulk, 'g/cm³'),
    row('pcEff', 'pc', 'with throttle', state.setup.pcEffBar, 'bar'),
  ]
  const delta = p.ceaIspRef === null ? null : (p.appIspRef / p.ceaIspRef - 1) * 100
  return (
    <div className="grid">
      <Group title="Performance">
        <Readout rows={performance} stale={stale} />
      </Group>
      <Group title="Nozzle exit">
        <Readout rows={exit} stale={stale} />
      </Group>
      <Group title="Chamber gas">
        <Readout rows={chem} stale={stale} />
      </Group>
      <div className={cn('grid gap-1 px-4 py-3 text-sm transition-opacity', stale && 'opacity-45')}>
        <p>
          <span className="font-medium">Against CEA</span>{' '}
          <span className="text-muted">
            vacuum Isp at ε = {EPS_REF}, α = 0°, η = 100 % ({state.setup.mode})
          </span>
        </p>
        <p className="num">
          This app {formatValue(p.appIspRef, 4)} s, CEA {p.ceaIspRef === null ? '—' : `${formatValue(p.ceaIspRef, 4)} s`}
          {delta === null ? null : ` (app ${delta >= 0 ? '+' : '−'}${formatValue(Math.abs(delta), 2)} %)`}
        </p>
        {p.ceaIspRef === null ? (
          <p className="text-xs text-muted">
            {state.setup.tcOverride !== null
              ? 'No CEA value: Tc is set by hand.'
              : state.setup.custom !== null
                ? 'No CEA value for a custom gas.'
                : 'CEA has no frozen value here: liquid Al₂O₃ in the exhaust leaves its tabulated range.'}
          </p>
        ) : null}
      </div>
    </div>
  )
}

function Group({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  return (
    <div className="border-b border-rule">
      <h3 className="px-4 pt-3 text-sm font-medium text-muted">{title}</h3>
      {children}
    </div>
  )
}
