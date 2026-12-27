-- How many scored boxes a photo has, and how concentrated boxes are in few photos (annotated photos only).
WITH per_photo AS (
    SELECT i.split, i.image_id, count(b.class_id) AS n
    FROM images i LEFT JOIN boxes b USING (image_id)
    WHERE i.has_annotation AND i.split IN ('train', 'val', 'test')
    GROUP BY ALL
), ranked AS (
    SELECT *, sum(n) OVER (PARTITION BY split) AS total,
           ntile(10) OVER (PARTITION BY split ORDER BY n DESC, image_id) AS tenth
    FROM per_photo
)
SELECT split, count(*) AS photos,
       avg((n = 0)::INT) AS share_none,
       avg((n = 1)::INT) AS share_one,
       avg((n BETWEEN 2 AND 4)::INT) AS share_2_to_4,
       avg((n >= 5)::INT) AS share_5_plus,
       avg(n) AS mean_boxes, max(n) AS max_boxes,
       sum(n) FILTER (tenth = 1) / any_value(total) AS box_share_of_top_tenth
FROM ranked GROUP BY split ORDER BY split;
