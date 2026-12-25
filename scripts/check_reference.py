"""Build the same network independently in pandapower, including physical bus-line switches."""

import argparse
import json
import math
import subprocess
from pathlib import Path

import numpy as np
import pandapower as pp

root = Path(__file__).resolve().parents[1]


def compare(grid):
    validated = []
    source = subprocess.check_output(
        [root / "node_modules/.bin/tsx", "scripts/reference.ts", grid], cwd=root
    )
    case = json.loads(source)
    model = case["model"]
    base = model["baseMva"]
    net = pp.create_empty_network(sn_mva=base, f_hz=50)
    buses = case["buses"]
    kv = [b["kv"] for b in buses]
    ids = {b["id"]: i for i, b in enumerate(buses)}
    pp.create_buses(net, len(buses), kv)
    slack = model["boundary"]
    pp.create_ext_grid(net, ids[slack["bus"]], vm_pu=slack["vm"])
    mw = np.array([b["demand"] for b in buses])
    pp.create_loads(
        net, list(range(len(buses))), mw, mw * np.array([b.get("qRatio", 0.245) for b in buses])
    )
    for g in model["generators"]:
        pp.create_gen(net, ids[g["bus"]], 0, vm_pu=g["vm"], min_q_mvar=g["qmin"], max_q_mvar=g["qmax"])
    for link in model["dc"]:
        pp.create_load(net, ids[link["from"]], link["target"])
        pp.create_sgen(net, ids[link["to"]], link["target"] * (1 - link["loss"]))
    edges = case["edges"]
    lines = [i for i, e in enumerate(edges) if e["kind"] == "line"]
    trafos = [i for i, e in enumerate(edges) if e["kind"] == "transformer"]
    line = [edges[i] for i in lines]
    trafo = [edges[i] for i in trafos]
    zb = np.array([kv[e["a"]] ** 2 / base for e in line])
    pp.create_lines_from_parameters(
        net,
        [e["a"] for e in line],
        [e["b"] for e in line],
        length_km=1,
        r_ohm_per_km=zb * [e["r"] for e in line],
        x_ohm_per_km=zb * [e["x"] for e in line],
        c_nf_per_km=np.array([e["charging"] for e in line]) / zb / (2 * math.pi * 50) * 1e9,
        max_i_ka=[e["rate"] / kv[e["a"]] / math.sqrt(3) for e in line],
    )
    if trafo:
        pp.create_transformers_from_parameters(
            net,
            [e["a"] for e in trafo],
            [e["b"] for e in trafo],
            sn_mva=[e["rate"] for e in trafo],
            vn_hv_kv=[kv[e["a"]] for e in trafo],
            vn_lv_kv=[kv[e["b"]] for e in trafo],
            vkr_percent=[e["r"] * e["rate"] / base * 100 for e in trafo],
            vk_percent=[math.hypot(e["r"], e["x"]) * e["rate"] / base * 100 for e in trafo],
            pfe_kw=0,
            i0_percent=0,
        )
    switches = []
    for end, code in [("a", ":F"), ("b", ":T")]:
        pp.create_switches(net, [e[end] for e in line], list(range(len(line))), et="l", type="CB")
        switches.extend(e["id"] + code for e in line)
    for e in edges:
        if e["kind"] == "coupler":
            pp.create_switch(net, e["a"], e["b"], "b", type="CB")
            switches.append(e["id"])
    print(f"pandapower {pp.__version__}  {grid}  {len(buses)} buses · {case['tested']} / {case['standby']}")
    for check in case["cases"]:
        state = check["s"]
        net.gen["p_mw"] = [state["units"][g["id"]]["p"] for g in model["generators"]]
        net.gen["vm_pu"] = [
            state["units"][g["id"]].get("voltageTarget", g["vm"]) for g in model["generators"]
        ]
        net.switch["closed"] = [not state["opened"].get(k, False) for k in switches]
        net.line["in_service"] = [not state["unavailable"].get(e["id"], False) for e in line]
        pp.runpp(
            net,
            numba=False,
            tolerance_mva=1e-8,
            enforce_q_lims=True,
            init="flat",
            calculate_voltage_angles=True,
        )
        assert net.converged

        def deviation(field, ref, sample=check):
            target = np.array(sample[field], dtype=float)[lines + trafos]
            valid = np.isfinite(target)
            assert valid.any() and np.isfinite(ref[valid]).all()
            return np.max(np.abs(target[valid] - ref[valid]))

        dp = deviation("p", np.r_[net.res_line.p_from_mw, net.res_trafo.p_hv_mw])
        dq = deviation("q", np.r_[net.res_line.q_from_mvar, net.res_trafo.q_hv_mvar])
        di = deviation("loading", np.r_[net.res_line.loading_percent, net.res_trafo.loading_percent])
        dv = np.max(np.abs(net.res_bus.vm_pu.to_numpy() - check["vm"]))
        dx = abs(net.res_ext_grid.p_mw.iloc[0] - check["external"])
        print(
            f"{check['name']:12} max |ΔV| {dv:.3g} pu  |ΔP| {dp:.3g} MW  |ΔQ| {dq:.3g} Mvar  |ΔI| {di:.3g} pp  |Δslack| {dx:.3g} MW"
        )
        assert dv < 1e-6 and max(dp, dq, dx) < 1e-4 and di < 1e-3

        validated.append(
            {
                "state": check["name"],
                "vm_pu": float(dv),
                "p_MW": float(dp),
                "q_Mvar": float(dq),
                "loading_pp": float(di),
                "slack_MW": float(dx),
            }
        )
    return {
        "model": grid,
        "buses": len(buses),
        "line": case["tested"],
        "transfer": case["standby"],
        "cases": validated,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("grid", nargs="?", default="lab")
    parser.add_argument("--all", action="store_true", help="Compare every model in the portfolio")
    parser.add_argument("--out", type=Path)
    args = parser.parse_args()
    models = (
        [p["id"] for p in json.loads((root / "data/portfolio.json").read_text())]
        if args.all
        else [args.grid]
    )
    results = [compare(model) for model in models]
    if args.out:
        args.out.write_text(json.dumps({"pandapower": pp.__version__, "models": results}, indent=2) + "\n")
