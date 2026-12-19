# Rocket Engine Tab Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A fifth "Engine" tab computing ideal rocket-engine performance from CEA-interpolated propellant properties, with nozzle, plume, pressure and sweep visuals.

**Architecture:** Pure physics in `src/physics/{atmosphere,interpolate,nozzle}.ts`; feature in `src/features/engine/` (data lookup, text→solve model, `useEngine` URL hook, input and view components), lazy-loaded from `App.tsx`.

**Tech Stack:** React 19, TS 7 strict, Tailwind v4, d3-scale/d3-shape, Vitest, Playwright verify:ui.

**Spec:** `docs/superpowers/specs/2026-12-18-rocket-engine-design.md`

## Global Constraints

- No `any`, no `as` (including `as const` in new code); narrow with guards.
- `src/physics` pure, 100 % coverage, solvers return `Result`, never throw.
- UI imports physics from `@/physics` only.
- Use npm scripts only (`npm test`, `npm run lint`, `npm run typecheck`, `npm run verify:ui`).
- Every input mirrored to the URL under `en.*`; field text stored as typed.
- Commit in small steps; commits end with the Co-Authored-By line.

## Review Focus

1. pc throttled below 1 bar or above 400 bar → grid error on the pc field, not a crash.
2. Vacuum (pa = 0): optimum ε unbounded, regime under-expanded, no separation flag; sweep charts finite.
3. ε = 1 (no divergent section): exit Mach 1, choke limit equals the critical ratio, drawing degenerate but valid.
4. Custom propellant / Tc override with O/F slider hidden; APCP with no O/F and null CEA frozen Isp.
5. Drag of the exit lip past the ε range clamps; keyboard steps work.

---

### Task 1: US Standard Atmosphere 1976

**Files:** Create `src/physics/atmosphere.ts`, test `src/physics/__tests__/atmosphere.test.ts`; export from `src/physics/index.ts`.

**Produces:** `standardAtmosphere(altitudeKm: number): Result<{ altitudeKm; pressurePa; temperatureK; densityKgM3 }>`; `ATMOSPHERE_MAX_KM = 86`.

- [ ] Test: 0 km → 101325 Pa, 288.15 K, 1.2250 kg/m³; 10 km (geometric) → 26436 Pa (±0.05 %), 223.25 K; 20 km → 5474.9 Pa; 50 km → 79.78 Pa; 86 km → 0.3734 Pa (±0.5 %); −1 and 87 → OUT_OF_RANGE "altitude must be between 0 and 86"; NaN → NOT_FINITE. Continuity at each layer boundary.
- [ ] Implement: geopotential h = r0·z/(r0+z), r0 = 6356.766 km; seven layers with base h, T, lapse; p from isothermal/gradient formulas; ρ = p/(287.053·T).
- [ ] `npm test` green, commit.

### Task 2: Grid interpolation

**Files:** Create `src/physics/interpolate.ts`, test `interpolate.test.ts`; export.

**Produces:** `interface GridAxis { readonly values: readonly number[]; readonly name: string; readonly log?: boolean }`; `locate(axis: GridAxis, v: number): Result<{ i: number; t: number }>`; `bilinear(xAxis: GridAxis, yAxis: GridAxis, table: readonly (readonly number[])[], x: number, y: number): Result<number>`.

- [ ] Tests: exact at every node; midpoint is the average (linear) or geometric-midpoint weighting for `log`; outside → OUT_OF_RANGE "O/F must be between 3 and 8" with bounds; one-value axis requires nothing and is constant; last node gives i = n−2, t = 1; NaN → NOT_FINITE.
- [ ] Implement, test, commit.

### Task 3: Nozzle core

**Files:** Create `src/physics/nozzle.ts`, test `nozzle.test.ts`; export.

**Produces:**
```ts
interface NozzleGas { gamma: number; molarMass: number /* kg/kmol */; chamberTemperature: number /* K */ }
interface NozzleInput { gas: NozzleGas; chamberPressure: number /* Pa */; throatArea: number /* m² */;
  areaRatio: number; halfAngleDeg: number; cStarEfficiency: number; ambientPressure: number /* Pa */ }
type NozzleRegime = 'underexpanded' | 'ideal' | 'overexpanded' | 'shockInNozzle'
interface NormalShockInNozzle { areaRatio: number; mach1: number; mach2: number; p02P01: number }
interface ExitFlow { mach: number; pressure: number; temperature: number; velocity: number }
interface ChokedNozzle { kind: 'choked'; cStar; massFlow; exit: ExitFlow; regime; separation: boolean;
  shock: NormalShockInNozzle | null; thrustCoefficient; thrust; isp; divergenceFactor }
interface UnchokedNozzle { kind: 'unchoked'; maxAmbientPressure: number }
solveNozzle(input): Result<ChokedNozzle | UnchokedNozzle>
cStar(gas): number;  divergenceFactor(alphaDeg): number
optimumAreaRatio(pa/pc, gamma): number   // Infinity when pa = 0
flowAtArea(areaRatio, side: 'converging' | 'diverging', gamma, shock | null): { mach; pPc; tTc }
G0 = 9.80665, R_UNIVERSAL = 8314.462618
```

