"""Step 1: label and split quality, from SQL."""
import numpy as np
import polars as pl

from rslabels import data as d
from rslabels.metrics import interval

FLOOR = 0.45


def build_pairs() -> None:
    """All India photo pairs with similarity of at least 0.45 (cosine of the saved edge maps)."""
    ids = pl.read_parquet(d.DATA / "index" / "images_India.parquet")["image_id"].to_numpy()
    vectors = np.load(d.DATA / "index" / "vectors_India.npy", mmap_mode="r")
    parts = []
    for start in range(0, len(ids), 500):
        scores = np.asarray(vectors[start : start + 500]) @ vectors[start:].T
        rows, cols = np.nonzero(scores >= FLOOR)
        keep = cols > rows
        parts.append(pl.DataFrame({"a": ids[rows[keep] + start], "b": ids[cols[keep] + start],
                                   "score": scores[rows[keep], cols[keep]]}))
    pl.concat(parts).write_parquet(d.CACHE / "pairs.parquet")


def kappa(a: np.ndarray, b: np.ndarray, w: np.ndarray | None = None) -> tuple[float, float]:
    """Agreement and Cohen's kappa of two yes/no labels; pair order is arbitrary, so shares are pooled."""
    w = np.ones(len(a)) if w is None else w
    agree = float(np.average(a == b, weights=w))
    share = float(np.average((a + b) / 2, weights=w))
    chance = share**2 + (1 - share) ** 2
    return agree, (agree - chance) / (1 - chance) if chance < 1 else float("nan")


def consistency(rows: list[dict]) -> list[dict]:
    f = pl.DataFrame(rows)
    out = []
    for low, high in ((0.8, 1.01), (0.7, 0.8), (0.6, 0.7)):
        part = f.filter((pl.col("score") >= low) & (pl.col("score") < high))
        a, b = part["a"].to_numpy(), part["b"].to_numpy()
        group = np.unique(part["group_id"].to_numpy(), return_inverse=True)[1]
        n, rng, draws = group.max() + 1, np.random.default_rng(1), []
        for _ in range(2000):
            w = np.bincount(rng.integers(0, n, n), minlength=n)[group].astype(float)
            draws.append(kappa(a, b, w))
        agree, k = kappa(a, b)
        ci = np.array(draws)
        out.append({"band": f"{low} to {min(high, 1.0)}", "pairs": part.height, "groups": int(n),
                    "agreement": agree, "agreement_ci": interval(ci[:, 0]),
                    "kappa": k, "kappa_ci": interval(ci[:, 1])})
    return out


def main() -> None:
    build_pairs()
    con = d.connect()
    names = ("class_balance", "boxes_per_photo", "label_oddities", "near_copies", "random_split_leakage", "distinct_places")
    out = {name: d.query(con, name) for name in names}
    out["label_consistency"] = consistency(d.query(con, "label_consistency"))
    d.save("quality", out)


if __name__ == "__main__":
    main()
