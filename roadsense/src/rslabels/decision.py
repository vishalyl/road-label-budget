"""Which label budget and threshold cost least, given a price per label and the cost of errors.

Money = price x labels + photos surveyed x (missed damage x its cost + false alarms x their cost).
Only the five tested budgets compete: nothing is read off between them or above 5,100. A budget here
means "that many labels and the training time that went with them".

Exploratory sixth option: the control run D0, 200 labels trained for 207 steps instead of 104. It is one run, on the
seed that did best among the three 200-label runs, so it may be flattered.
"""
import base64
from functools import lru_cache

import numpy as np

from rslabels import data as d
from rslabels.costs import cross_fit, per_group, split_weights, tables

THRESHOLDS = np.round(np.arange(0.10, 0.91, 0.04), 2)  # the last, extra column is "flag nothing"
DRAWS, SCALE = 200, 1000
RATIOS = (1, 2, 5, 10, 20, 50, 100)
SCOPES = {"all": d.MAIN, "pothole": (3,)}
DEFAULT = {"price": 0.5, "miss": 10.0, "alarm": 1.0, "photos": 10_000}


def pack(x: np.ndarray) -> str:
    whole = np.round(x)
    if whole.min() < 0 or whole.max() > 65535:
        raise ValueError("does not fit in 16 bits")
    return base64.b64encode(whole.astype("<u2").tobytes()).decode()


def unpack(text: str, shape: tuple[int, ...]) -> np.ndarray:
    return np.frombuffer(base64.b64decode(text), "<u2").reshape(shape).astype(float)


def run_tables(run: str, classes: tuple[int, ...], weights: np.ndarray, groups: np.ndarray) -> dict:
    """The same tables for one single run (the control)."""
    from rslabels.costs import THRESHOLDS as FINE
    columns = [int(np.flatnonzero(np.isclose(FINE, t))[0]) for t in THRESHOLDS] + [len(FINE)]
    photos = weights @ np.bincount(groups)
    found, false, boxes = tables(run, classes)
    miss_g, wrong_g = per_group(boxes[:, None] - found[:, columns], groups), per_group(false[:, columns], groups)
    return {"missed": pack(SCALE * (weights @ miss_g) / photos[..., None]),
            "false_alarms": pack(SCALE * (weights @ wrong_g) / photos[..., None]),
            "point_missed": np.round(SCALE * miss_g.sum(0) / len(groups), 2).tolist(),
            "point_false_alarms": np.round(SCALE * wrong_g.sum(0) / len(groups), 2).tolist()}


def scope_tables(classes: tuple[int, ...], weights: np.ndarray, groups: np.ndarray) -> dict:
    """Missed boxes and false alarms per 1,000 photos: (levels, halves, draws, thresholds + nothing)."""
    from rslabels.costs import THRESHOLDS as FINE
    columns = [int(np.flatnonzero(np.isclose(FINE, t))[0]) for t in THRESHOLDS] + [len(FINE)]
    photos = weights @ np.bincount(groups)
    missed, wrong, spread, full = [], [], {q: [] for q in RATIOS}, []
    for runs in d.CURVE.values():
        parts = []
        for run in runs:
            found, false, boxes = tables(run, classes)
            parts.append((per_group(boxes[:, None] - found[:, columns], groups), per_group(false[:, columns], groups)))
        miss_g, wrong_g = (np.mean([p[k] for p in parts], axis=0) for k in (0, 1))
        missed.append(SCALE * (weights @ miss_g) / photos[..., None])
        wrong.append(SCALE * (weights @ wrong_g) / photos[..., None])
        full.append([SCALE * miss_g.sum(0) / len(groups), SCALE * wrong_g.sum(0) / len(groups)])
        for q in RATIOS:  # best cost of each seed, per missed-damage cost of 1
            spread[q].append(np.array([(SCALE * (a + b / q).sum(0) / len(groups)).min() for a, b in parts]))
    df = sum(len(v) - 1 for v in spread[1])
    sd = [float(np.sqrt(sum(((v - v.mean()) ** 2).sum() for v in spread[q]) / df)) for q in RATIOS]
    return {"missed": pack(np.stack(missed)), "false_alarms": pack(np.stack(wrong)), "seed_sd": sd,
            "boxes": float(boxes.sum() * SCALE / len(groups)),
            "point_missed": np.round([f[0] for f in full], 2).tolist(),
            "point_false_alarms": np.round([f[1] for f in full], 2).tolist()}


@lru_cache(4)
def _draws(scope: str) -> tuple[dict, np.ndarray, np.ndarray, np.ndarray]:
    saved = d.load("decision")
    part, shape = saved["scopes"][scope], tuple(saved["shape"])
    return saved, unpack(part["missed"], shape), unpack(part["false_alarms"], shape), np.array(saved["seed_z"])


