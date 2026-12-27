"""Steps 2, 3 and 4: the label curve, what an extra 100 labels bring, and which damage types gain."""
import numpy as np

from rslabels import data as d
from rslabels import metrics as m
from rslabels.gate import bootstrap

LEVELS = np.array(list(d.CURVE))
PRICES = (0.05, 0.20, 0.50, 1.00)  # US dollars per labelled photo: assumptions, not quotes
GRID = np.unique(np.round(np.geomspace(1, 5100, 120)))
FAMILIES = {
    "log": (np.geomspace(1, 5000, 60), lambda n, k: np.log1p(n / k)),
    "power": (np.linspace(0.05, 1.5, 60), lambda n, c: (n / 1000.0) ** c),
    "saturating": (np.geomspace(1, 50000, 60), lambda n, k: n / (n + k)),
}


def pooled_sd(values: list[np.ndarray]) -> tuple[float, int]:
    """Seed SD pooled over label counts, with its degrees of freedom."""
    df = sum(len(v) - 1 for v in values)
    return float(np.sqrt(sum(((v - v.mean()) ** 2).sum() for v in values) / df)), df


def sd_draws(sd: float, df: int, n: int, rng: np.random.Generator) -> np.ndarray:
    """Plausible true SDs given an SD estimated from few seeds (scaled inverse chi-square)."""
    return sd * np.sqrt(df / rng.chisquare(df, n))


