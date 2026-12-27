# Plan: how many local photo labels are worth paying for?

Written before running any analysis here. **What was already known when this was written:** the published
RoadSense scores (README and `reports/runs/*.json`: mAP50-3 per run with intervals, AP per class for A
and B, errors of B at threshold 0.40, near-duplicate counts, D against D0) and the training configs. The
test set was scored long before this project, so everything here is a **post-hoc analysis** of one fixed
test set. Sections 1 (label consistency), 5, 6 and the seed/image split were not seen by anybody before.

## Decision
A road agency has a detector trained abroad. How many local photos should it pay to have labelled?
The test set is 1,200 Indian photos (RDD2022), the metric is mAP50-3 (mean AP at overlap 0.5 of D00, D20,
D40; D10 has 8 test boxes and is reported but never tested).

## A confound found in the configs before analysis
More labels also meant longer training: 69 steps (50 labels), 104 (200), 207 (1,000), 622 (5,100). Batch,
learning rate and start weights are the same. So the curve measures "labels plus the training time given
to them". One run separates them: D0 has 200 labels but 207 steps, the same as the 1,000-label runs.
- D0 minus C_n200_s0: same 200 photos, twice the steps (effect of steps).
- C_n1000_s0 minus D0: same seed and steps, 5 times the labels (effect of labels).
Both are single pairs of runs, so seed noise is borrowed from the other runs. This is planned as a main
result, since the published numbers (0.179 for each) already hint at a small label effect there.

## Steps
0. **Gate.** Recompute mAP50-3, AP per class and F1 of all 12 runs from saved predictions with code written
   here. Continue only if every score matches to 1e-6; reproduce the saved bootstrap samples too.
1. **Data quality** in SQL: class balance, boxes per image, odd codes, box geometry, empty images, near-copies
   between splits. Label consistency: in annotated look-alike pairs (similarity at least 0.8, 0.7, 0.6), how often do both have
   damage or both have none, against random pairs (kappa).
2. **Curve.** Unit: image group (near-copies together), 2,000 paired resamples. Seed SD per label count and
   pooled, with a chi-square interval (few seeds). Curve families: `a + b log(1 + n/k)`, `a + b n^c`
   and a saturating `a + b n/(n + k)`. Band: image resampling plus seed noise plus uncertainty of the
   seed SD. All three shown; nothing drawn above 5,100 labels.
3. **Marginal gain** per 100 labels between tested counts, with intervals, from the points and the curves. Cost per
   +0.01 mAP at assumed prices of 0.05, 0.20, 0.50 and 1.00 US dollars a photo. No price is sourced: all are assumptions.
4. **Damage types.** A to B for three classes (primary family) and the three steps 0 to 200, 200 to 1,000,
   1,000 to 5,100 for three classes (secondary, 9 tests). Holm correction in each family.
5. **Misses against false alarms.** Expected cost per 100 photos over thresholds for miss to false alarm cost
   ratios 1 to 50, all three main classes. Baseline: flag nothing. Threshold is picked on one half of the groups, scored on the other.
6. **Prevalence** of photos with damage (any of the four codes). Raw share against human share; Rogan-Gladen with
   sensitivity and specificity from one half, tested on the other, 200 random halves, intervals from group
   resampling of both halves. Stress test: change the true share in the second half to 10%, 20%, 60%.
   For A, calibrate on foreign photos and test on India (does calibration travel?). Compare with
   simply counting the human labels in the calibration half.

## What would change the recommendation
- If the labels effect at fixed steps (1,000 against 200) has an interval including 0 while the steps effect does not:
  recommend training longer on a small set first, and call the published curve an upper bound on what labels alone did.
- If marginal gain per 100 labels from 1,000 to 5,100 has an interval including 0: recommend stopping near 1,000.
- If corrected prevalence is no closer than the raw share: recommend human counts on a sample.
- If no threshold beats "flag nothing" at a ratio: say the detector has no value at that ratio.

## Limits known now
One foreign start model; one seed for 0 and 5,100 labels; two for 1,000. No Indian city outside
Delhi, Gurugram and Haryana. mAP is not a money outcome. Anything added later is marked exploratory.
