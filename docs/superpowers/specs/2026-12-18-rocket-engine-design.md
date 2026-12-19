# Rocket engine performance tab: design

Status: approved by the user on 2026-12-18 (proposal in conversation; grid, γ approach and
propellant definitions approved). Phase 2 of the project.

## Intent

A fifth tab, "Engine", that predicts ideal rocket-engine performance from propellant
chemistry and nozzle geometry. It's for learning and quick design trades: change O/F,
pc, ε or altitude and watch the nozzle flow, plume regime, thrust and Isp respond. It
reuses the Phase 1 isentropic and normal-shock relations.

**Non-goals:** real-gas nozzle flow (later, see NOTES "real-gas modules"), boundary-layer,
two-phase or kinetic losses, nozzle contour design (bell nozzles), vehicle Δv (future
work).

**Anti-goals:** extrapolating chemistry outside the CEA grid; showing results for an
unchoked nozzle; presenting schematic drawings (plume) as computed fields.

## Data

`scripts/cea_engine_grid.py` (NASA CEA Python package `cea`, v3.3.4) writes
`src/features/engine/data/cea-propellants.json` (67 KB, 25 KB gzipped):

- pc: 1, 1.5, 2.5, 4, 6, 10, 15, 25, 40, 60, 100, 150, 250, 400 bar.
- O/F, 21 points: LOX/LH2 3–8, LOX/RP-1 1.5–3.5, LOX/CH4 2–4.5, N2O4/MMH 1–3, N2O/HTPB 3–10.
  APCP solid (68 % AP, 18 % Al, 14 % HTPB) has one row and no O/F.
- Per point: `tc`, `mw` (CEA M = 1/n), `gammaFrozen`, `gammaEq` (γs at the chamber),
  `ispVacFrozen`, `ispVacEq` (CEA vacuum Isp at `epsRef` = 40). Tables are `[ofIndex][pcIndex]`.
- Per propellant: `ofStoich`, `rhoOx`, `rhoFuel`, `rhoBulk[ofIndex]` (g/cm³).
- HTPB is a custom reactant C7.075H10.65O0.223N0.063, ΔHf −58 kJ/mol; liquid N2O is custom
  with ΔHf 75.3 kJ/mol (gas 82.05 minus ≈6.7 kJ/mol vaporization near 298 K).
- APCP: CEA can't run frozen expansion (liquid Al₂O₃ leaves its range), so its
  `ispVacFrozen` is null; its frozen γ is the chamber value.
- `src/features/engine/__tests__/fixtures/cea-midpoints.json`: 55 held-out CEA points
  halfway between grid points, for tests only.

Interpolation is bilinear in (O/F, ln pc); outside the grid it's an inline error naming
the input and its range. Frozen mode uses `gammaFrozen`, equilibrium mode `gammaEq`; both
use the chamber `tc` and `mw`. Probe: frozen ideal Isp is +0.6…+1.6 % of CEA frozen;
equilibrium −0.4…+2.3 % of CEA equilibrium. Frozen is the default.

## Physics (`src/physics/`, pure, test-first, 100 % coverage)

- `atmosphere.ts`: 1976 US Standard Atmosphere, geometric altitude 0–86 km → p, T, ρ.
- `interpolate.ts`: `locate` on a sorted axis (Result, named range error) and bilinear
  interpolation on a table; a one-point axis is constant.
