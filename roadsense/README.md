# How many local photo labels are worth paying for?

A road damage detector trained on photos from abroad is brought to India (public data set RDD2022, 1,200 test photos). How many
local photos should a road agency pay to have labelled?

**Answer.** For a survey of 10,000 photos, the 5,100-label package (with its longer training, one run) was the cheapest of the five label budgets:
$14,787 cheaper than buying **no labels** (95% interval 9,575 to 19,909). Against 200 labels trained longer its advantage is **not clear**:
$4,237 (-1,198 to 9,512). For 1,000 photos, those 200 labels trained longer were cheapest, $429 less than 1,000 labels (30 to 896).

Assumed: $0.50 a label, $10 a miss, $1 a false alarm. The money model was added after the plan, so it is **exploratory**. "200 labels trained longer" is one run, on the
best of the three 200-label seeds, which may flatter it. The budgets with more labels also trained longer, and we cannot tell which of the two did the work.

![Best budget](figures/2_best_budget.png)

This is a **post-hoc analysis** of a fixed test set that had been scored before. The plan ([PLAN.md](PLAN.md)) was committed before these
results were computed; it already knew the published scores. Every price and cost is an assumption, not a quote.

## Findings

**0. The published scores are reproduced** from the saved predictions with new scoring code (largest gap 6e-17, 12 runs).

**1. The curve.** Look-alike photos are resampled together (978 groups in 1,200 photos). "Training luck" is the spread between
repeated runs, which also drew different photos to label, 0.013 (0.008 to 0.031), estimated from only 5 degrees of freedom.

| Labelled photos | Training steps | Runs | Score (mAP50) | 95%, test photos only | 95%, with training luck |
| --- | --- | --- | --- | --- | --- |
| 0 | 1,122 (abroad) | 1 | 0.062 | 0.047 to 0.079 | 0.047 to 0.079 |
| 50 | 69 | 3 | 0.110 | 0.093 to 0.129 | 0.084 to 0.137 |
| 200 | 104 | 3 | 0.139 | 0.115 to 0.164 | 0.108 to 0.170 |
| 1,000 | 207 | 2 | 0.182 | 0.154 to 0.211 | 0.144 to 0.216 |
| 5,100 | 622 | 1 | 0.276 | 0.244 to 0.307 | 0.233 to 0.318 |

![Curve](figures/1_label_curve.png)

The fitted line is `a + b n^c`, the closest of three families; with five points and three parameters, a close fit proves little. At 3,000 labels the three
give 0.0013, 0.0019 and 0.0015 per 100 photos. Nothing is claimed above 5,100 labels.

**What limits this conclusion**
- *Training length.* All fine-tuning runs share batch size and learning rate, but steps rise with labels (69, 104, 207, 622). The start model was trained abroad at twice the learning rate.
- *One control exists.* Same 200 photos, twice the steps: +0.024 (-0.026 to 0.071). Five times the labels at the same steps:
  +0.001 (-0.043 to 0.046). Both intervals include zero once training luck is counted. With test-photo noise only, the
  first does not (0.012 to 0.037). Each is one pair of runs: a warning, not a finding.
- *The plan's first rule.* It said: if labels at equal steps include zero and steps do not, train longer on a small set first and read the curve as an upper bound on what labels did.
  With the test-photo interval the rule **is met**; with training luck added it is **not**, because the steps interval then includes zero too. The plan did not name the interval. We treat the
  wider one as the test and the narrower one as reason enough to run the missing control before buying.
- *Few repeats.* Two runs at 1,000 labels and one at 5,100. The luck at 5,100 is borrowed from the smaller budgets.

**2. What another 100 photos, with their extra training, bring.** Dollars per +0.01 in score, at assumed prices:

| From | To | Gain per 100 photos (95%) | $0.05 a photo | $0.20 a photo | $0.50 a photo | $1.00 a photo |
| --- | --- | --- | --- | --- | --- | --- |
| 0 | 50 | 0.0964 (0.0442 to 0.1458) | 0.5 (0.3 to 1.1) | 2.1 (1.4 to 4.5) | 5.2 (3.4 to 11.3) | 10.4 (6.9 to 22.6) |
| 50 | 200 | 0.0191 (-0.0012 to 0.0387) | 2.6 (1.3 to no limit) | 10.5 (5.2 to no limit) | 26.1 (12.9 to no limit) | 52.3 (25.8 to no limit) |
| 200 | 1,000 | 0.0054 (0.0017 to 0.0092) | 9.3 (5.4 to 30.0) | 37.1 (21.7 to 120.0) | 92.8 (54.3 to 300.0) | 185.6 (108.6 to 600.1) |
| 1,000 | 5,100 | 0.0023 (0.0012 to 0.0034) | 21.8 (14.9 to 40.7) | 87.4 (59.6 to 162.8) | 218.5 (149.1 to 407.0) | 437.0 (298.2 to 813.9) |

