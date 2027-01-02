-- 已停用的競選公告與設定；現行 viewer_scope 公告保留。
DELETE FROM notices WHERE audience='campaign';
ALTER TABLE notices DROP COLUMN audience;
DELETE FROM site_settings WHERE key IN ('home_theme','dispatch.namesPublic');
-- 0012 已將賽務備註移入 member_profiles。
ALTER TABLE dispatch_members DROP COLUMN notes;
ALTER TABLE match_people DROP COLUMN reset_on;
-- 舊品牌素材網址改為現行網址；不影響 1.0 展示站。
UPDATE account_line_logins SET line_picture='/brand/'||substr(line_picture,11) WHERE line_picture LIKE '/campaign/%';
-- 退役功能的稽核事件，不動現行功能的紀錄。
DELETE FROM audit_log WHERE action IN ('race_field.created','race_field.updated','race_field.deleted','race_field_value.updated','race_link.created','race_link.revoked','race_entry.processed','race_supplements.purged','theme.updated');
