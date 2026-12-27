"""Read-only access to the RoadSense index, splits, run files and saved predictions."""
import json
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Any

import duckdb
import numpy as np
import polars as pl

HERE = Path(__file__).resolve().parents[2]
SOURCE = HERE.parents[1] / "projects/roadsense"
DATA = HERE.parents[1] / "data/roadsense"
RESULTS, FIGURES, CACHE, SQL = HERE / "results", HERE / "figures", HERE / "cache", HERE / "sql"

CLASSES = ("D00", "D10", "D20", "D40")
NAMES = {"D00": "Crack along road", "D10": "Crack across road", "D20": "Alligator cracking", "D40": "Pothole"}
MAIN = (0, 2, 3)  # D10 has 8 test boxes, so it is outside the main metric
CURVE = {
    0: ("A_foreign",),
    50: ("C_n50_s0", "C_n50_s1", "C_n50_s2"),
    200: ("C_n200_s0", "C_n200_s1", "C_n200_s2"),
    1000: ("C_n1000_s0", "C_n1000_s1"),
    5100: ("B_india_full",),
}
CONTROL, SELFTRAIN = "D0_selftrain_ctl", "D_selftrain"
RUNS = tuple(r for runs in CURVE.values() for r in runs) + (CONTROL, SELFTRAIN)


@dataclass(frozen=True)
class Boxes:
    """Boxes of one image; scores are all 1 for human labels."""

    xyxy: np.ndarray
    classes: np.ndarray
    scores: np.ndarray


def run_record(run_id: str) -> dict[str, Any]:
    return json.loads((SOURCE / "reports" / "runs" / f"{run_id}.json").read_text("utf-8"))


def _split_file(name: str) -> dict[str, Any]:
    return json.loads((SOURCE / "splits" / name).read_text("utf-8"))["data"]


@lru_cache
def test_ids() -> tuple[str, ...]:
    return tuple(_split_file("india_v1.json")["splits"]["test"])


@lru_cache
def test_groups() -> np.ndarray:
    """Group number per test image: photos that look alike share a group and are resampled together."""
    groups = _split_file("india_v1.json")["groups"]
    return np.unique([groups[i] for i in test_ids()], return_inverse=True)[1]


def foreign_val_ids() -> tuple[str, ...]:
    frozen = _split_file("foreign_v1.json")
    return tuple(i for c in ("Japan", "Czech", "China_MotorBike") for i in frozen[c]["val"])


def _per_image(frame: pl.DataFrame, ids: tuple[str, ...]) -> list[Boxes]:
    cols = ("class_id", "score", "x1", "y1", "x2", "y2")
    found = {k[0]: g.select(cols).to_numpy().astype(float) for k, g in frame.group_by("image_id")}
    rows = [found.get(i, np.zeros((0, 6))) for i in ids]
    return [Boxes(r[:, 2:6], r[:, 0].astype(int), r[:, 1]) for r in rows]


def truth(ids: tuple[str, ...]) -> list[Boxes]:
    frame = pl.read_parquet(DATA / "index" / "boxes.parquet").filter(
        pl.col("class_id").is_not_null() & pl.col("image_id").is_in(list(ids))
    )
    return _per_image(frame.with_columns(score=pl.lit(1.0)), ids)


def predictions(run_id: str, ids: tuple[str, ...], part: str = "test") -> list[Boxes]:
    return _per_image(pl.read_parquet(DATA / "predictions" / f"{run_id}__{part}.parquet"), ids)


def connect() -> duckdb.DuckDBPyConnection:
    """DuckDB with the index as views: images, boxes and (once built) look-alike pairs."""
    con = duckdb.connect(config={"memory_limit": "1GB", "threads": 2})
    for view, path in {
        "images": DATA / "index" / "images_India.parquet",
        "boxes": DATA / "index" / "boxes_India.parquet",
        "pairs": CACHE / "pairs.parquet",
    }.items():
        if path.exists():
            con.execute(f"CREATE VIEW {view} AS SELECT * FROM read_parquet('{path.as_posix()}')")
    return con


def query(con: duckdb.DuckDBPyConnection, name: str) -> list[dict[str, Any]]:
    done = con.execute((SQL / f"{name}.sql").read_text("utf-8"))
    names = [c[0] for c in done.description]
    return [dict(zip(names, row, strict=True)) for row in done.fetchall()]


def save(name: str, value: Any) -> None:
    RESULTS.mkdir(exist_ok=True)
    (RESULTS / f"{name}.json").write_text(json.dumps(value, indent=1, default=float), "utf-8", newline="\n")


def load(name: str) -> Any:
    return json.loads((RESULTS / f"{name}.json").read_text("utf-8"))
