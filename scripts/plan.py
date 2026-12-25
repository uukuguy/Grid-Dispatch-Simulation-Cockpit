"""Transparent one-period LP reference. Reads only the isolated lab model, never sends an order."""

import os
import json
import subprocess
from pathlib import Path
import logging

root = Path(__file__).resolve().parents[1]
os.environ.setdefault("MPLCONFIGDIR", str(root / "var/matplotlib"))
os.environ.setdefault("XDG_CACHE_HOME", str(root / "var/cache"))
import pypsa
import highspy

logging.basicConfig(level=logging.WARNING)
for name in ["pypsa", "linopy"]:
    logging.getLogger(name).setLevel(logging.WARNING)


def run(script, *args, input=None):
    raw = subprocess.check_output(
        [root / "node_modules/.bin/tsx", "scripts/" + script + ".ts", *args], cwd=root, input=input
    )
    return json.loads(raw)


case = run("reference", "lab")
grid = case["model"]
snapshot = case["cases"][0]["s"]
n = pypsa.Network()
n.add("Carrier", "AC")


# The two sections are shorted. Transformers are referred to the 220 kV base in the LP.
def bus(key):
    return "B4" if key == "B5" else key


for b in grid["buses"]:
    if b["id"] != "B5":
        n.add("Bus", b["id"], v_nom=220)
    n.add("Load", "load-" + b["id"], bus=bus(b["id"]), p_set=b["demand"])
for e in case["edges"]:
    if e["id"] in ("L24", "L58", "C45"):
        continue
    n.add(
        "Line",
        e["id"],
        bus0=bus(e["from"]),
        bus1=bus(e["to"]),
        r=e["r"] * 220**2 / grid["baseMva"],
        x=e["x"] * 220**2 / grid["baseMva"],
        s_nom=e["rate"],
        s_max_pu=0.95,
    )
# Costs are synthetic relative weights. Ramp budget is from the first instant after the trip.
cost = {"G1": 80, "G2": 320, "G3": 20}
for u in grid["generators"]:
    key = u["id"]
    initial = snapshot["units"][key]["p"]
    delta = u["ramp"] * (30 - u["delay"])
    n.add(
        "Generator",
        key,
        bus=bus(u["bus"]),
        marginal_cost=cost[key],
        p_nom=u["max"],
        p_min_pu=max(initial - delta, u["min"]) / u["max"],
        p_max_pu=min(initial + delta, u["max"]) / u["max"],
    )
n.add("Generator", "exchange", bus="B9", p_nom=grid["boundary"]["max"], marginal_cost=550)
status, condition = n.optimize(
    include_objective_constant=False,
    solver_name="highs",
    solver_options={"threads": 1, "output_flag": False},
    log_to_console=False,
)
if status != "ok" or condition != "optimal":
    raise RuntimeError((status, condition))
plan = n.generators_t.p.iloc[0].to_dict()
checked = run("verify_plan", input=json.dumps(plan).encode())
assert abs(checked["after"]["balance"]) < 1e-4 and checked["after"]["peak"] < checked["before"]["peak"]
print(
    json.dumps(
        {
            "pypsa": pypsa.__version__,
            "highs": highspy.Highs().version(),
            "status": condition,
            "mw": plan,
            "AC": checked,
        },
        ensure_ascii=False,
        indent=2,
    )
)
