"""Detection scoring written for this project: matching at overlap 0.5, average precision, resampling."""
from dataclasses import dataclass

import numpy as np

from rslabels.data import MAIN, Boxes

RECALL_POINTS = np.linspace(0.0, 1.0, 101)
MAX_DETECTIONS = 100


@dataclass(frozen=True)
class Matches:
    """All detections of one class, highest score first, each marked right or wrong."""

    scores: np.ndarray
    image: np.ndarray
    hit: np.ndarray
    positives: np.ndarray  # human boxes per image


def iou(a: np.ndarray, b: np.ndarray) -> np.ndarray:
    low = np.maximum(a[:, None, :2], b[None, :, :2])
    high = np.minimum(a[:, None, 2:], b[None, :, 2:])
    inter = np.clip(high - low, 0, None).prod(-1)
    area = lambda x: (x[:, 2:] - x[:, :2]).prod(-1)  # noqa: E731
    union = area(a)[:, None] + area(b)[None] - inter
    return np.divide(inter, union, out=np.zeros_like(inter), where=union > 0)


def greedy(overlap: np.ndarray, threshold: float = 0.5) -> np.ndarray:
    """Detections in score order; each takes the best human box that is still free."""
    free = overlap.copy()
    hit = np.zeros(len(free), bool)
    if free.shape[1] == 0:
        return hit
    for d in range(len(free)):
        # ties go to the later box, as in pycocotools
        best = free.shape[1] - 1 - int(free[d, ::-1].argmax())
        if free[d, best] >= threshold:
            hit[d] = True
            free[:, best] = -1
    return hit


def match(truth: list[Boxes], preds: list[Boxes], class_id: int) -> Matches:
    scores, image, hits = [np.zeros(0)], [np.zeros(0, int)], [np.zeros(0, bool)]
    positives = np.zeros(len(truth))
    for i, (t, p) in enumerate(zip(truth, preds, strict=True)):
        gt = t.xyxy[t.classes == class_id]
        positives[i] = len(gt)
        mine = np.flatnonzero(p.classes == class_id)
        order = mine[np.argsort(-p.scores[mine], kind="stable")][:MAX_DETECTIONS]
        scores.append(p.scores[order])
        image.append(np.full(len(order), i))
        hits.append(greedy(iou(p.xyxy[order], gt)))
    s = np.concatenate(scores)
    rank = np.argsort(-s, kind="stable")
    return Matches(s[rank], np.concatenate(image)[rank], np.concatenate(hits)[rank], positives)


def average_precision(m: Matches, weights: np.ndarray | None = None) -> float:
    """101-point AP; ``weights`` says how often each image counts. NaN without human boxes."""
    w = np.ones(len(m.positives)) if weights is None else weights
    total = float(w @ m.positives)
    if total == 0:
        return float("nan")
    det = w[m.image]
    keep = det > 0
    det, hit = det[keep], m.hit[keep]
    if not len(det):
        return 0.0
    tp, seen = np.cumsum(det * hit), np.cumsum(det)
    precision = np.maximum.accumulate((tp / (seen + np.spacing(1)))[::-1])[::-1]
    at = np.searchsorted(tp / total, RECALL_POINTS, side="left")
    return float(np.where(at < len(det), precision[np.minimum(at, len(det) - 1)], 0).mean())


def map3(ap: np.ndarray) -> np.ndarray:
    """Mean AP of D00, D20 and D40 (last axis holds the four classes)."""
    return np.asarray(ap)[..., list(MAIN)].mean(-1)


def group_weights(groups: np.ndarray, resamples: int, seed: int) -> np.ndarray:
    """(resamples, images): how often each image is drawn when whole groups are drawn."""
    n = int(groups.max()) + 1
    rng = np.random.default_rng(seed)
    draws = np.stack([np.bincount(rng.integers(0, n, n), minlength=n) for _ in range(resamples)])
    return draws[:, groups].astype(float)


def counts_at(matches: list[Matches], threshold: float) -> tuple[int, int, int]:
    """Found, false alarms and missed boxes over the given classes at one score threshold."""
    found = sum(int(m.hit[m.scores >= threshold].sum()) for m in matches)
    shown = sum(int((m.scores >= threshold).sum()) for m in matches)
    return found, shown - found, int(sum(m.positives.sum() for m in matches)) - found


def f1(found: int, false_alarms: int, missed: int) -> float:
    return 2 * found / max(1, 2 * found + false_alarms + missed)


def interval(draws: np.ndarray) -> list[float]:
    return [float(x) for x in np.nanpercentile(draws, [2.5, 97.5])]


def holm(p: list[float]) -> list[float]:
    """Holm step-down adjusted p-values, in the input order."""
    order, m, out, worst = np.argsort(p), len(p), [0.0] * len(p), 0.0
    for rank, i in enumerate(order):
        worst = max(worst, min(1.0, (m - rank) * p[i]))
        out[int(i)] = worst
    return out
