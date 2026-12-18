import { describe, expect, it } from 'vitest'
import { machFromAreaRatio, normalShock, pressureRatio } from '../index'
import {
  cStar,
  divergenceFactor,
  flowAtArea,
  G0,
  optimumAreaRatio,
  solveNozzle,
  type ChokedNozzle,
  type NozzleInput,
} from '../nozzle'
import { expectError, expectRel, unwrap } from './helpers'

const GAS = { gamma: 1.2, molarMass: 22, chamberTemperature: 3000 }
const BASE: NozzleInput = {
  gas: GAS,
  chamberPressure: 70e5,
  throatArea: 0.01,
  areaRatio: 10,
  halfAngleDeg: 0,
  cStarEfficiency: 1,
  ambientPressure: 0,
}

function choked(input: NozzleInput): ChokedNozzle {
  const r = unwrap(solveNozzle(input))
  if (r.kind !== 'choked') throw new Error('expected a choked nozzle')
  return r
}

/** CF of an ideal nozzle in vacuum as ε → ∞ (Sutton; Hill & Peterson). */
const CF_INF_12 = 2.2465778759
const CF_INF_14 = 1.8116291484

describe('textbook values', () => {
  it('c* = √(R Tc)/Γ', () => {
    expectRel(cStar(GAS), 1641.85774, 1e-8)
    // Γ(1.4) = 0.684731: with R·Tc = 1, c* = 1/Γ.
    expectRel(cStar({ gamma: 1.4, molarMass: 8314.462618, chamberTemperature: 1 }), 1 / 0.6847314564, 1e-9)
  })

  it('vacuum CF: 1.7423 at γ = 1.2, ε = 10, Anderson M = 5, and the ε → ∞ limit', () => {
    expectRel(choked(BASE).thrustCoefficient, 1.7423074795, 1e-8)
    const m5 = choked({ ...BASE, gas: { ...GAS, gamma: 1.4 }, areaRatio: 25 })
    expectRel(m5.exit.mach, 5, 1e-9)
    expectRel(m5.exit.pressure / 70e5, 0.00189003838, 1e-8)
    expectRel(m5.thrustCoefficient, 1.70103454, 1e-8)
    // CF approaches CF∞ slowly (the deficit falls like ε^−(γ−1)): within 0.02 % at γ = 1.4, ε = 1e8.
    const gas14 = { ...GAS, gamma: 1.4 }
    expectRel(choked({ ...BASE, gas: gas14, areaRatio: 1e8 }).thrustCoefficient, CF_INF_14, 2e-4)
    const cfs = [1e2, 1e4, 1e6, 1e10].map((e) => choked({ ...BASE, areaRatio: e }).thrustCoefficient)
    for (let k = 1; k < cfs.length; k++) expect(cfs[k] ?? 0).toBeGreaterThan(cfs[k - 1] ?? Infinity)
    expect(cfs.at(-1) ?? Infinity).toBeLessThan(CF_INF_12)
    expectRel(cfs.at(-1) ?? 0, CF_INF_12, 3e-3)
  })

  it('divergence factor λ = (1 + cos α)/2', () => {
    expect(divergenceFactor(0)).toBe(1)
    expectRel(divergenceFactor(15), 0.98296291, 1e-8)
    const lambda = divergenceFactor(15)
    const coned = choked({ ...BASE, halfAngleDeg: 15 })
    const straight = choked(BASE)
    const pressureTerm = (straight.exit.pressure / 70e5) * 10
    expectRel(coned.thrustCoefficient, lambda * (straight.thrustCoefficient - pressureTerm) + pressureTerm, 1e-9)
    expect(coned.divergenceFactor).toBe(lambda)
  })

  it('mass flow, thrust and Isp are consistent', () => {
    const n = choked(BASE)
    expectRel(n.cStar, 1641.85774, 1e-8)
    expectRel(n.massFlow, (70e5 * 0.01) / 1641.85774, 1e-8)
    expectRel(n.thrust, n.thrustCoefficient * 70e5 * 0.01, 1e-12)
    expectRel(n.isp, n.thrust / (n.massFlow * G0), 1e-12)
    expectRel(n.isp, (n.thrustCoefficient * n.cStar) / G0, 1e-12)
    // Supersonic exit velocity from the energy equation.
    const R = 8314.462618 / 22
    const ve = Math.sqrt(((2 * 1.2) / 0.2) * R * 3000 * (1 - (n.exit.pressure / 70e5) ** (0.2 / 1.2)))
    expectRel(n.exit.velocity, ve, 1e-9)
    expectRel(n.exit.temperature, 3000 * (n.exit.pressure / 70e5) ** (0.2 / 1.2), 1e-9)
  })
})