- [ ] Tests (textbook): c* for γ = 1.2, MW 22, Tc 3000 K vs hand value; CF∞(γ = 1.4) = 1.8114… and CF∞(1.2) = 2.2464… (vacuum, ε → 1e6 within 0.1 %); Γ(1.4) = 0.6847; λ(0) = 1, λ(15°) = 0.98296.
- [ ] Tests (limits): ε = 1 → Me = 1, maxAmbientPressure/pc = critical ratio 0.5283 (γ 1.4); vacuum → regime underexpanded, isp = vacuum value; pa = pe → regime ideal and CF equals momentum term; η = 0.9 → c* × 0.9, CF unchanged, ṁ /0.9.
- [ ] Tests (choking): LOX/RP-1-like gas, ε 16, pc 1.2 bar at pa 101325 → unchoked; same in vacuum → choked.
- [ ] Tests (regimes): over-expanded with pe < 0.4 pa → separation true; under-expanded → false.
- [ ] Validation tests: γ ≤ 1, pc ≤ 0, At ≤ 0, ε < 1, α outside [0, 90), η outside (0, 1], pa < 0, Tc ≤ 0, MW ≤ 0 → OUT_OF_RANGE / INVALID_GAMMA with names.
- [ ] Implement, test, commit.

### Task 4: Internal shock, profile and optimum

**Files:** Modify `nozzle.ts`, tests in `nozzle.test.ts`.

- [ ] Test: pa between shock-at-exit and subsonic limit → regime shockInNozzle, exit subsonic, exit pressure = pa (1e-9); shock area ratio matches an independent bisection on shock position (march: isentropic to As, normalShock, isentropic subsonic with new A* to ε, compare pe to pa) to 1e-6; shock at exit boundary continuity.
- [ ] Test: optimumAreaRatio gives pe = pa; vacuum → Infinity. flowAtArea converging/diverging branches, after-shock branch, A/A* = 1 → M 1.
- [ ] Implement, test, commit.

### Task 5: Propellant data and properties

**Files:** Create `src/features/engine/propellants.ts`, tests `__tests__/propellants.test.ts`.

**Produces:** `PROPELLANTS: readonly Propellant[]` (validated from JSON with guards), `propellantById(id)`, `chamberProperties(p, of: number | null, pcBar: number, mode: 'frozen' | 'equilibrium'): Result<{ tc; mw; gamma; rhoBulk; ispVacCea: number | null }>`, `ofRange(p)`.

- [ ] Tests: every grid node reproduced exactly; midpoints fixture within 1 % for tc, mw, γ (report max); app frozen vacuum Isp at ε 40 within 3 % of CEA frozen across all nodes; out-of-grid O/F and pc errors name the field; APCP ignores O/F, frozen CEA Isp null.
- [ ] Engine sanity: RS-25-like (LOX/LH2, O/F 6, 206 bar, ε 69, α 0, frozen) vacuum Isp in [450, 460); Merlin-like (LOX/RP-1, O/F 2.36, 97 bar, ε 16, α 15°) sea-level Isp in [280, 310].
- [ ] Implement, test, commit.

### Task 6: Engine model (text → solution) and sweeps

**Files:** `src/features/engine/text.ts` (fields, defaults, `solveEngineText`), `sweeps.ts` (O/F, altitude, ε sweeps, peak O/F, comparison), tests.

- [ ] Tests: defaults solve; each invalid field returns its own field with a message; throttle applied to pc before lookup; Tc override and custom; exit-area mode; altitude vs pressure ambient; peak O/F lies in range and beats neighbours; comparison returns all 6 propellants.
- [ ] Implement, test, commit.

### Task 7: URL hook, tab, inputs and readout

**Files:** `useEngine.ts`, `EngineCalculator.tsx`, `inputs/*`, `views/EngineReadout.tsx`; modify `useCalculatorTab.ts`, `App.tsx` (lazy).

- [ ] Tests (RTL): tab renders with defaults; typing an invalid pc shows the message under pc and dims results; unchoked notice replaces results; URL round-trip; Tc override label "manual: decoupled from chemistry".
- [ ] Implement, test, commit.

### Task 8: Nozzle section and pressure profile

**Files:** `views/nozzleGeometry.ts` (pure, tested), `views/NozzleSection.tsx`, `views/PressureProfile.tsx`.

- [ ] Tests: geometry contour radii at throat and exit; drag maps to ε clamp; profile crossing location; shock marker.
- [ ] Implement, test, commit.

### Task 9: Plume schematic

**Files:** `views/PlumeSchematic.tsx` (+ pure shape helper with tests per regime).

### Task 10: Sweep charts and comparison

**Files:** `views/OfSweep.tsx`, `views/AltitudeSweep.tsx`, `views/EpsSweep.tsx`, `views/PropellantCompare.tsx`.

### Task 11: verify:ui, NOTES, review, PR

- [ ] Extend `scripts/verify-ui.ts`: Engine tab at 1280/375 light/dark; lip drag and keys; unchoked at pc 1.2 bar sea level; shock in nozzle; altitude switch.
- [ ] lint, typecheck, npm test, verify:ui; code-review; NOTES.md (incl. future work: vehicle masses for burn time and Δv); PR into main.