The gain per 100 photos falls from about 0.096 to 0.0023, but is still above zero in the last step, so the plan's rule for stopping at 1,000 is not met.
The step from 50 to 200 is not clear.

**3. Damage types.** All three gained from 0 to 5,100 labels plus the longer training that went with them. Of the nine single steps, five are not clear after correction. Cracks across the road have 8 test boxes and are not tested.

| Damage | Step | Gain in AP50 (95%) | p, Holm |
| --- | --- | --- | --- |
| Crack along road | 0 to 5,100 | 0.132 (0.074 to 0.193) | 0.003 |
| Alligator cracking | 0 to 5,100 | 0.340 (0.246 to 0.428) | 0.003 |
| Pothole | 0 to 5,100 | 0.170 (0.122 to 0.217) | 0.003 |
| Crack along road | 0 to 200 | 0.046 (0.016 to 0.080) | 0.028 |
| Crack along road | 200 to 1,000 | 0.031 (-0.006 to 0.068) | 0.180 |
| Crack along road | 1,000 to 5,100 | 0.054 (0.006 to 0.103) | 0.108 |
| Alligator cracking | 0 to 200 | 0.125 (0.066 to 0.186) | 0.016 |
| Alligator cracking | 200 to 1,000 | 0.080 (0.011 to 0.145) | 0.108 |
| Alligator cracking | 1,000 to 5,100 | 0.136 (0.036 to 0.231) | 0.055 |
| Pothole | 0 to 200 | 0.060 (0.036 to 0.085) | 0.009 |
| Pothole | 200 to 1,000 | 0.018 (-0.009 to 0.046) | 0.180 |
| Pothole | 1,000 to 5,100 | 0.092 (0.048 to 0.133) | 0.030 |

![Damage types](figures/3_damage_types.png)

**4. Misses against false alarms.** Values are measured on photos not used to pick the threshold. At 1 to 1 the model without local labels
is no better than flagging nothing (-0.8%, -3.3% to 0.9%). At 10 to 1 the 5,100-label model saves
27% (23% to 31%) at threshold 0.34; at 50 to 1, 45% at 0.24. It still misses most damage.

![Threshold](figures/4_threshold.png)

The money view (exploratory, added after the plan) compares the five label budgets, then adds the control run as a sixth option. "Wins" is the share of 200 resamples (photos and training
luck) in which the option is cheapest. With six options, "clear" means that its 95% interval against each other option stays above zero. A false alarm is set to $1.

