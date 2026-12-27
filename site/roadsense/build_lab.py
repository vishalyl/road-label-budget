"""Writes lab_data.js from roadsense/results/*.json. Run: python site/roadsense/build_lab.py

The third exhibit also needs the 200 half splits behind prevalence.json, one by one. They are not in results/, so this script
repeats prevalence.split_test on the saved detector output, with its seed, and stops unless every saved average comes back.
Without that output (it is not in the repository) the split counts already in lab_data.js are kept; test_lab.py checks them against results/."""
import json
import math
import sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
PROJECT = HERE.parents[1] / "roadsense"
OUT = HERE / "lab_data.js"
RATIOS = (2, 10, 50)
SHARES = [i / 100 for i in range(5, 96)]
SELF_TRAINED = "D_selftrain"


def load(name: str):
    return json.loads((PROJECT / "results" / f"{name}.json").read_text("utf-8"))


def tidy(x, digits=6):
    if isinstance(x, float):
        return float(f"{x:.{digits}g}")
    if isinstance(x, dict):
        return {k: tidy(v, digits) for k, v in x.items()}
    return [tidy(v, digits) for v in x] if isinstance(x, list) else x


def knobs() -> dict:
    """Every run that exists, on two axes. Nothing is made up for the pairs of values that were never run."""
    curve = load("curve")
    runs = [{"run": c["run"], "labels": c["labels"], "steps": c["steps"] if c["labels"] else 0, "score": c["map50_3"],
             **({"own_guesses": True} if c["run"] == SELF_TRAINED else {})} for c in curve["configs"]]
    runs.sort(key=lambda r: (r["labels"], r["steps"]))  # stable: seeds stay in order
    local = [r for r in runs if r["labels"]]
    x, y = ([math.log(r[k]) for r in local] for k in ("labels", "steps"))
    return {"runs": runs, "abroad_steps": next(c["steps"] for c in curve["configs"] if not c["labels"]),
            "together": float(np.corrcoef(x, y)[0, 1]),
            "pairs": [{k: p[k] for k in ("a", "b", "delta", "ci_images", "ci_total")} for p in curve["confound"]]}


def bench() -> dict:
    """The 5,100-label detector: counts per 1,000 photos at each saved threshold (the last column flags nothing)."""
    decision = load("decision")
    part, at = decision["scopes"]["all"], decision["labels"].index(5100)
    aims = {}
    for q in RATIOS:  # the pick depends on the error costs only, not on photos or the price of a label
        picks = {(r["threshold"], *r["threshold_range"]) for r in decision["table"] if r["ratio"] == q and r["labels"] == 5100}
        (pick,) = picks
        aims[str(q)] = {"threshold": pick[0], "range": list(pick[1:])}
    return {"labels": 5100, "thresholds": decision["thresholds"], "marked": part["boxes"], "missed": part["point_missed"][at],
            "alarms": part["point_false_alarms"][at], "aims": aims, "photos": load("costs")["photos"]}


def splits() -> list[dict] | None:
    """Per detector: the calibration half of each of the 200 splits as four counts, and the average 95% range at every share."""
    sys.path.insert(0, str(PROJECT / "src"))
    try:
        from rslabels import data as d
        from rslabels import metrics as m
        from rslabels import prevalence as p
        ids, groups = d.test_ids(), d.test_groups()
        tables = {n: p.cells(*p.statuses(run, ids), groups) for n, run in p.SHOWN.items()}
    except (FileNotFoundError, ImportError):
        return None
    saved, out = load("prevalence")["halves"], []
    for labels, table in tables.items():
        rng, n, cal_counts, ends = np.random.default_rng(5), len(table), [], []
        for _ in range(p.HALVES):
            order = rng.permutation(n)
            cal, test = table[order[: n // 2]], table[order[n // 2:]]
            s, sp, _ = p.rates(p.draw(cal, rng))
            again = p.draw(test, rng)
            p.draw(cal, rng)  # split_test draws once more here; keeps the random stream in step
            cal_counts.append(cal.sum(0).astype(int).tolist())
            ends.append([m.interval(p.rogan_gladen(p.shifted_raw(again, q)[0], s, sp)) for q in (None, *SHARES)])
        e, c = np.array(ends), np.array(cal_counts)
        for row in (r for r in saved if r["labels"] == labels):
            at = 0 if row["target"] is None else 1 + SHARES.index(row["target"])
            if abs((e[:, at, 1] - e[:, at, 0]).mean() - row["width"]) > 1e-9:
                raise SystemExit(f"split test does not match results: {labels}, {row['target']}")
        mean = np.round(e.mean(0), 4)
        out.append({"labels": labels, "all": table.sum(0).astype(int).tolist(), "cal": c.T.tolist(),
                    "own": mean[0].tolist(), "low": mean[1:, 0].tolist(), "high": mean[1:, 1].tolist()})
    return out


def share(detectors: list[dict]) -> dict:
    saved = load("prevalence")
    keep = ("labels", "target", "true", "raw", "corrected", "error_raw", "error_corrected", "width")
    return {"threshold": saved["threshold"], "shares": SHARES, "detectors": detectors,
            "saved": [{k: r[k] for k in keep} for r in saved["halves"]],
            "abroad": {k: saved["abroad"][k] for k in ("photos", "sensitivity", "specificity", "india_corrected", "india_corrected_ci", "india_human")}}


def existing() -> dict:
    return json.loads(OUT.read_text("utf-8").removeprefix("window.LAB_DATA = ").rstrip(";\n"))


def render(detectors: list[dict] | None = None) -> str:
    detectors = detectors or existing()["share"]["detectors"]
    data = {"knobs": tidy(knobs()), "bench": tidy(bench(), 9), "share": {**tidy(share([])), "detectors": detectors}}
    return "window.LAB_DATA = " + json.dumps(data, separators=(",", ":")) + ";\n"


if __name__ == "__main__":
    OUT.write_text(render(splits()), "utf-8", newline="\n")
    print(OUT.stat().st_size, "bytes")