def fit(family: str, n: np.ndarray, y: np.ndarray, w: np.ndarray, grid: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Weighted least squares for many curves at once; y is (draws, levels). Returns curves and RSS."""
    shapes, basis = FAMILIES[family]
    best = np.full(len(y), np.inf)
    out = np.zeros((len(y), len(grid)))
    for s in shapes:
        x, xg = basis(n, s), basis(grid, s)
        xm, ym = np.average(x, weights=w), np.average(y, axis=1, weights=w)
        slope = ((x - xm) * w * (y - ym[:, None])).sum(1) / (w * (x - xm) ** 2).sum()
        rss = (w * (y - ym[:, None] - slope[:, None] * (x - xm)) ** 2).sum(1)
        better = rss < best
        best[better] = rss[better]
        out[better] = (ym[:, None] + slope[:, None] * (xg - xm))[better]
    return out, best


def level_draws(est: dict, boot: dict, pick, rng: np.random.Generator) -> dict:
    """Mean score per label count: estimate, image-only draws, and image plus seed draws.

    Image draws are centred on the estimate (resampling whole groups shifts AP slightly upwards).
    The zero-label model is the given starting point, so it carries no seed noise.
    """
    values = [np.array([pick(est[r]) for r in runs]) for runs in d.CURVE.values()]
    sd, df = pooled_sd(values)
    mean = np.array([v.mean() for v in values])
    image = np.stack([np.mean([pick(boot[r]) for r in runs], axis=0) for runs in d.CURVE.values()], 1)
    image = image - np.nanmean(image, 0) + mean
    draws = len(image)
    noise = rng.standard_normal((draws, len(values))) * sd_draws(sd, df, draws, rng)[:, None]
    noise = noise / np.sqrt([len(v) for v in values])
    noise[:, 0] = 0
    return {"values": values, "mean": mean, "sd": sd, "df": df, "image": image, "total": image + noise}


def p_two_sided(draws: np.ndarray) -> float:
    n = len(draws)
    return float(min(1.0, 2 * (1 + min((draws <= 0).sum(), (draws >= 0).sum())) / (n + 1)))


def contrast(delta: float, image: np.ndarray, total: np.ndarray) -> dict:
    return {"delta": float(delta), "ci_images": m.interval(image), "ci_total": m.interval(total),
            "p_images": p_two_sided(image), "p_total": p_two_sided(total)}


def confound(est: dict, boot: dict, lv: dict, rng: np.random.Generator) -> list[dict]:
    """Single-run pairs that hold either the photos or the training steps fixed."""
    out = []
    for name, a, b in (("More steps, same 200 photos (104 to 207 steps)", "C_n200_s0", d.CONTROL),
                       ("More labels, same 207 steps (200 to 1,000 labels)", d.CONTROL, "C_n1000_s0"),
                       ("Both, as published (seed 0)", "C_n200_s0", "C_n1000_s0")):
        delta = m.map3(est[b]) - m.map3(est[a])
        image = m.map3(boot[b]) - m.map3(boot[a])
        image = image - image.mean() + delta
        sd = sd_draws(lv["sd"], lv["df"], len(image), rng) * np.sqrt(2)
        out.append({"name": name, "a": a, "b": b,
                    **contrast(delta, image, image + sd * rng.standard_normal(len(image)))})
    return out


def main() -> None:
    est = {r["run"]: np.array(r["ap50"]) for r in d.load("gate")["runs"]}
    boot, rng = bootstrap(), np.random.default_rng(7)
    lv = level_draws(est, boot, m.map3, rng)
    weights = np.array([len(v) for v in lv["values"]], float)
    records = {r: d.run_record(r) for r in d.RUNS}
    configs = [{"run": r, "labels": 0 if r == "A_foreign" else x["n_images"], "steps": x["config"]["steps"],
                "lr": x["config"]["lr"], "batch": x["config"]["batch"], "boxes": x["n_boxes"],
                "threshold_from": x["metrics"]["threshold_chosen_on"], "gpu_minutes": x["gpu_minutes"],
                "map50_3": float(m.map3(est[r]))} for r, x in records.items()]
    from scipy.stats import chi2
    sd, df = lv["sd"], lv["df"]
    levels = [{"labels": int(n), "seeds": v.tolist(), "mean": float(v.mean()),
               "seed_sd": float(v.std(ddof=1)) if len(v) > 1 else None,
               "image_sd": float(lv["image"][:, i].std()), "ci_images": m.interval(lv["image"][:, i]),
               "ci_total": m.interval(lv["total"][:, i])}
              for i, (n, v) in enumerate(zip(LEVELS, lv["values"], strict=True))]
    fits, curves = {}, {}
    for name in FAMILIES:
        line, rss = fit(name, LEVELS, lv["mean"][None], weights, GRID)
        band, _ = fit(name, LEVELS, lv["total"], weights, GRID)
        curves[name] = (line[0], band)
        low, high = np.percentile(band, [2.5, 97.5], axis=0)
        fits[name] = {"line": line[0].tolist(), "low": low.tolist(), "high": high.tolist(),
                      "rmse": float(np.sqrt(rss[0] / weights.sum()))}

    steps = []
    for i in range(1, len(LEVELS)):
        extra = (LEVELS[i] - LEVELS[i - 1]) / 100
        gain = (lv["total"][:, i] - lv["total"][:, i - 1]) / extra
        image = (lv["image"][:, i] - lv["image"][:, i - 1]) / extra
        delta = (lv["mean"][i] - lv["mean"][i - 1]) / extra
        low, high = m.interval(gain)
        cost = [{"price": p, "usd_per_point": 100 * p * 0.01 / delta,
                 "best": 100 * p * 0.01 / high if high > 0 else None,
                 "worst": 100 * p * 0.01 / low if low > 0 else None} for p in PRICES]
        steps.append({"from": int(LEVELS[i - 1]), "to": int(LEVELS[i]), **contrast(delta, image, gain),
                      "photos_per_point": 1 / delta, "cost": cost})
    slopes = []
    for n in (50, 200, 1000, 3000, 5000):
        row = {"labels": n}
        for name in FAMILIES:
            at, _ = fit(name, LEVELS, lv["total"], weights, np.array([n - 50.0, n + 50.0]))
            mid, _ = fit(name, LEVELS, lv["mean"][None], weights, np.array([n - 50.0, n + 50.0]))
            row[name] = {"gain": float(mid[0, 1] - mid[0, 0]), "ci": m.interval(at[:, 1] - at[:, 0])}
        slopes.append(row)
    d.save("curve", {
        "levels": levels, "configs": configs, "grid": GRID.tolist(), "fits": fits,
        "seed_sd_pooled": sd, "seed_df": df,
        "seed_sd_ci": [float(sd * np.sqrt(df / chi2.ppf(q, df))) for q in (0.975, 0.025)],
        "confound": confound(est, boot, lv, rng), "steps": steps, "slopes": slopes, "prices": list(PRICES),
        "total_gain": contrast(lv["mean"][-1] - lv["mean"][0], lv["image"][:, -1] - lv["image"][:, 0],
                               lv["total"][:, -1] - lv["total"][:, 0]),
        "selftrain": contrast(
            delta := float(m.map3(est[d.SELFTRAIN]) - m.map3(est[d.CONTROL])),
            image := (x := m.map3(boot[d.SELFTRAIN]) - m.map3(boot[d.CONTROL])) - x.mean() + delta,
            image + np.sqrt(2) * sd_draws(sd, df, len(x), rng) * rng.standard_normal(len(x))),
    })
    classes(est, boot, rng)


def classes(est: dict, boot: dict, rng: np.random.Generator) -> None:
    """Step 4. D10 is described but not tested: 8 test boxes."""
    primary, secondary, points = [], [], []
    for c, code in enumerate(d.CLASSES):
        lv = level_draws(est, boot, lambda x, c=c: x[..., c], rng)
        points.append({"code": code, "levels": LEVELS.tolist(), "mean": lv["mean"].tolist(),
                       "ci": [m.interval(lv["total"][:, i]) for i in range(len(LEVELS))]})
        if c not in d.MAIN:
            continue
        for i, j, family in ((0, 4, primary), (0, 2, secondary), (2, 3, secondary), (3, 4, secondary)):
            family.append({"code": code, "from": int(LEVELS[i]), "to": int(LEVELS[j]), "seed_sd": lv["sd"],
                           **contrast(lv["mean"][j] - lv["mean"][i], lv["image"][:, j] - lv["image"][:, i],
                                      lv["total"][:, j] - lv["total"][:, i])})
    for family in (primary, secondary):
        for row, p in zip(family, m.holm([r["p_total"] for r in family]), strict=True):
            row["p_holm"] = p
    d.save("classes", {"points": points, "primary": primary, "secondary": secondary})


if __name__ == "__main__":
    main()