| Photos surveyed | Miss to false alarm | Price a label | Cheapest of five (wins) | Saving against 0 labels, $ (95%) | Cheapest of six (wins) | 5,100 cheaper than 200 longer by, $ (95%) |
| --- | --- | --- | --- | --- | --- | --- |
| 1,000 | 2 to 1 | $0.05 | 1,000 (44%) | 31 (-20 to 95) | **200, longer** (85%, not clear) | -152 (-237 to -73) |
| 1,000 | 10 to 1 | $0.05 | 5,100 (97%) | 1,479 (958 to 1,991) | 5,100 (92%, not clear) | 424 (-120 to 951) |
| 1,000 | 50 to 1 | $0.05 | 5,100 (97%) | 12,046 (8,378 to 15,589) | 5,100 (95%) | 3,683 (471 to 6,933) |
| 1,000 | 2 to 1 | $0.20 | 50 (64%) | 14 (-21 to 61) | **200, longer** (80%, not clear) | -887 (-972 to -808) |
| 1,000 | 10 to 1 | $0.20 | 1,000 (70%) | 836 (452 to 1,198) | **200, longer** (75%, not clear) | -311 (-855 to 216) |
| 1,000 | 50 to 1 | $0.20 | 5,100 (93%) | 11,281 (7,613 to 14,824) | 5,100 (90%, not clear) | 2,948 (-264 to 6,198) |
| 1,000 | 2 to 1 | $0.50 | 0 (56%) | 0 | 0 (41%, not clear) | -2,357 (-2,442 to -2,278) |
| 1,000 | 10 to 1 | $0.50 | 1,000 (62%) | 536 (152 to 898) | **200, longer** (97%) | -1,781 (-2,325 to -1,254) |
| 1,000 | 50 to 1 | $0.50 | 5,100 (79%) | 9,751 (6,083 to 13,294) | 5,100 (65%, not clear) | 1,478 (-1,734 to 4,728) |
| 1,000 | 2 to 1 | $1.00 | 0 (89%) | 0 | 0 (88%, not clear) | -4,807 (-4,892 to -4,728) |
| 1,000 | 10 to 1 | $1.00 | 200 (84%) | 397 (71 to 736) | **200, longer** (99%) | -4,231 (-4,775 to -3,704) |
| 1,000 | 50 to 1 | $1.00 | 1,000 (70%) | 8,029 (4,988 to 11,630) | **200, longer** (43%, not clear) | -972 (-4,184 to 2,278) |
| 10,000 | 2 to 1 | $0.05 | 5,100 (97%) | 1,553 (855 to 2,323) | 5,100 (93%, not clear) | 688 (-165 to 1,470) |
| 10,000 | 10 to 1 | $0.05 | 5,100 (100%) | 17,082 (11,870 to 22,204) | 5,100 (99%) | 6,442 (1,007 to 11,717) |
| 10,000 | 50 to 1 | $0.05 | 5,100 (97%) | 122,759 (86,080 to 158,182) | 5,100 (95%) | 39,034 (6,914 to 71,534) |
| 10,000 | 2 to 1 | $0.20 | 5,100 (66%) | 788 (90 to 1,558) | **200, longer** (51%, not clear) | -47 (-900 to 735) |
| 10,000 | 10 to 1 | $0.20 | 5,100 (99%) | 16,317 (11,105 to 21,439) | 5,100 (96%) | 5,707 (272 to 10,982) |
| 10,000 | 50 to 1 | $0.20 | 5,100 (97%) | 121,994 (85,315 to 157,417) | 5,100 (95%) | 38,299 (6,179 to 70,799) |
| 10,000 | 2 to 1 | $0.50 | 1,000 (44%) | 315 (-202 to 947) | **200, longer** (85%, not clear) | -1,517 (-2,370 to -735) |
| 10,000 | 10 to 1 | $0.50 | 5,100 (97%) | 14,787 (9,575 to 19,909) | 5,100 (92%, not clear) | 4,237 (-1,198 to 9,512) |
| 10,000 | 50 to 1 | $0.50 | 5,100 (97%) | 120,464 (83,785 to 155,887) | 5,100 (95%) | 36,829 (4,709 to 69,329) |
| 10,000 | 2 to 1 | $1.00 | 200 (48%) | 192 (-243 to 706) | **200, longer** (88%, not clear) | -3,967 (-4,820 to -3,185) |
| 10,000 | 10 to 1 | $1.00 | 5,100 (89%) | 12,237 (7,025 to 17,359) | 5,100 (70%, not clear) | 1,787 (-3,648 to 7,062) |
| 10,000 | 50 to 1 | $1.00 | 5,100 (96%) | 117,914 (81,235 to 153,337) | 5,100 (95%, not clear) | 34,379 (2,259 to 66,879) |
| 100,000 | 2 to 1 | $0.05 | 5,100 (99%) | 17,829 (10,847 to 25,529) | 5,100 (97%) | 9,083 (552 to 16,907) |
| 100,000 | 10 to 1 | $0.05 | 5,100 (100%) | 173,116 (120,999 to 224,332) | 5,100 (99%) | 66,624 (12,278 to 119,370) |
| 100,000 | 50 to 1 | $0.05 | 5,100 (97%) | 1,229,884 (863,090 to 1,584,117) | 5,100 (95%) | 392,548 (71,347 to 717,548) |
| 100,000 | 2 to 1 | $0.20 | 5,100 (98%) | 17,064 (10,082 to 24,764) | 5,100 (95%, not clear) | 8,348 (-183 to 16,172) |
| 100,000 | 10 to 1 | $0.20 | 5,100 (100%) | 172,351 (120,234 to 223,567) | 5,100 (99%) | 65,889 (11,543 to 118,635) |
| 100,000 | 50 to 1 | $0.20 | 5,100 (97%) | 1,229,119 (862,325 to 1,583,352) | 5,100 (95%) | 391,813 (70,612 to 716,813) |
| 100,000 | 2 to 1 | $0.50 | 5,100 (97%) | 15,534 (8,552 to 23,234) | 5,100 (93%, not clear) | 6,878 (-1,653 to 14,702) |
| 100,000 | 10 to 1 | $0.50 | 5,100 (100%) | 170,821 (118,704 to 222,037) | 5,100 (99%) | 64,419 (10,073 to 117,165) |
| 100,000 | 50 to 1 | $0.50 | 5,100 (97%) | 1,227,589 (860,795 to 1,581,822) | 5,100 (95%) | 390,343 (69,142 to 715,343) |
| 100,000 | 2 to 1 | $1.00 | 5,100 (93%) | 12,984 (6,002 to 20,684) | 5,100 (82%, not clear) | 4,428 (-4,103 to 12,252) |
| 100,000 | 10 to 1 | $1.00 | 5,100 (100%) | 168,271 (116,154 to 219,487) | 5,100 (98%) | 61,969 (7,623 to 114,715) |
| 100,000 | 50 to 1 | $1.00 | 5,100 (97%) | 1,225,039 (858,245 to 1,579,272) | 5,100 (95%) | 387,893 (66,692 to 712,893) |

