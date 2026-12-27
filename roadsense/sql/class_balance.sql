-- Boxes and photos per split and damage code, with each code's share of the split's boxes.
-- Codes outside D00, D10, D20 and D40 were not trained or scored; they are kept here as label oddities.
WITH counted AS (
    SELECT i.split, b.raw_class AS code, b.class_id IS NOT NULL AS scored,
           count(*) AS boxes, count(DISTINCT b.image_id) AS photos
    FROM boxes b JOIN images i USING (image_id)
    GROUP BY ALL
)
SELECT split, code, scored, boxes, photos,
       round(boxes / sum(boxes) OVER (PARTITION BY split), 4) AS share_of_split,
       rank() OVER (PARTITION BY split ORDER BY boxes DESC) AS rank_in_split
FROM counted
ORDER BY split, boxes DESC, code;
