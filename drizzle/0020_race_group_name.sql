-- R3: fixed shared personal data; only the group is race-specific.
-- Keep all legacy definitions and values intact for review.
ALTER TABLE race_events ADD COLUMN groups_json TEXT NOT NULL
  DEFAULT '["公開組","混合組","女子組"]';
ALTER TABLE race_entries ADD COLUMN group_name TEXT;

UPDATE race_events
SET groups_json=COALESCE((
  SELECT f.options FROM race_fields f
  WHERE f.race_id=race_events.id AND f.profile_source IS NULL
    AND f.label IN ('參賽組別','組別','船別') AND f.field_type='select'
    AND CASE WHEN json_valid(f.options) THEN json_type(f.options)='array' ELSE 0 END
  ORDER BY CASE f.label WHEN '參賽組別' THEN 0 WHEN '組別' THEN 1 ELSE 2 END,
    f.updated_at DESC,f.id DESC LIMIT 1
),groups_json);

UPDATE race_entries SET group_name=(
  SELECT v.value FROM race_field_values v JOIN race_fields f ON f.id=v.field_id
  WHERE v.entry_id=race_entries.id AND f.race_id=race_entries.race_id
    AND f.profile_source IS NULL AND f.label IN ('參賽組別','組別','船別')
    AND trim(v.value)<>''
  ORDER BY CASE f.label WHEN '參賽組別' THEN 0 WHEN '組別' THEN 1 ELSE 2 END,
    v.updated_at DESC,v.id DESC LIMIT 1
);
