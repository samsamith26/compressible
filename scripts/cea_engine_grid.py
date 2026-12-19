"""
Propellant property grid for the Engine tab, from NASA CEA (pip install cea).

For each propellant, sweeps O/F (none for the solid) and chamber pressure and records
chamber temperature Tc, molecular weight M (1/n: mixture mass per mole of gas, the value
the perfect-gas relations need when condensed species are present), the frozen and
equilibrium isentropic exponents at the chamber, and CEA's own vacuum Isp for frozen
(n_frz = 1, frozen at the chamber) and equilibrium expansion at EPS_REF.

Writes:
  src/features/engine/data/cea-propellants.json      grid the app interpolates
  src/features/engine/__tests__/fixtures/cea-midpoints.json
      CEA values halfway between grid points, used only to test interpolation

Usage: python scripts/cea_engine_grid.py
"""

import json
import math
import os

import numpy as np
import cea

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GRID_OUT = os.path.join(ROOT, "src", "features", "engine", "data", "cea-propellants.json")
MID_OUT = os.path.join(ROOT, "src", "features", "engine", "__tests__", "fixtures", "cea-midpoints.json")

G0 = 9.80665
EPS_REF = 40.0
PC_BAR = [1, 1.5, 2.5, 4, 6, 10, 15, 25, 40, 60, 100, 150, 250, 400]
OF_POINTS = 21
# Liquids run past stoichiometric into the oxidizer-rich side, to at least this multiple of CEA's
# stoichiometric O/F, in whole steps of the base range's spacing (so every base node stays a node).
# A hybrid is extended only if its base range stops short of stoichiometric.
OX_RICH = 1.3

# Reactants CEA's thermo library lacks.
# HTPB (R45M-type repeat unit), MW ≈ 100.2, ΔHf ≈ −58 kJ/mol.
HTPB = cea.Reactant(
    "HTPB",
    formula={"C": 7.075, "H": 10.65, "O": 0.223, "N": 0.063},
    molecular_weight=100.17,
    enthalpy=-58.0,
    enthalpy_units="kJ/mol",
    temperature=298.15,
)
# Saturated liquid N2O at 298 K: gas ΔHf 82.05 kJ/mol (NIST-JANAF) minus an approximate
# vaporization enthalpy of 6.7 kJ/mol near 298 K. Approximate; the gas value alone would
# raise Tc by only a few tens of kelvin.
N2O_L = cea.Reactant(
    "N2O(L)",
    formula={"N": 2.0, "O": 1.0},
    molecular_weight=44.013,
    enthalpy=75.3,
    enthalpy_units="kJ/mol",
    temperature=298.15,
)

# Densities in g/cm³ (bulk liquid at the stated temperature, or solid).
PROPELLANTS = [
    dict(id="lox-lh2", name="LOX/LH2", fuel=("H2(L)", 20.27, 0.07085), ox=("O2(L)", 90.17, 1.141), of=(3.0, 8.0)),
    dict(id="lox-rp1", name="LOX/RP-1", fuel=("RP-1", 298.15, 0.81), ox=("O2(L)", 90.17, 1.141), of=(1.5, 3.5)),
    dict(id="lox-ch4", name="LOX/CH4", fuel=("CH4(L)", 111.64, 0.4226), ox=("O2(L)", 90.17, 1.141), of=(2.0, 4.5)),
    dict(id="n2o4-mmh", name="N2O4/MMH", fuel=("CH6N2(L)", 298.15, 0.875), ox=("N2O4(L)", 298.15, 1.443), of=(1.0, 3.0)),
    dict(id="n2o-htpb", name="N2O/HTPB", fuel=(HTPB, 298.15, 0.93), ox=(N2O_L, 298.15, 0.78), of=(3.0, 10.0), hybrid=True),
]
# APCP: 68 % ammonium perchlorate, 18 % aluminum, 14 % HTPB by mass.
APCP = dict(
    id="apcp",
    name="APCP (AP/Al/HTPB)",
    parts=[("NH4CLO4(I)", 298.15, 1.95, 68.0), ("AL(cr)", 298.15, 2.70, 18.0), (HTPB, 298.15, 0.93, 14.0)],
)


def label(sp):
    return sp if isinstance(sp, str) else sp.name


class Engine:
    """One CEA rocket problem for a fixed reactant list."""

    def __init__(self, species, temps):
        self.reac = cea.Mixture(list(species))
        self.prod = cea.Mixture(list(species), products_from_reactants=True)
        self.solver = cea.RocketSolver(self.prod, reactants=self.reac)
        self.sol = cea.RocketSolution(self.solver)
        self.temps = np.array(temps, dtype=float)

    def point(self, weights, pc, frozen_may_stop=False):
        hc = self.reac.calc_property(cea.ENTHALPY, weights, self.temps) / cea.R
        out = {}
        for mode, kw in (("eq", {}), ("fr", {"n_frz": 1})):
            self.solver.solve(self.sol, weights, float(pc), supar=[EPS_REF], iac=True, hc=hc, **kw)
            s = self.sol
            stopped = not s.converged
            if stopped and not (mode == "fr" and frozen_may_stop):
                raise RuntimeError(f"CEA did not converge at pc={pc} ({mode})")
            # With condensed Al2O3, CEA stops frozen expansion once the liquid oxide cools
            # out of its tabulated range. The chamber state is still valid, so its frozen
            # gamma is kept and CEA's frozen Isp is recorded as unavailable (null).
            isp = None if stopped else s.Isp_vacuum[-1] / G0
            out[mode] = dict(tc=s.T[0], mw=s.M[0], gamma=s.gamma_s[0], isp=isp)
        return dict(
            tc=out["eq"]["tc"],
            mw=out["eq"]["mw"],
            gammaFrozen=out["fr"]["gamma"],
            gammaEq=out["eq"]["gamma"],
            ispVacFrozen=out["fr"]["isp"],
            ispVacEq=out["eq"]["isp"],
        )


