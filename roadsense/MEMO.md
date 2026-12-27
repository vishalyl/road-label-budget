# Memo: how many local photos should we pay to have labelled?

**To:** head of road maintenance. *All prices are assumptions; please replace them with your own.*

**Recommendation.** Do not order 5,100 labels yet. First label 200 photos and train longer on them; then decide by survey size.
- **About 1,000 photos to survey:** stop at 200 labels, trained longer. It was the cheapest option at these prices.
- **About 10,000 photos:** the 5,100-label package (with its longer training, one run) was cheapest of the five label budgets. Against 200 labels trained longer its advantage is not clear.
- **Above 5,100 labels:** nobody has tested that.

**Evidence** (at $0.50 a label, $1 a false alarm, $10 a miss; this cost model was added after our analysis plan, so treat it as exploratory).
- Over 10,000 photos the 5,100-label package costs $14,787 less than buying *no* labels (likely range 9,575 to 19,909).
- Compared with 200 labels trained longer, it costs $4,237 less, but the likely range runs from -1,198 to 9,512: it could cost more.
- Over 1,000 photos, 200 labels trained longer cost $429 less than 1,000 labels (likely range 30 to 896).
- If a miss costs no more than a false alarm, a detector without local labels is not worth switching on.

**Risks.**
- Models with more labels also trained longer. We cannot separate the two.
- The 5,100-label model and the longer-trained 200-label model were each trained only once, the second on a lucky draw of photos. The detector still misses most damage, so it supports inspectors and does not replace them.
- Do not report the detector's raw count as "share of roads damaged". Without local labels it said 23% where people found 40%. Count a labelled sample instead.

**Next step.** Before paying for 5,100 labels, train the 200-label and 1,000-label models for as long as the 5,100-label one, three times each.
Each run takes about 7 minutes of computing and the comparison shows whether labels or training time did the work.