def recommend(price: float, miss: float, alarm: float, photos: float, scope: str = "all") -> dict:
    """The cheapest tested budget with its threshold, and how often each budget wins over the draws."""
    saved, missed, wrong, z = _draws(scope)
    part, labels = saved["scopes"][scope], np.array(saved["labels"])
    ratio = miss / alarm
    sd = np.interp(np.log(ratio), np.log(saved["ratios"]), part["seed_sd"])
    per_1000, picks = np.zeros((len(labels), saved["shape"][2])), []
    for i in range(len(labels)):
        paid, pick = cross_fit(missed[i] * miss + wrong[i] * alarm)
        per_1000[i] = paid / 2
        picks.append(pick)
    clean = price * labels[:, None] + photos / SCALE * per_1000
    total = clean + photos / SCALE * miss * sd * z.T
    mean, wins = clean.mean(1), np.bincount(total.argmin(0), minlength=len(labels)) / total.shape[1]
    best = int(mean.argmin())
    full = np.array(part["point_missed"][best]) * miss + np.array(part["point_false_alarms"][best]) * alarm
    names = [*saved["thresholds"], None]
    low, high = np.percentile(picks[best], [10, 90], method="nearest").astype(int)
    saving = total[0] - total
    # sixth option: D0
    ctl, extra = part["control"], saved["control"]
    shape = tuple(saved["shape"][1:])
    paid, pick6 = cross_fit(unpack(ctl["missed"], shape) * miss + unpack(ctl["false_alarms"], shape) * alarm)
    clean6 = np.vstack([clean, price * extra["labels"] + photos / SCALE * paid / 2])
    total6 = np.vstack([total, clean6[-1] + photos / SCALE * miss * sd * np.array(extra["seed_z"])])
    wins6, mean6 = np.bincount(total6.argmin(0), minlength=len(total6)) / total6.shape[1], clean6.mean(1)
    best6 = int(mean6.argmin())
    full6 = np.array(ctl["point_missed"]) * miss + np.array(ctl["point_false_alarms"]) * alarm
    low6, high6 = np.percentile(pick6, [10, 90], method="nearest").astype(int)
    # clear: the 95% interval against every other option stays above zero
    lead = np.percentile(np.delete(total6, best6, 0) - total6[best6], 2.5, axis=1)
    six = {"best": best6, "wins": wins6.tolist(), "clear": bool((lead > 0).all()), "cost": float(mean6[-1]),
           "saving": float(mean6[0] - mean6[-1]), "saving_ci": np.percentile(total6[0] - total6[-1], [2.5, 97.5]).tolist(),
           "threshold": names[int(full6.argmin())], "threshold_range": [names[low6], names[high6]],
           # how much cheaper each label budget is than D0; negative means D0 is cheaper
           "budget_minus_control": (mean6[-1] - mean6[:-1]).tolist(),
           "budget_minus_control_ci": np.percentile(total6[-1] - total6[:-1], [2.5, 97.5], axis=1).T.tolist()}
    return {"labels": int(labels[best]), "threshold": names[int(full.argmin())],
            "threshold_range": [names[low], names[high]], "wins": wins.tolist(), "cost": mean.tolist(),
            "saving": (mean[0] - mean).tolist(),
            "saving_ci": np.percentile(saving, [2.5, 97.5], axis=1).T.tolist(), "clear": bool(wins[best] >= 0.9), "with_control": six}


def contrasts() -> list[dict]:
    """Default prices: dollars by which option a is cheaper than option b, over photos and training luck."""
    out, order = [], list(d.CURVE)
    for photos in (1_000, 10_000):
        r = recommend(DEFAULT["price"], DEFAULT["miss"], DEFAULT["alarm"], photos)
        six = r["with_control"]
        for n in (200, 1000, 5100):
            i = order.index(n)
            flip = photos == 1_000  # there D0 is the one to defend
            gain, ci = six["budget_minus_control"][i], six["budget_minus_control_ci"][i]
            out.append({"photos": photos, "a": "D0" if flip else str(n), "b": str(n) if flip else "D0",
                        "saving": -gain if flip else gain, "ci": [-ci[1], -ci[0]] if flip else ci, "exploratory": True})
    return out


def main() -> None:
    groups = d.test_groups()
    weights = split_weights(int(groups.max()) + 1, DRAWS, 21)
    counts, rng = np.array([len(r) for r in d.CURVE.values()]), np.random.default_rng(22)
    df = int((counts - 1).sum())
    # seed noise in units of the seed SD; heavier tails because the SD itself comes from few seeds
    z = rng.standard_normal((DRAWS, len(counts))) * np.sqrt(df / rng.chisquare(df, DRAWS))[:, None] / np.sqrt(counts)
    z[:, 0] = 0
    out = {"labels": list(d.CURVE), "runs": counts.tolist(), "thresholds": THRESHOLDS.tolist(), "ratios": list(RATIOS),
           "shape": [len(counts), 2, DRAWS, len(THRESHOLDS) + 1], "per_photos": SCALE, "default": DEFAULT,
           "seed_z": np.round(z, 4).tolist(),
           "scopes": {name: scope_tables(c, weights, groups) for name, c in SCOPES.items()}}
    fresh = np.random.default_rng(23)  # its own stream, so the five budgets keep their draws
    out["control"] = {"run": d.CONTROL, "name": "200, trained longer", "labels": 200, "steps": 207, "runs": 1, "exploratory": True,
                      "caution": "One run, on the seed that did best among the three 200-label runs.",
                      "seed_z": np.round(fresh.standard_normal(DRAWS) * np.sqrt(df / fresh.chisquare(df, DRAWS)), 4).tolist()}
    for name, c in SCOPES.items():
        out["scopes"][name]["control"] = run_tables(d.CONTROL, c, weights, groups)
    d.save("decision", out)
    _draws.cache_clear()
    out["table"] = [{"price": p, "ratio": q, "photos": n, **recommend(p, q * DEFAULT["alarm"], DEFAULT["alarm"], n)}
                    for p in (0.05, 0.2, 0.5, 1.0) for n in (1_000, 10_000, 100_000) for q in (2, 10, 50)]
    out["pothole_table"] = [{"price": 0.5, "ratio": q, "photos": n, **recommend(0.5, q, 1.0, n, "pothole")}
                            for n in (1_000, 10_000, 100_000) for q in (2, 10, 50)]
    out["contrasts"] = contrasts()
    d.save("decision", out)


if __name__ == "__main__":
    main()