ROUND = dict(tc=1, mw=4, gammaFrozen=5, gammaEq=5, ispVacFrozen=1, ispVacEq=1)
FIELDS = list(ROUND)


def rounded(field, x):
    return None if x is None else round(float(x), ROUND[field])


def bipropellant(p):
    (fuel, t_f, rho_f), (ox, t_o, rho_o) = p["fuel"], p["ox"]
    eng = Engine([fuel, ox], [t_f, t_o])
    fuel_w, ox_w = np.array([1.0, 0.0]), np.array([0.0, 1.0])
    stoich = eng.reac.chem_eq_ratio_to_of_ratio(ox_w, fuel_w, 1.0)
    lo, hi = p["of"]
    step = (hi - lo) / (OF_POINTS - 1)
    steps = OF_POINTS - 1
    if not p.get("hybrid") or hi <= stoich:
        steps = max(steps, math.ceil(round((OX_RICH * stoich - lo) / step, 9)))
    ofs = [round(lo + step * i, 6) for i in range(steps + 1)]
    grid = {f: [] for f in FIELDS}
    for of in ofs:
        w = eng.reac.of_ratio_to_weights(ox_w, fuel_w, of)
        row = [eng.point(w, pc) for pc in PC_BAR]
        for f in FIELDS:
            grid[f].append([rounded(f, r[f]) for r in row])
    bulk = [round((1 + of) / (of / rho_o + 1 / rho_f), 4) for of in ofs]
    entry = dict(
        id=p["id"],
        name=p["name"],
        kind="hybrid" if p.get("hybrid") else "liquid",
        oxidizer=label(ox),
        fuel=label(fuel),
        of=ofs,
        ofStoich=round(stoich, 4),
        rhoOx=rho_o,
        rhoFuel=rho_f,
        rhoBulk=bulk,
        **grid,
    )
    return entry, eng, (ox_w, fuel_w)


def solid(p):
    names = [s for s, _, _, _ in p["parts"]]
    eng = Engine(names, [t for _, t, _, _ in p["parts"]])
    w = np.array([m for _, _, _, m in p["parts"]]) / 100.0
    row = [eng.point(w, pc, frozen_may_stop=True) for pc in PC_BAR]
    rho = 1.0 / sum(m / 100.0 / r for _, _, r, m in p["parts"])
    grid = {f: [[rounded(f, r[f]) for r in row]] for f in FIELDS}
    entry = dict(
        id=p["id"],
        name=p["name"],
        kind="solid",
        composition={label(s): m for s, _, _, m in p["parts"]},
        of=None,
        ofStoich=None,
        rhoBulk=[round(rho, 4)],
        **grid,
    )
    return entry, eng, w


def main():
    entries, mids = [], []
    for p in PROPELLANTS:
        entry, eng, (ox_w, fuel_w) = bipropellant(p)
        entries.append(entry)
        ofs = entry["of"]
        # Ten held-out points per propellant, each halfway in O/F and in log pc.
        for k in range(10):
            i = (2 * k + 1) % (len(ofs) - 1)
            j = (3 * k + 1) % (len(PC_BAR) - 1)
            of = 0.5 * (ofs[i] + ofs[i + 1])
            pc = math.sqrt(PC_BAR[j] * PC_BAR[j + 1])
            r = eng.point(eng.reac.of_ratio_to_weights(ox_w, fuel_w, of), pc)
            mids.append(dict(id=p["id"], of=of, pc=pc, **{f: float(r[f]) for f in FIELDS}))
        print(f"{p['name']}: done, stoich O/F {entry['ofStoich']}")
    entry, eng, w = solid(APCP)
    entries.append(entry)
    for j in range(0, len(PC_BAR) - 1, 3):
        pc = math.sqrt(PC_BAR[j] * PC_BAR[j + 1])
        r = eng.point(w, pc, frozen_may_stop=True)
        mids.append(dict(id=APCP["id"], of=None, pc=pc, **{f: rounded(f, r[f]) if r[f] is None else float(r[f]) for f in FIELDS}))
    print(f"{APCP['name']}: done")

    grid = dict(
        source=f"NASA CEA {cea.lib_version()}, scripts/cea_engine_grid.py",
        epsRef=EPS_REF,
        pc=PC_BAR,
        units=dict(pc="bar", tc="K", mw="kg/kmol", isp="s", rho="g/cm^3"),
        propellants=entries,
    )
    os.makedirs(os.path.dirname(GRID_OUT), exist_ok=True)
    os.makedirs(os.path.dirname(MID_OUT), exist_ok=True)
    with open(GRID_OUT, "w", newline="\n") as f:
        json.dump(grid, f, separators=(",", ":"))
        f.write("\n")
    with open(MID_OUT, "w", newline="\n") as f:
        json.dump(dict(epsRef=EPS_REF, points=mids), f, indent=1)
        f.write("\n")
    print(f"wrote {GRID_OUT} ({os.path.getsize(GRID_OUT)} bytes)")
    print(f"wrote {MID_OUT} ({os.path.getsize(MID_OUT)} bytes)")


if __name__ == "__main__":
    main()
