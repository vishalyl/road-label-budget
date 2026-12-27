-- Exploratory (not in the plan): how many photos in the paid-for training pool are repeats of a place
-- already in it? One photo per look-alike group is enough to see each place once.
WITH pool AS (
    SELECT image_id, group_id, row_number() OVER (PARTITION BY group_id ORDER BY image_id) AS nth
    FROM images WHERE split = 'train'
)
SELECT count(*) AS photos, count(DISTINCT group_id) AS places,
       avg((nth > 1)::INT) AS repeat_share FROM pool;