- `nozzle.ts` (ideal quasi-1D, calorically perfect gas):
  - c* = √(R Tc/γ) / (2/(γ+1))^((γ+1)/(2(γ−1))). Combustion efficiency η scales c*;
    it's applied as an effective Tc = η²·Tc, so ṁ, ve and Te stay consistent and CF is
    unchanged.
  - ṁ = pc·At/c*. Exit Mach from ε (supersonic branch), pe, Te, ve.
  - Choking: with pa/pc above p/p0 at the subsonic Mach for ε, the throat is not choked →
    outcome `unchoked` (a valid result, like detachment), with the limiting pa.
  - Regimes: `underexpanded` (pe > 1.03 pa, always in vacuum), `ideal` (|pe − pa| ≤ 0.03 pa),
    `overexpanded`, `shockInNozzle` (pa above the exit pressure behind a normal shock at the
    exit). Separation is flagged (approximate, Summerfield) when pe < 0.4 pa and no shock
    is inside the nozzle.
  - Internal normal shock, closed form: (pe/pc)·ε = (pe/p02)·(Ae/A2*) gives the subsonic
    exit Mach; then p02/p01, M1 from `m1FromP02P01`, shock area ratio from `areaRatio(M1)`.
  - CF = λ·ṁ·ve/(pc·At) + (pe − pa)/pc·ε, λ = (1 + cos α)/2. F = CF·pc·At. Isp = F/(ṁ g0).
  - Optimum ε for pa: `areaRatio(machFromPP0(pa/pc))`; unbounded in vacuum.
  - Flow along the nozzle at a given A/A* and side (converging, diverging; with the
    shock if any).

## Feature (`src/features/engine/`)

Inputs (all validated inline, all in the URL under `en.*`): propellant (5 + APCP +
Custom), O/F slider with stoichiometric and peak-Isp marks, pc (bar), throttle (% of pc;
chemistry evaluated at the throttled pc), ε or exit area (cm²), throat area (cm²), nozzle
half-angle, c* efficiency (%), frozen/equilibrium, optional Tc override ("manual:
decoupled from chemistry"), Custom Tc/γ/MW/density, ambient as altitude (km, 0–86) or
pressure (kPa).

Outputs: c*, ṁ, ṁ_ox and ṁ_fuel (total only for the solid), Me, pe, Te, ve, CF, F,
Isp (current, sea level, vacuum), density Isp, optimum ε, regime and separation flag, the
properties used, CEA vacuum Isp at ε = 40 beside the app's at ε = 40. A note says
ideal-nozzle results run a few percent above real engines.

Visuals: nozzle section shaded by M, p/pc or T/Tc with a draggable exit lip (keys too);
plume schematic per regime (labelled schematic); p/pc along the nozzle with the ambient
line, crossing and shock; sweeps (Isp and Tc vs O/F as stacked panels; thrust and Isp vs
altitude as stacked panels, optimum altitude marked; Isp vs ε at the current altitude);
propellant comparison at each propellant's peak-Isp O/F for the current pc and ε (Isp
and density Isp side by side); readout panel in the existing style.

Peak-Isp O/F: the app's own model, maximizing Isp at the current pc, ε and ambient over
the grid's O/F range.

## Tests

Textbook c* and CF; limits (ε = 1, vacuum, pe = pa optimum, λ = 1 at α = 0); choking
(unchoked at low pc at sea level, choked in vacuum); internal shock vs an independent
bisection on shock position; grid reproduced exactly, midpoints within 1 %; app frozen
Isp within 3 % of CEA frozen across the grid; RS-25-like vacuum Isp in the 450s (frozen);
Merlin-like sea-level Isp 280–310 s; verify:ui at 1280 and 375 px.

## Calls made by Claude (open to change)

- Bilinear interpolation; held-out midpoints for accuracy testing.
- η applied as effective Tc = η²·Tc.
- "Ideal" regime band ±3 % of pa.
- Ranges: pc (0, 1000] bar (grid 1–400 for real propellants), throttle (0, 120] %,
  ε [1, 1000], At (0, 1e5] cm², α [0, 45]°, η [50, 100] %, Tc override 300–6000 K,
  custom γ (1, 2], MW (1, 200], altitude [0, 86] km, pa [0, 200] kPa.
- The nozzle drawing is a conical nozzle; at small α its length is clamped and marked
  "length not to scale".
- The Engine tab is lazy-loaded with its data.
- Defaults: LOX/RP-1, O/F 2.3, pc 100 bar, throttle 100 %, ε 16, At 400 cm², α 15°,
  η 100 %, frozen, sea level (opens over-expanded slightly, close to a Merlin-like engine).
