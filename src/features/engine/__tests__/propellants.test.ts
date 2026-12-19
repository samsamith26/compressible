import { describe, expect, it } from 'vitest'
import { solveNozzle, type Result } from '@/physics'
import grid from '../data/cea-propellants.json'
import midpoints from './fixtures/cea-midpoints.json'
import { chamberProperties, EPS_REF, ofRange, PC_GRID_BAR, propellantById, PROPELLANTS, type ExpansionMode } from '../propellants'

function value<T>(r: Result<T>): T {
  if (!r.ok) throw new Error(r.error.message)
  return r.value
}

function mustGet(id: string) {
  const p = propellantById(id)
  if (p === undefined) throw new Error(`no propellant ${id}`)
  return p
}

function vacuumIsp(tc: number, mw: number, gamma: number, eps: number, alphaDeg = 0): number {
  const r = value(
    solveNozzle({
      gas: { gamma, molarMass: mw, chamberTemperature: tc },
      chamberPressure: 1e6,
      throatArea: 0.01,
      areaRatio: eps,
      halfAngleDeg: alphaDeg,
      cStarEfficiency: 1,
      ambientPressure: 0,
    }),
  )
  if (r.kind !== 'choked') throw new Error('unchoked in vacuum')
  return r.isp
}

describe('propellant table', () => {
  it('lists the six propellants with their kinds', () => {
    expect(PROPELLANTS.map((p) => p.id)).toEqual(['lox-lh2', 'lox-rp1', 'lox-ch4', 'n2o4-mmh', 'n2o-htpb', 'apcp'])
    expect(propellantById('n2o-htpb')?.kind).toBe('hybrid')
    expect(propellantById('apcp')?.kind).toBe('solid')
    expect(propellantById('nope')).toBeUndefined()
    expect(EPS_REF).toBe(40)
    expect(PC_GRID_BAR).toEqual(grid.pc)
    expect(ofRange(mustGet('lox-lh2'))).toEqual([3, 10.5])
    expect(ofRange(mustGet('apcp'))).toBeNull()
  })

  it('runs each liquid past stoichiometric to about 1.3× stoichiometric', () => {
    const ends: Record<string, number> = { 'lox-lh2': 10.5, 'lox-rp1': 4.5, 'lox-ch4': 5.25, 'n2o4-mmh': 3.3 }
    for (const [id, hi] of Object.entries(ends)) {
      const p = mustGet(id)
      const range = ofRange(p)
      const stoich = p.ofStoich ?? 0
      const of = p.of ?? []
      const step = (of[1] ?? 0) - (of[0] ?? 0)
      expect(range?.[1]).toBe(hi)
      expect(hi).toBeGreaterThanOrEqual(1.3 * stoich)
      expect(hi).toBeLessThan(1.3 * stoich + step)
      // Even spacing, so the base grid's round O/F values stay exact CEA nodes.
      of.forEach((v, i) => expect(v).toBeCloseTo((of[0] ?? 0) + i * step, 9))
    }
  })

  it('keeps the hybrid range, which already passes stoichiometric', () => {
    const htpb = mustGet('n2o-htpb')
    expect(ofRange(htpb)).toEqual([3, 10])
    expect(10).toBeGreaterThan(htpb.ofStoich ?? Infinity)
  })

  it('reproduces every CEA grid point exactly', () => {
    for (const raw of grid.propellants) {
      const p = mustGet(raw.id)
      const ofs = raw.of ?? [null]
      ofs.forEach((of, i) =>
        grid.pc.forEach((pc, j) => {
          const fr = value(chamberProperties(p, of, pc, 'frozen'))
          const eq = value(chamberProperties(p, of, pc, 'equilibrium'))
          expect(fr.tc).toBe(raw.tc[i]?.[j])
          expect(fr.mw).toBe(raw.mw[i]?.[j])
          expect(fr.gamma).toBe(raw.gammaFrozen[i]?.[j])
          expect(eq.gamma).toBe(raw.gammaEq[i]?.[j])
          expect(fr.ispVacCea).toBe(raw.ispVacFrozen[i]?.[j])
          expect(eq.ispVacCea).toBe(raw.ispVacEq[i]?.[j])
          expect(fr.rhoBulk).toBe(raw.rhoBulk[i])
        }),
      )
    }
  })

  it('stays within 1 % of CEA halfway between grid points', () => {
    let worst = 0
    for (const m of midpoints.points) {
      const p = mustGet(m.id)
      const fr = value(chamberProperties(p, m.of, m.pc, 'frozen'))
      const eq = value(chamberProperties(p, m.of, m.pc, 'equilibrium'))
      for (const [got, want] of [[fr.tc, m.tc], [fr.mw, m.mw], [fr.gamma, m.gammaFrozen], [eq.gamma, m.gammaEq]]) {
        worst = Math.max(worst, Math.abs((got ?? 0) / (want ?? 1) - 1))
      }
    }
    expect(worst).toBeLessThan(0.01)
  })

  it('app frozen vacuum Isp is within 3 % of CEA frozen at ε = 40 across the grid', () => {
    let worst = 0
    for (const raw of grid.propellants) {
      raw.tc.forEach((row, i) =>
        row.forEach((tc, j) => {
          const cea = raw.ispVacFrozen[i]?.[j]
          if (cea === null || cea === undefined) return
          const app = vacuumIsp(tc, raw.mw[i]?.[j] ?? 0, raw.gammaFrozen[i]?.[j] ?? 0, EPS_REF)
          worst = Math.max(worst, Math.abs(app / cea - 1))
        }),
      )
    }
    expect(worst).toBeLessThan(0.03)
  })

  it('rejects O/F and pc outside the grid with the field named', () => {
    const lh2 = mustGet('lox-lh2')
    const of = chamberProperties(lh2, 11, 100, 'frozen')
    expect(of.ok ? '' : of.error.message).toBe('O/F must be between 3 and 10.5')
    const pc = chamberProperties(lh2, 6, 500, 'frozen')
    expect(pc.ok ? '' : pc.error.message).toBe('chamber pressure (bar) must be between 1 and 400')
  })

  it('ignores O/F for the solid and has no CEA frozen Isp for it', () => {
    const apcp = mustGet('apcp')
    const a = value(chamberProperties(apcp, null, 70, 'frozen'))
    const b = value(chamberProperties(apcp, 99, 70, 'frozen'))
    expect(a).toEqual(b)
    expect(a.ispVacCea).toBeNull()
    expect(value(chamberProperties(apcp, null, 70, 'equilibrium')).ispVacCea).toBeGreaterThan(300)
  })
})

