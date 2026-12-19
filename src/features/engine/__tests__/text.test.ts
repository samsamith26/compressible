import { describe, expect, it } from 'vitest'
import { CUSTOM, ENGINE_DEFAULTS, solveEngineText, type EngineField, type EngineState, type EngineText } from '../text'

function solve(patch: Partial<EngineText> = {}): EngineState {
  const r = solveEngineText({ ...ENGINE_DEFAULTS, ...patch })
  if (!r.ok) throw new Error(`${r.field}: ${r.message}`)
  return r.value
}

function errorOf(patch: Partial<EngineText>): { field: EngineField; message: string } {
  const r = solveEngineText({ ...ENGINE_DEFAULTS, ...patch })
  if (r.ok) throw new Error('expected an error')
  return { field: r.field, message: r.message }
}

describe('solveEngineText defaults', () => {
  it('opens on a Merlin-like LOX/RP-1 engine at sea level', () => {
    const s = solve()
    expect(s.setup.propellant?.id).toBe('lox-rp1')
    expect(s.setup.ambientPa).toBeCloseTo(101325, 6)
    expect(s.setup.throatAreaM2).toBeCloseTo(0.05, 12)
    if (s.solution.kind !== 'choked') throw new Error('expected choked')
    expect(s.solution.regime).toBe('overexpanded')
    expect(s.solution.separation).toBe(false)
    expect(s.solution.isp).toBeGreaterThan(280)
    expect(s.solution.isp).toBeLessThan(310)
    const p = s.performance
    expect(p).not.toBeNull()
    expect(p?.ispSeaLevel).toBeCloseTo(s.solution.isp, 9)
    expect(p?.ispVacuum ?? 0).toBeGreaterThan(s.solution.isp)
    expect(p?.optimumEps ?? 0).toBeLessThan(16)
    expect((p?.massFlowOx ?? 0) + (p?.massFlowFuel ?? 0)).toBeCloseTo(s.solution.massFlow, 9)
    expect((p?.massFlowOx ?? 0) / (p?.massFlowFuel ?? 1)).toBeCloseTo(2.3, 9)
    expect(p?.densityIsp).toBeCloseTo(s.solution.isp * s.props.rhoBulk, 9)
    // App vacuum Isp at ε = 40 is within a few percent of CEA's frozen value.
    expect(Math.abs((p?.appIspRef ?? 0) / (p?.ceaIspRef ?? 1) - 1)).toBeLessThan(0.03)
  })
})

describe('inputs', () => {
  it('evaluates the chemistry and nozzle at the throttled pc', () => {
    const half = solve({ throttle: '50' })
    expect(half.setup.pcEffBar).toBe(50)
    expect(half.input.chamberPressure).toBe(50e5)
    expect(half.props.tc).toBeLessThan(solve().props.tc)
  })

  it('takes the exit area instead of ε', () => {
    const s = solve({ areaMode: 'ae', ae: '4000', at: '500' })
    expect(s.setup.areaRatio).toBe(8)
  })

  it('applies a manual Tc but keeps MW and γ from the chemistry', () => {
    const base = solve()
    const s = solve({ tcOverride: '3000' })
    expect(s.props.tc).toBe(3000)
    expect(s.props.mw).toBe(base.props.mw)
    expect(s.performance?.ceaIspRef).toBeNull()
  })

  it('uses Custom gas properties with no O/F split and no CEA value', () => {
    const s = solve({ propellant: CUSTOM, customTc: '3200', customGamma: '1.25', customMw: '20', customRho: '1.1', of: 'junk' })
    expect(s.props).toEqual({ tc: 3200, gamma: 1.25, mw: 20, rhoBulk: 1.1, ispVacCea: null })
    expect(s.performance?.massFlowOx).toBeNull()
  })

  it('treats the solid as having no O/F', () => {
    const s = solve({ propellant: 'apcp', of: 'junk', pc: '70' })
    expect(s.setup.of).toBeNull()
    expect(s.performance?.massFlowFuel).toBeNull()
    expect(s.performance?.ceaIspRef).toBeNull()
  })

  it('switches frozen and equilibrium γ', () => {
    expect(solve({ mode: 'equilibrium' }).props.gamma).toBeLessThan(solve().props.gamma)
  })

  it('reads ambient as altitude or pressure', () => {
    expect(solve({ alt: '86' }).setup.ambientPa).toBeLessThan(1)
    const vac = solve({ ambientMode: 'pa', pa: '0' })
    expect(vac.setup.altitudeKm).toBeNull()
    expect(vac.performance?.optimumEps).toBe(Infinity)
    if (vac.solution.kind === 'choked') expect(vac.solution.regime).toBe('underexpanded')
  })

  it('reports an unchoked nozzle as a result, without performance', () => {
    const s = solve({ pc: '1', eps: '16' })
    expect(s.solution.kind).toBe('unchoked')
    expect(s.performance).toBeNull()
    expect(solve({ pc: '1', ambientMode: 'pa', pa: '0' }).solution.kind).toBe('choked')
  })
})

describe('validation', () => {
  const cases: readonly (readonly [Partial<EngineText>, EngineField, string])[] = [
    [{ of: '' }, 'of', 'Enter a number for O/F'],
    [{ of: '0' }, 'of', 'O/F must be greater than 0'],
    [{ of: '5' }, 'of', 'O/F must be between 1.5 and 4.5'],
    [{ pc: '0' }, 'pc', 'pc must be greater than 0 and at most 1000 bar'],
    [{ pc: '500' }, 'pc', "pc must be between 1 and 400 bar (the CEA table's range)"],
    [{ throttle: '0' }, 'throttle', 'Throttle must be greater than 0 and at most 120 %'],
    [{ at: '-1' }, 'at', 'Throat area must be greater than 0 and at most 100000 cm²'],
    [{ eps: '0.5' }, 'eps', 'ε must be between 1 and 1000'],
    [{ areaMode: 'ae', ae: '100' }, 'ae', 'Exit area must be between At and 1000 × At'],
    [{ alpha: '50' }, 'alpha', 'Half-angle must be between 0 and 45°'],
    [{ eta: '40' }, 'eta', 'c* efficiency must be between 50 and 100 %'],
    [{ tcOverride: '100' }, 'tcOverride', 'Tc must be between 300 and 6000 K'],
    [{ alt: '90' }, 'alt', 'Altitude must be between 0 and 86 km'],
    [{ ambientMode: 'pa', pa: '-1' }, 'pa', 'Ambient pressure must be between 0 and 200 kPa'],
    [{ propellant: CUSTOM, customTc: '9000' }, 'customTc', 'Tc must be between 300 and 6000 K'],
    [{ propellant: CUSTOM, customGamma: '1' }, 'customGamma', 'γ must be greater than 1 and at most 2'],
    [{ propellant: CUSTOM, customMw: '0' }, 'customMw', 'MW must be between 1 and 200 kg/kmol'],
    [{ propellant: CUSTOM, customRho: '0' }, 'customRho', 'Density must be greater than 0 and at most 20 g/cm³'],
  ]
  it.each(cases)('%o → %s', (patch, field, message) => {
    expect(errorOf(patch)).toEqual({ field, message })
  })

  it('explains a throttled pc that leaves the grid', () => {
    expect(errorOf({ pc: '1.5', throttle: '50' })).toEqual({
      field: 'pc',
      message: "At 50 % throttle, pc is 0.75 bar; pc must be between 1 and 400 bar (the CEA table's range)",
    })
  })

  it('falls back to the default propellant for an unknown id', () => {
    expect(solve({ propellant: 'nope' }).setup.propellant?.id).toBe('lox-rp1')
  })
})
