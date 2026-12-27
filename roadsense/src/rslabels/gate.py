"""Step 0: do the saved predictions reproduce the published scores? Also the bootstrap samples."""
from concurrent.futures import ProcessPoolExecutor

import numpy as np

from rslabels import data as d
from rslabels import metrics as m

RESAMPLES, SEED = 2000, 2022


def score_run(run_id: str) -> tuple[str, dict, np.ndarray, list[m.Matches]]:
    truth, groups = d.truth(d.test_ids()), d.test_groups()
    matches = [m.match(truth, d.predictions(run_id, d.test_ids()), c) for c in range(4)]
    ap = np.array([m.average_precision(x) for x in matches])
    published = d.run_record(run_id)["metrics"]
    f1 = m.f1(*m.counts_at(matches, published["threshold"]))
    boot = np.array([[m.average_precision(x, w) for x in matches]
                     for w in m.group_weights(groups, RESAMPLES, SEED)])
    saved = np.load(d.DATA / "predictions" / f"{run_id}__bootstrap.npy")
    row = {
        "run": run_id, "map50_3": float(m.map3(ap)), "published": published["map50_3"], "ap50": ap.tolist(),
        "gap_map": abs(float(m.map3(ap)) - published["map50_3"]),
        "gap_ap": max(abs(a - q["ap50"]) for a, q in zip(ap, published["per_class"], strict=True)),
        "gap_f1": abs(f1 - published["f1"]),
        "gap_bootstrap": float(np.nanmax(np.abs(boot[: len(saved)] - saved[:, :4]))),
        "ci_images": m.interval(m.map3(boot)),
    }
    return run_id, row, boot, matches


def main() -> None:
    d.CACHE.mkdir(exist_ok=True)
    with ProcessPoolExecutor(3) as pool:
        done = list(pool.map(score_run, d.RUNS))
    rows = [row for _, row, _, _ in done]
    worst = max(max(r["gap_map"], r["gap_ap"], r["gap_f1"], r["gap_bootstrap"]) for r in rows)
    d.save("gate", {"runs": rows, "worst_gap": worst, "passed": worst < 1e-6, "resamples": RESAMPLES,
                    "test_images": len(d.test_ids()), "test_groups": int(d.test_groups().max()) + 1})
    np.savez(d.CACHE / "bootstrap.npz", **{run: boot for run, _, boot, _ in done})
    flat = {}
    for run, _, _, matches in done:
        for c, x in enumerate(matches):
            for field in ("scores", "image", "hit", "positives"):
                flat[f"{run}|{c}|{field}"] = getattr(x, field)
    np.savez_compressed(d.CACHE / "matches.npz", **flat)
    print("gate: worst gap", worst)
    if worst >= 1e-6:
        raise SystemExit("saved predictions do not reproduce the published scores")


def bootstrap() -> dict[str, np.ndarray]:
    return dict(np.load(d.CACHE / "bootstrap.npz"))


def matches(run_id: str) -> list[m.Matches]:
    z = np.load(d.CACHE / "matches.npz")
    return [m.Matches(*(z[f"{run_id}|{c}|{f}"] for f in ("scores", "image", "hit", "positives")))
            for c in range(4)]


if __name__ == "__main__":
    main()
