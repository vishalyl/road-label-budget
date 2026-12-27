"""Writes data.js from roadsense/results/*.json. Run: python site/roadsense/build_data.py"""
import base64
import json
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
PROJECT = HERE.parents[1] / "roadsense"
NAMES = {"D00": "Crack along road", "D20": "Alligator cracking", "D40": "Pothole"}


def load(name: str):
    return json.loads((PROJECT / "results" / f"{name}.json").read_text("utf-8"))


def shrink(texts: list[str], shape: list[int], falling: bool) -> str:
    """Same whole numbers, smaller: steps along the thresholds in groups of 3 bits plus a "more follows" bit. Nothing is lost.
    Misses only rise with the threshold and false alarms only fall, so those are stored from the last threshold back."""
    x = np.frombuffer(b"".join(map(base64.b64decode, texts)), "<u2").astype(int).reshape(-1, shape[-1])
    steps = np.diff(x[:, ::-1] if falling else x, axis=1, prepend=0).ravel()
    if steps.min() < 0:
        raise ValueError("counts are not in order along the thresholds")
    out = []
    for v in steps.tolist():
        while v > 7:
            out.append(v & 7 | 8)
            v >>= 3
        out.append(v)
    out += [0] * (len(out) % 2)
    return base64.b64encode(bytes(a << 4 | b for a, b in zip(out[::2], out[1::2], strict=True))).decode()


def tidy(x):
    """Six significant digits are plenty for a page."""
    if isinstance(x, float):
        return float(f"{x:.6g}")
    if isinstance(x, dict):
        return {k: tidy(v) for k, v in x.items()}
    return [tidy(v) for v in x] if isinstance(x, list) else x


def story(decision: dict) -> dict:
    """Example prices, all three damage types: 200 labels trained longer (the control run) against 5,100 labels."""
    out, part, d = {}, decision["scopes"]["all"], decision["default"]
    for name, photos in (("small", 1_000), ("medium", 10_000)):
        row = next(r for r in decision["table"] if (r["price"], r["photos"], r["ratio"]) == (d["price"], photos, d["miss"]))
        out[name] = {"price": row["price"], "ratio": row["ratio"], "photos": photos,
                     "longer_win": row["with_control"]["wins"][-1], "clear": row["with_control"]["clear"]}
    gap = next(c for c in decision["contrasts"] if (c["photos"], c["a"], c["b"]) == (10_000, "5100", "D0"))
    cost = d["miss"] * np.array(part["point_missed"][-1]) + d["alarm"] * np.array(part["point_false_alarms"][-1])
    out["medium"] |= {"gain": gap["saving"], "gain_ci": gap["ci"],
                      "missed_share": part["point_missed"][-1][int(cost.argmin())] / part["boxes"]}
    return out


def shares(prevalence: dict) -> dict:
    """The 5,100-label model at four true shares of damaged photos, and the check made on foreign photos."""
    keep = ("true", "raw", "corrected", "error_raw", "error_corrected", "width")
    rows = [r for r in prevalence["halves"] if r["labels"] == 5100]
    return {"rows": [{k: r[k] for k in keep} for r in rows],
            "own": {k: next(r for r in rows if r["target"] is None)[k] for k in keep},
            "abroad": {k: prevalence["abroad"][k] for k in ("india_corrected", "india_corrected_ci", "india_human")}}


def road(decision: dict, curve: dict, quality: dict, gate: dict) -> dict:
    """For the drawings: marked damage by type in the test photos, and the three single runs of the equal-training check."""
    marked = {x["code"]: x["boxes"] for x in quality["class_balance"] if x["split"] == "test"}
    score, check = {r["run"]: r["map50_3"] for r in gate["runs"]}, curve["confound"]
    steps, control = {c["run"]: c["steps"] for c in curve["configs"]}, decision["control"]["run"]
    return {"marked": {"pothole": marked["D40"], "along": marked["D00"], "alligator": marked["D20"]},
            "control_steps": steps[control], "far_steps": max(c["steps"] for c in curve["configs"] if c["labels"] == 5100),
            "race": {"start": score[check[0]["a"]], "start_steps": steps[check[0]["a"]],
                     "training": score[check[1]["a"]], "labels": score[check[1]["b"]]}}


def build() -> dict:
    decision, curve, classes, quality, gate = map(load, ("decision", "curve", "classes", "quality", "gate"))
    steps = {c["labels"]: c["steps"] for c in curve["configs"] if c["run"] not in ("D0_selftrain_ctl", "D_selftrain")}
    extra = decision["control"]
    model = {k: decision[k] for k in ("thresholds", "ratios", "default")}
    model |= {"labels": decision["labels"] + [extra["labels"]], "runs": decision["runs"] + [extra["runs"]],
              "longer": [False] * len(decision["labels"]) + [True],
              "shape": [decision["shape"][0] + 1, *decision["shape"][1:]],
              "seed_z": [[*row, z] for row, z in zip(decision["seed_z"], extra["seed_z"], strict=True)], "scopes": {}}
    for name, s in decision["scopes"].items():
        c = s["control"]
        model["scopes"][name] = {"seed_sd": s["seed_sd"], "boxes": s["boxes"],
                                 **{k: s[k] + [c[k]] for k in ("point_missed", "point_false_alarms")},
                                 **{k: shrink([s[k], c[k]], decision["shape"], k == "false_alarms") for k in ("missed", "false_alarms")}}
    levels = [{**{k: x[k] for k in ("labels", "mean", "ci_total")}, "runs": len(x["seeds"]),
               "steps": 0 if x["labels"] == 0 else steps[x["labels"]]} for x in curve["levels"]]
    return tidy({
        "model": model, "story": story(decision), "levels": levels,
        "confound": [{k: x[k] for k in ("name", "delta", "ci_total", "ci_images")} for x in curve["confound"]],
        "classes": [{"name": NAMES[x["code"]], **{k: x[k] for k in ("delta", "ci_total", "p_holm")}}
                    for x in classes["primary"]],
        "road": road(decision, curve, quality, gate),
        "leak": quality["random_split_leakage"][0],
        "consistency": quality["label_consistency"],
        "gate": {k: gate[k] for k in ("test_images", "test_groups", "resamples")} | {"runs": len(gate["runs"])},
        "share": shares(load("prevalence")),
        "sql": (PROJECT / "sql" / "random_split_leakage.sql").read_text("utf-8").strip(),
    })


def render() -> str:
    return "window.DATA = " + json.dumps(build(), separators=(",", ":"), ensure_ascii=False) + ";\n"


if __name__ == "__main__":
    (HERE / "data.js").write_text(render(), "utf-8", newline="\n")
    print((HERE / "data.js").stat().st_size, "bytes")