describe('engine sanity cases', () => {
  const modes: readonly ExpansionMode[] = ['frozen']
  it('RS-25-like LOX/LH2 (O/F 6, 206 bar, ε 69) gives vacuum Isp in the 450s', () => {
    for (const mode of modes) {
      const c = value(chamberProperties(mustGet('lox-lh2'), 6, 206, mode))
      const isp = vacuumIsp(c.tc, c.mw, c.gamma, 69)
      expect(isp).toBeGreaterThanOrEqual(450)
      expect(isp).toBeLessThan(460)
    }
  })

  it('Merlin-like LOX/RP-1 (O/F 2.36, 97 bar, ε 16, α 15°) gives sea-level Isp of 280–310 s', () => {
    const c = value(chamberProperties(mustGet('lox-rp1'), 2.36, 97, 'frozen'))
    const r = value(
      solveNozzle({
        gas: { gamma: c.gamma, molarMass: c.mw, chamberTemperature: c.tc },
        chamberPressure: 97e5,
        throatArea: 0.04,
        areaRatio: 16,
        halfAngleDeg: 15,
        cStarEfficiency: 1,
        ambientPressure: 101325,
      }),
    )
    if (r.kind !== 'choked') throw new Error('unchoked')
    expect(r.isp).toBeGreaterThanOrEqual(280)
    expect(r.isp).toBeLessThanOrEqual(310)
  })
})
