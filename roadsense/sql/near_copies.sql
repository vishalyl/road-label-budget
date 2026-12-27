-- Look-alike photo pairs (edge-map similarity) inside and across the splits that were used.
-- A cross-split pair above 0.5 between train/val and test would be leakage.
WITH banded AS (
    SELECT least(x.split, y.split) AS split_a, greatest(x.split, y.split) AS split_b, p.score
    FROM pairs p JOIN images x ON x.image_id = p.a JOIN images y ON y.image_id = p.b
)
SELECT split_a, split_b,
       count(*) FILTER (score >= 0.6) AS pairs_060_plus,
       count(*) FILTER (score >= 0.5 AND score < 0.6) AS pairs_050_to_060,
       count(*) FILTER (score >= 0.45 AND score < 0.5) AS pairs_045_to_050
FROM banded GROUP BY ALL ORDER BY pairs_060_plus DESC, split_a, split_b;
