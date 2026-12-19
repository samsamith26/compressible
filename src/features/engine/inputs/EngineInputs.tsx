import { useId } from 'react'
import { NumberField } from '@/components/NumberField'
import { messageFor } from '@/lib/fields'
import { ofRange, propellantById, PROPELLANTS } from '../propellants'
import { CUSTOM } from '../text'
import type { Engine } from '../useEngine'
import { OfSlider } from './OfSlider'
import { Segmented } from './Segmented'

const KIND_NOTE = {
  liquid: 'Liquid bipropellant',
  hybrid: 'Hybrid: liquid oxidizer, solid fuel',
  solid: 'Solid, fixed composition (68 % AP, 18 % Al, 14 % HTPB); no O/F',
} satisfies Record<string, string>

function PropellantSelect({ value, onChange }: { readonly value: string; readonly onChange: (id: string) => void }) {
  const id = useId()
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        Propellant
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-10 w-full cursor-pointer rounded-md border border-rule bg-panel px-3 text-base outline-none focus:border-ring"
      >
        {PROPELLANTS.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
        <option value={CUSTOM}>Custom (enter Tc, γ, MW)</option>
      </select>
    </div>
  )
}

/** Every Engine input, in the order a designer would set them: chemistry, chamber, nozzle, surroundings. */
export function EngineInputs({ e }: { readonly e: Engine }) {
  const { text, error, state } = e
  const isCustom = text.propellant === CUSTOM
  // An unknown id falls back to the default propellant, as in the model.
  const propellant = isCustom ? null : (propellantById(text.propellant) ?? state.setup.propellant)
  const range = propellant === null ? null : ofRange(propellant)
  const err = (f: Parameters<typeof messageFor>[1]) => messageFor(error, f)
  const set = (f: Parameters<Engine['setText']>[0]) => (t: string) => e.setText(f, t)

  return (
    <>
      <PropellantSelect value={isCustom ? CUSTOM : (propellant?.id ?? text.propellant)} onChange={e.setPropellant} />
      <p className="-mt-1 text-xs text-muted">
        {isCustom ? 'Your own gas: chamber properties are fixed, not from the CEA tables' : KIND_NOTE[propellant?.kind ?? 'liquid']}
      </p>
      {isCustom ? (
        <div className="grid grid-cols-2 gap-x-3">
          <NumberField quantity={{ label: 'Tc', name: 'chamber temp.', unit: 'K' }} value={text.customTc} onChange={set('customTc')} error={err('customTc')} />
          <NumberField quantity={{ label: 'γ', name: 'cp/cv' }} value={text.customGamma} onChange={set('customGamma')} error={err('customGamma')} />
          <NumberField quantity={{ label: 'MW', name: 'molar mass', unit: 'kg/kmol' }} value={text.customMw} onChange={set('customMw')} error={err('customMw')} />
          <NumberField quantity={{ label: 'ρ', name: 'bulk density', unit: 'g/cm³' }} value={text.customRho} onChange={set('customRho')} error={err('customRho')} />
        </div>
      ) : null}
      {range === null || propellant === null ? null : (
        <div className="grid gap-1">
          <NumberField
            quantity={{ label: 'O/F', name: 'oxidizer-to-fuel mass ratio' }}
            value={text.of}
            onChange={set('of')}
            error={err('of')}
            tone="up"
          />
          <OfSlider
            range={range}
            value={state.setup.propellant === propellant ? (state.setup.of ?? range[0]) : range[0]}
            stoich={propellant.ofStoich}
            peak={e.peak?.of ?? null}
            onChange={e.setOf}
          />
        </div>
      )}
      <div className="grid grid-cols-2 gap-x-3">
        <NumberField quantity={{ label: 'pc', name: 'chamber pressure', unit: 'bar' }} value={text.pc} onChange={set('pc')} error={err('pc')} tone="up" />
        <NumberField quantity={{ label: 'Throttle', name: '% of pc', unit: '%' }} value={text.throttle} onChange={set('throttle')} error={err('throttle')} />
      </div>
      <Segmented
        label="Expansion"
        options={[
          { value: 'frozen', name: 'Frozen' },
          { value: 'equilibrium', name: 'Equilibrium' },
        ]}
        value={text.mode}
        onChange={e.setMode}
      />
      <p className="-mt-1 text-xs text-muted">
        {text.mode === 'frozen'
          ? 'Composition fixed at the chamber: γ is the frozen value.'
          : 'Uses the chamber’s equilibrium γ in a perfect gas: an approximation, within about 5 % of CEA’s equilibrium Isp.'}
      </p>
      <NumberField
        quantity={{ label: 'Tc override', name: 'manual: decoupled from chemistry', unit: 'K' }}
        value={text.tcOverride}
        onChange={set('tcOverride')}
        error={err('tcOverride')}
        hint={text.tcOverride.trim() === '' ? 'blank: Tc from the chemistry' : 'MW and γ still come from the chemistry'}
      />
      <Segmented
        label="Nozzle exit given as"
        options={[
          { value: 'eps', name: 'Area ratio ε' },
          { value: 'ae', name: 'Exit area' },
        ]}
        value={text.areaMode}
        onChange={e.setAreaMode}
      />
      <div className="grid grid-cols-2 gap-x-3">
        {text.areaMode === 'eps' ? (
          <NumberField quantity={{ label: 'ε', name: 'Ae/At' }} value={text.eps} onChange={set('eps')} error={err('eps')} tone="up" />
        ) : (
          <NumberField quantity={{ label: 'Ae', name: 'exit area', unit: 'cm²' }} value={text.ae} onChange={set('ae')} error={err('ae')} tone="up" />
        )}
        <NumberField quantity={{ label: 'At', name: 'throat area', unit: 'cm²' }} value={text.at} onChange={set('at')} error={err('at')} />
        <NumberField quantity={{ label: 'α', name: 'half-angle', unit: '°' }} value={text.alpha} onChange={set('alpha')} error={err('alpha')} />
        <NumberField quantity={{ label: 'η c*', name: 'combustion eff.', unit: '%' }} value={text.eta} onChange={set('eta')} error={err('eta')} />
      </div>
      <Segmented
        label="Surroundings"
        options={[
          { value: 'alt', name: 'Altitude' },
          { value: 'pa', name: 'Pressure' },
        ]}
        value={text.ambientMode}
        onChange={e.setAmbientMode}
      />
      {text.ambientMode === 'alt' ? (
        <NumberField
          quantity={{ label: 'h', name: 'altitude (1976 US Std. Atm.)', unit: 'km' }}
          value={text.alt}
          onChange={set('alt')}
          error={err('alt')}
          hint="0 to 86 km, Earth"
        />
      ) : (
        <NumberField
          quantity={{ label: 'pa', name: 'ambient pressure', unit: 'kPa' }}
          value={text.pa}
          onChange={set('pa')}
          error={err('pa')}
          hint="0 for vacuum"
        />
      )}
    </>
  )
}
