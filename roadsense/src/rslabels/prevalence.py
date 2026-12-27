"""Step 6: share of photos with damage, raw from the detector and corrected (Rogan-Gladen)."""
import numpy as np

from rslabels import data as d
from rslabels import metrics as m

THRESHOLD = 0.40  # the published threshold of every run
SHARES = (0.10, 0.20, None, 0.60)  # None: the share as it is
HALVES, RESAMPLES = 200, 400
SHOWN = {0: "A_foreign", 200: "C_n200_s0", 1000: "C_n1000_s0", 5100: "B_india_full"}


def rogan_gladen(raw, sens, spec):
    """True share from the raw share; clipped to 0..1. NaN when the detector carries no signal."""
    youden = np.asarray(sens + spec - 1, float)
    safe = np.where(youden > 1e-9, youden, np.nan)
    return np.clip((raw + spec - 1) / safe, 0, 1)


def statuses(run_id: str, ids: tuple[str, ...], part: str = "test") -> tuple[np.ndarray, np.ndarray]:
    """Per photo: people marked damage, detector flagged damage."""
    truth = np.array([len(t.classes) > 0 for t in d.truth(ids)], float)
    flagged = np.array([bool((p.scores >= THRESHOLD).any()) for p in d.predictions(run_id, ids, part)], float)
    return truth, flagged


def cells(truth: np.ndarray, flag: np.ndarray, groups: np.ndarray) -> np.ndarray:
    """Per group: damaged and flagged, damaged, sound and not flagged, sound."""
    cols = (truth * flag, truth, (1 - truth) * (1 - flag), 1 - truth)
    return np.stack([np.bincount(groups, c, groups.max() + 1) for c in cols], 1)


def rates(c: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Sensitivity, specificity and human share."""
    return c[..., 0] / c[..., 1], c[..., 2] / c[..., 3], c[..., 1] / (c[..., 1] + c[..., 3])


def draw(c: np.ndarray, rng: np.random.Generator) -> np.ndarray:
    n = len(c)
    picks = rng.integers(0, n, (RESAMPLES, n)) + n * np.arange(RESAMPLES)[:, None]
    return np.bincount(picks.ravel(), minlength=n * RESAMPLES).reshape(RESAMPLES, n).astype(float) @ c


def shifted_raw(c: np.ndarray, share: float | None) -> tuple[np.ndarray, np.ndarray]:
    """Raw and true share after reweighting damaged and sound photos to ``share``."""
    sens, spec, own = rates(c)
    p = own if share is None else share
    return p * sens + (1 - p) * (1 - spec), np.broadcast_to(p, np.shape(own))


def split_test(per_group: np.ndarray, share: float | None, seed: int = 5) -> dict:
    """Calibrate on half of the groups and test on the other half, 200 times."""
    rng, rows = np.random.default_rng(seed), []
    n = len(per_group)
    for _ in range(HALVES):
        order = rng.permutation(n)
        cal, test = per_group[order[: n // 2]], per_group[order[n // 2 :]]
        sens, spec, counted = rates(cal.sum(0))
        raw, true = shifted_raw(test.sum(0), share)
        s, sp, cnt = rates(draw(cal, rng))
        r, _ = shifted_raw(draw(test, rng), share)
        low, high = m.interval(rogan_gladen(r, s, sp))
        # counting half of the photos says something about the other half only up to both halves' noise
        clow, chigh = m.interval(cnt + rates(draw(cal, rng))[2] - counted)
        rows.append([true, raw, rogan_gladen(raw, sens, spec), counted, low <= true <= high, high - low,
                     clow <= true <= chigh, chigh - clow])
    v = np.array(rows, float)
    err = lambda j: float(np.abs(v[:, j] - v[:, 0]).mean())  # noqa: E731
    return {"true": float(v[:, 0].mean()), "raw": float(v[:, 1].mean()), "corrected": float(v[:, 2].mean()),
            "counted": float(v[:, 3].mean()), "error_raw": err(1), "error_corrected": err(2),
            "error_counted": err(3), "coverage": float(v[:, 4].mean()), "width": float(v[:, 5].mean()),
            "coverage_counted": float(v[:, 6].mean()), "width_counted": float(v[:, 7].mean())}


def main() -> None:
    ids, groups = d.test_ids(), d.test_groups()
    rng, overall, halves = np.random.default_rng(9), [], []
    for labels, run in SHOWN.items():
        per_group = cells(*statuses(run, ids), groups)
        sens, spec, share = rates(per_group.sum(0))
        s, sp, sh = rates(draw(per_group, rng))
        raw, raw_draws = shifted_raw(per_group.sum(0), None)[0], sh * s + (1 - sh) * (1 - sp)
        overall.append({"run": run, "labels": labels, "human": share, "raw": raw, "bias": raw - share,
                        "raw_ci": m.interval(raw_draws), "bias_ci": m.interval(raw_draws - sh),
                        "human_ci": m.interval(sh), "sensitivity": sens, "sensitivity_ci": m.interval(s),
                        "specificity": spec, "specificity_ci": m.interval(sp)})
        halves += [{"run": run, "labels": labels, "target": q, **split_test(per_group, q)} for q in SHARES]
    f_ids = d.foreign_val_ids()
    foreign = cells(*statuses("A_foreign", f_ids, "val"), np.arange(len(f_ids)))
    sens, spec, share = rates(foreign.sum(0))
    s, sp, _ = rates(draw(foreign, rng))
    india = cells(*statuses("A_foreign", ids), groups)
    r, _ = shifted_raw(draw(india, rng), None)
    abroad = {"photos": len(f_ids), "sensitivity": sens, "sensitivity_ci": m.interval(s), "specificity": spec,
              "specificity_ci": m.interval(sp), "foreign_share": share,
              "india_corrected": float(rogan_gladen(overall[0]["raw"], sens, spec)),
              "india_corrected_ci": m.interval(rogan_gladen(r, s, sp)), "india_human": overall[0]["human"]}
    d.save("prevalence", {"threshold": THRESHOLD, "overall": overall, "halves": halves, "abroad": abroad})


if __name__ == "__main__":
    main()