describe('limiting cases', () => {
  it('ε = 1 exits at M = 1 and chokes down to the critical pressure ratio', () => {
    const gas = { ...GAS, gamma: 1.4 }
    const n = choked({ ...BASE, gas, areaRatio: 1, ambientPressure: 1e5 })
    expect(n.exit.mach).toBe(1)
    expectRel(n.exit.pressure / 70e5, 0.528281788, 1e-8)
    const limit = unwrap(solveNozzle({ ...BASE, gas, areaRatio: 1, ambientPressure: 0.53 * 70e5 }))
    expect(limit.kind).toBe('unchoked')
    if (limit.kind === 'unchoked') expectRel(limit.maxAmbientPressure / 70e5, 0.528281788, 1e-8)
  })

  it('vacuum is always under-expanded', () => {
    const n = choked(BASE)
    expect(n.regime).toBe('underexpanded')
    expect(n.separation).toBe(false)
    expect(n.shock).toBeNull()
  })

  it('pe = pa is the ideal regime, where CF is the momentum term alone', () => {
    const pe = choked(BASE).exit.pressure
    const n = choked({ ...BASE, ambientPressure: pe })
    expect(n.regime).toBe('ideal')
    expectRel(n.thrustCoefficient, (n.massFlow * n.exit.velocity) / (70e5 * 0.01), 1e-12)
    expect(choked({ ...BASE, ambientPressure: pe * 1.02 }).regime).toBe('ideal')
    expect(choked({ ...BASE, ambientPressure: pe * 0.96 }).regime).toBe('underexpanded')
    expect(choked({ ...BASE, ambientPressure: pe * 1.05 }).regime).toBe('overexpanded')
  })

  it('c* efficiency scales c* and mass flow but not CF', () => {
    const ideal = choked(BASE)
    const n = choked({ ...BASE, cStarEfficiency: 0.9 })
    expectRel(n.cStar, 0.9 * ideal.cStar, 1e-12)
    expectRel(n.massFlow, ideal.massFlow / 0.9, 1e-12)
    expectRel(n.thrustCoefficient, ideal.thrustCoefficient, 1e-12)
    expectRel(n.isp, 0.9 * ideal.isp, 1e-12)
    expectRel(n.exit.temperature, 0.81 * ideal.exit.temperature, 1e-12)
  })
})

describe('choking and regimes', () => {
  const rp1 = { gamma: 1.21, molarMass: 22.7, chamberTemperature: 3600 }
  const engine: NozzleInput = { ...BASE, gas: rp1, areaRatio: 16, chamberPressure: 1e5, ambientPressure: 101325 }

  it('is unchoked at 1 bar at sea level and choked in vacuum', () => {
    const sea = unwrap(solveNozzle(engine))
    expect(sea.kind).toBe('unchoked')
    if (sea.kind === 'unchoked') {
      const mSub = unwrap(machFromAreaRatio(16, 1.21, 'subsonic'))
      expectRel(sea.maxAmbientPressure, 1e5 * pressureRatio(mSub, 1.21), 1e-9)
    }
    expect(unwrap(solveNozzle({ ...engine, ambientPressure: 0 })).kind).toBe('choked')
  })

  it('flags Summerfield separation only when over-expanded below 0.4 pa', () => {
    const pe = choked({ ...engine, chamberPressure: 70e5, ambientPressure: 0 }).exit.pressure
    const mild = choked({ ...engine, chamberPressure: 70e5, ambientPressure: pe * 2 })
    expect(mild).toMatchObject({ regime: 'overexpanded', separation: false })
    const deep = choked({ ...engine, chamberPressure: 70e5, ambientPressure: pe * 3 })
    expect(deep).toMatchObject({ regime: 'overexpanded', separation: true })
  })
})

describe('validation', () => {
  const bad: readonly (readonly [Partial<NozzleInput>, string])[] = [
    [{ gas: { ...GAS, molarMass: 0 } }, 'molar mass must be greater than 0'],
    [{ gas: { ...GAS, chamberTemperature: -1 } }, 'chamber temperature must be greater than 0'],
    [{ chamberPressure: 0 }, 'chamber pressure must be greater than 0'],
    [{ throatArea: 0 }, 'throat area must be greater than 0'],
    [{ areaRatio: 0.9 }, 'expansion ratio must be at least 1'],
    [{ halfAngleDeg: 90 }, 'nozzle half-angle must be between 0 and 90'],
    [{ halfAngleDeg: -1 }, 'nozzle half-angle must be between 0 and 90'],
    [{ cStarEfficiency: 0 }, 'c* efficiency must be between 0 and 1'],
    [{ cStarEfficiency: 1.01 }, 'c* efficiency must be between 0 and 1'],
    [{ ambientPressure: -1 }, 'ambient pressure must be at least 0'],
  ]
  it.each(bad)('rejects %o', (patch, message) => {
    const r = solveNozzle({ ...BASE, ...patch })
    expectError(r, 'OUT_OF_RANGE')
    if (!r.ok) expect(r.error.message).toBe(message)
  })

  it('rejects γ ≤ 1 and non-finite input', () => {
    expectError(solveNozzle({ ...BASE, gas: { ...GAS, gamma: 1 } }), 'INVALID_GAMMA')
    expectError(solveNozzle({ ...BASE, chamberPressure: Number.NaN }), 'NOT_FINITE')
  })
})

