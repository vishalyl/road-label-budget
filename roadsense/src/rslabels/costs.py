"""Step 5: misses against false alarms by score threshold and cost ratio."""
import numpy as np

from rslabels import data as d
from rslabels import metrics as m
from rslabels.gate import matches

THRESHOLDS = np.round(np.arange(0.04, 0.96, 0.02), 2)
RATIOS = (1, 2, 5, 10, 20, 50)
HALVES = 200


def tables(run_id: str, classes: tuple[int, ...] = d.MAIN) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Per image and threshold: found boxes and false alarms (three main types by default), plus human boxes."""
    every = matches(run_id)
    ms = [every[c] for c in classes]
    n = len(ms[0].positives)
    found, wrong = np.zeros((n, len(THRESHOLDS) + 1)), np.zeros((n, len(THRESHOLDS) + 1))
    for x in ms:
        for j, t in enumerate(THRESHOLDS):  # the last column stays empty: flag nothing
            keep = x.scores >= t
            found[:, j] += np.bincount(x.image[keep], x.hit[keep], n)
            wrong[:, j] += np.bincount(x.image[keep], ~x.hit[keep], n)
    return found, wrong, sum(x.positives for x in ms)


def cost(found: np.ndarray, wrong: np.ndarray, boxes: np.ndarray, ratio: float) -> np.ndarray:
    """Cost per photo and threshold, in units of one false alarm."""
    return ratio * (boxes[:, None] - found) + wrong


def split_weights(n: int, draws: int, seed: int) -> np.ndarray:
    """(2, draws, groups): random halves of the groups, each half resampled with replacement."""
    rng, out = np.random.default_rng(seed), np.zeros((2, draws, n))
    for r in range(draws):
        order = rng.permutation(n)
        for h, half in enumerate((order[: n // 2], order[n // 2 :])):
            out[h, r] = np.bincount(rng.choice(half, len(half)), minlength=n)
    return out


def per_group(values: np.ndarray, groups: np.ndarray) -> np.ndarray:
    """Sum the rows of all photos in a group."""
    out = np.zeros((groups.max() + 1, *values.shape[1:]))
    np.add.at(out, groups, values)
    return out


def cross_fit(half_costs: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Pick the threshold on one half, pay its cost on the other, both ways round.

    ``half_costs`` is (2, draws, thresholds); returns the summed cost and the two picks per draw.
    """
    pick = half_costs.argmin(-1)
    paid = np.take_along_axis(half_costs, pick[::-1, :, None], -1)[..., 0]
    return paid.sum(0), pick


def held_out(tab: tuple, groups: np.ndarray, ratio: float, weights: np.ndarray, halves: np.ndarray) -> dict:
    """Share of the cost of "flag nothing" that is saved on photos not used to pick the threshold."""
    c = per_group(cost(*tab, ratio), groups)
    saving = {}
    for name, w in (("point", halves), ("draws", weights)):
        h = w @ c
        paid, pick = cross_fit(h)
        saving[name] = 1 - paid / h[..., -1].sum(0)
        if name == "point":
            picks = pick.ravel()
    j = int(c.sum(0).argmin())
    lo, hi = (int(x) for x in np.percentile(picks, [10, 90], method="nearest"))
    value = lambda k: float(THRESHOLDS[k]) if k < len(THRESHOLDS) else None  # noqa: E731
    return {"ratio": ratio, "threshold": value(j), "threshold_range": [value(lo), value(hi)],
            "saving_held_out": float(saving["point"].mean()), "saving_ci": m.interval(saving["draws"]),
            "share_picking_nothing": float((picks == len(THRESHOLDS)).mean())}


def plain_halves(n: int, draws: int, seed: int) -> np.ndarray:
    """(2, draws, groups): random halves without resampling."""
    rng = np.random.default_rng(seed)
    first = np.stack([np.isin(np.arange(n), rng.permutation(n)[: n // 2]) for _ in range(draws)])
    return np.stack([first, ~first]).astype(float)


def control(cache: dict, groups: np.ndarray, weights: np.ndarray, halves: np.ndarray) -> dict:
    """Exploratory: D0 (200 labels, 207 steps, one run) against the 5,100 and 1,000-label models.

    Differences are shares of the cost of flagging nothing, on held-out halves; positive means a saves more.
    """
    from rslabels.curve import pooled_sd, sd_draws
    rng, rows = np.random.default_rng(31), []

    def saving(run: str, q: float, w: np.ndarray) -> np.ndarray:
        h = w @ per_group(cost(*cache[run], q), groups)
        return 1 - cross_fit(h)[0] / h[..., -1].sum(0)

    for q in RATIOS:
        point = {r: float(saving(r, q, halves).mean()) for r in cache}
        sd, df = pooled_sd([np.array([point[r] for r in runs]) for runs in d.CURVE.values()])
        for name_a, a, name_b, b in (("5100", d.CURVE[5100], "D0", (d.CONTROL,)), ("D0", (d.CONTROL,), "1000", d.CURVE[1000])):
            images = np.mean([saving(r, q, weights) for r in a], 0) - np.mean([saving(r, q, weights) for r in b], 0)
            luck = sd_draws(sd, df, len(images), rng) * np.sqrt(1 / len(a) + 1 / len(b)) * rng.standard_normal(len(images))
            rows.append({"a": name_a, "b": name_b, "ratio": q,
                         "difference": float(np.mean([point[r] for r in a]) - np.mean([point[r] for r in b])),
                         "ci_images": m.interval(images), "ci_total": m.interval(images + luck), "exploratory": True})
    return {"control_choices": [{"run": d.CONTROL, "labels": 200, "steps": 207, "exploratory": True,
                                 **held_out(cache[d.CONTROL], groups, q, weights, halves)} for q in RATIOS],
            "control_contrasts": rows}


def main() -> None:
    groups, runs, cache = d.test_groups(), {}, {}
    n_groups = int(groups.max()) + 1
    w, halves = split_weights(n_groups, 1000, 11), plain_halves(n_groups, HALVES, 3)
    for run in d.RUNS:
        cache[run] = tab = tables(run)
        found, wrong, boxes = tab
        runs[run] = {"found": found.sum(0).tolist(), "false_alarms": wrong.sum(0).tolist()}
    choices = [{"run": r, "labels": n, **held_out(cache[r], groups, q, w, halves)}
               for n, rs in d.CURVE.items() for r in rs for q in RATIOS]
    d.save("costs", {"thresholds": [*THRESHOLDS.tolist(), None], "photos": len(groups),
                     "boxes": float(boxes.sum()), "runs": runs, "choices": choices, **control(cache, groups, w, halves), "ratios": list(RATIOS)})


if __name__ == "__main__":
    main()