**5. Share of photos with damage.** People marked 40%. The detector without local labels says 23%, a bias of
-16.6 points (-21.5 to -11.7). With 5,100 labels it says 38% (-2.1 points, -5.5 to 1.7), but only because
misses and false flags cancel at this share. Below, the correction (Rogan-Gladen) is calibrated on one half and tested on the other, 200 times; errors are average percentage points.
Shares other than 40% are made by reweighting photos and assume that hit rates stay the same.

| Labels | True share | Error, raw | Error, corrected | Error, counting the labelled half | Corrected 95% range holds |
| --- | --- | --- | --- | --- | --- |
| 0 | 10% | 8.5 | 12.7 | 30.2 | 96% |
| 0 | 20% | 1.3 | 14.5 | 20.2 | 96% |
| 0 | 40% (as it is) | 16.5 | 14.9 | 4.6 | 96% |
| 0 | 60% | 33.3 | 14.9 | 19.8 | 95% |
| 5,100 | 10% | 12.0 | 5.5 | 30.2 | 90% |
| 5,100 | 20% | 7.3 | 5.5 | 20.2 | 90% |
| 5,100 | 40% (as it is) | 2.3 | 4.8 | 4.6 | 98% |
| 5,100 | 60% | 11.7 | 4.7 | 19.8 | 96% |

- *Null result:* at the actual share the correction is **not** better than the raw count for the 5,100-label model, and no better than counting human labels.
- When the share moves, the correction wins for the 5,100-label model. Without local labels it is too noisy: at low shares it is worse than the raw count. Its range is wide even with 5,100 labels: 27.1 points on average.
- Calibration does not travel. Calibrated on photos from abroad, the correction says 0% of Indian photos have damage (0% to 6%); the truth is 40%.

![Prevalence](figures/5_prevalence.png)

**Data quality.** How often do the labels of two look-alike photos agree on "damage or none"?

| Similarity | Pairs | Agree (95%) | Kappa (95%) |
| --- | --- | --- | --- |
| 0.8 to 1.0 | 33 | 97% (92% to 100%) | 0.94 (0.77 to 1.00) |
| 0.7 to 0.8 | 258 | 87% (81% to 92%) | 0.74 (0.61 to 0.84) |
| 0.6 to 0.7 | 1,330 | 85% (82% to 89%) | 0.71 (0.63 to 0.76) |

The closest pairs nearly always agree. Weaker look-alikes may truly differ, so their lower agreement is not proof of label errors. A plain random split would have put a look-alike of 16% of test photos in the training side; the split used has none at that level.

## Limits
- Delhi, Gurugram and Haryana only; one start model; mAP is not a money outcome.
- The survey is assumed to look like the test set, where 40% of photos show damage. Costs count boxes, all three main types alike.
- 200 half splits overlap, so their coverage figures are descriptive.

## How to run
`python run.py` rebuilds results, figures, documents and the notebook (needs the RoadSense project data; `python run.py docs` needs only `results/`).
`python -m pytest tests` runs the checks. SQL is in `sql/`, code in `src/rslabels/`, the story in `analysis.ipynb`.