describe('normal shock inside the nozzle', () => {
  const gamma = 1.21
  const engine: NozzleInput = {
    ...BASE,
    gas: { gamma, molarMass: 22.7, chamberTemperature: 3600 },
    areaRatio: 16,
    chamberPressure: 70e5,
  }

  /** Independent march: shock at As, then subsonic isentropic flow with the new A* to ε. */
  function exitPressureWithShockAt(as: number): number {
    const m1 = unwrap(machFromAreaRatio(as, gamma, 'supersonic'))
    const s = unwrap(normalShock(m1, gamma))
    const me = unwrap(machFromAreaRatio(16 * s.p02P01, gamma, 'subsonic'))
    return 70e5 * s.p02P01 * pressureRatio(me, gamma)
  }

  function bisectShockArea(pa: number): number {
    let lo = 1.000001
    let hi = 16
    for (let k = 0; k < 200; k++) {
      const mid = 0.5 * (lo + hi)
      // Moving the shock downstream lowers the exit pressure.
      if (exitPressureWithShockAt(mid) > pa) lo = mid
      else hi = mid
    }
    return 0.5 * (lo + hi)
  }

  it('places the shock where the exit pressure matches ambient', () => {
    for (const fraction of [0.15, 0.3, 0.6, 0.9]) {
      const pa = fraction * 70e5
      const n = choked({ ...engine, ambientPressure: pa })
      expect(n.regime).toBe('shockInNozzle')
      expect(n.separation).toBe(false)
      const shock = n.shock
      if (shock === null) throw new Error('expected a shock')
      expectRel(shock.areaRatio, bisectShockArea(pa), 1e-7)
      expect(n.exit.mach).toBeLessThan(1)
      expectRel(n.exit.pressure, pa, 1e-9)
      expectRel(exitPressureWithShockAt(shock.areaRatio), pa, 1e-8)
      const jump = unwrap(normalShock(shock.mach1, gamma))
      expectRel(shock.mach2, jump.m2, 1e-12)
      expectRel(shock.p02P01, jump.p02P01, 1e-9)
      // No pressure thrust: pe = pa.
      expectRel(n.thrustCoefficient, (n.massFlow * n.exit.velocity) / (70e5 * 0.01), 1e-9)
    }
  })

  it('moves continuously to the exit plane at the regime boundary', () => {
    const free = choked(engine)
    const atExit = free.exit.pressure * unwrap(normalShock(free.exit.mach, gamma)).p2P1
    const just = choked({ ...engine, ambientPressure: atExit * 1.0001 })
    expect(just.regime).toBe('shockInNozzle')
    expectRel(just.shock?.areaRatio ?? 0, 16, 1e-3)
    expect(choked({ ...engine, ambientPressure: atExit * 0.9999 }).regime).toBe('overexpanded')
  })
})

describe('optimumAreaRatio', () => {
  it('gives pe = pa', () => {
    const eps = unwrap(optimumAreaRatio(101325 / 70e5, 1.2))
    const n = choked({ ...BASE, areaRatio: eps, ambientPressure: 101325 })
    expectRel(n.exit.pressure, 101325, 1e-9)
    expect(n.regime).toBe('ideal')
  })

  it('is unbounded in vacuum and 1 at or above the critical ratio', () => {
    expect(unwrap(optimumAreaRatio(0, 1.2))).toBe(Infinity)
    expect(unwrap(optimumAreaRatio(0.6, 1.4))).toBe(1)
  })

  it('rejects ratios outside [0, 1)', () => {
    expectError(optimumAreaRatio(-0.1, 1.2), 'OUT_OF_RANGE')
    expectError(optimumAreaRatio(1, 1.2), 'OUT_OF_RANGE')
    expectError(optimumAreaRatio(0.1, 1), 'INVALID_GAMMA')
  })
})

describe('flowAtArea', () => {
  it('is sonic at the throat and follows each branch', () => {
    expect(unwrap(flowAtArea(1, 'converging', 1.4, null)).mach).toBe(1)
    const sub = unwrap(flowAtArea(25, 'converging', 1.4, null))
    expectRel(sub.mach, 0.02315, 1e-3)
    const sup = unwrap(flowAtArea(25, 'diverging', 1.4, null))
    expectRel(sup.mach, 5, 1e-9)
    expectRel(sup.pPc, 0.00189003838, 1e-8)
    expectRel(sup.tTc, 1 / 6, 1e-12)
  })

  it('is subsonic behind an internal shock, with the stagnation-pressure loss', () => {
    const n = choked({
      ...BASE,
      gas: { gamma: 1.21, molarMass: 22.7, chamberTemperature: 3600 },
      areaRatio: 16,
      ambientPressure: 0.3 * 70e5,
    })
    const shock = n.shock
    if (shock === null) throw new Error('expected a shock')
    const ahead = unwrap(flowAtArea(shock.areaRatio * 0.999, 'diverging', 1.21, shock))
    expect(ahead.mach).toBeGreaterThan(1)
    const exit = unwrap(flowAtArea(16, 'diverging', 1.21, shock))
    expectRel(exit.mach, n.exit.mach, 1e-9)
    expectRel(exit.pPc, 0.3, 1e-9)
  })

  it('rejects area ratios below 1', () => {
    expectError(flowAtArea(0.5, 'diverging', 1.4, null), 'OUT_OF_RANGE')
  })
})
