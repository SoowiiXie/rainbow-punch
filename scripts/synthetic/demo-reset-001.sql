-- 把展示隊員 syn-member-001（模擬阿海）還原成 Demo 起始狀態：待確認賽事 2、未繳 NT$ 600、出席率 80.0%（8／10 日）。
-- 只動這一個合成隊員在首頁展示資料（編號 9xx）的意願、報名、應收與未讀通知；不動真人、其他合成隊員、出席、船次、公告與設定。
-- 可重複執行。使用方式見 docs/archive/v2-demo-flow.md。
DELETE FROM practice_intentions WHERE member_id='ffff2026-0006-4000-8001-000000000001' AND practice_day_id GLOB 'ffff2026-0006-4000-8011-0000000009*';
INSERT INTO practice_intentions (practice_day_id,member_id,response,note,responded_at,updated_at,updated_by_account_id) SELECT 'ffff2026-0006-4000-8011-000000000'||json_extract(value,'$[0]'),'ffff2026-0006-4000-8001-000000000001',json_extract(value,'$[1]'),'','2026-12-23T06:00:00.000Z','2026-12-23T06:00:00.000Z','ffff2026-0006-4000-8002-000000000001' FROM json_each('[["907","yes"],["908","no"],["909","yes"],["910","maybe"],["913","yes"]]');
DELETE FROM race_entries WHERE member_id='ffff2026-0006-4000-8001-000000000001' AND race_id IN ('ffff2026-0006-4000-8003-000000000905','ffff2026-0006-4000-8003-000000000906');
DELETE FROM activity_order_lines WHERE member_id='ffff2026-0006-4000-8001-000000000001' AND activity_id='ffff2026-0006-4000-8013-000000000907';
DELETE FROM activity_registration_changes WHERE member_id='ffff2026-0006-4000-8001-000000000001' AND activity_id GLOB 'ffff2026-0006-4000-8013-00000000090[3-7]';
DELETE FROM activity_registrations WHERE member_id='ffff2026-0006-4000-8001-000000000001' AND activity_id GLOB 'ffff2026-0006-4000-8013-00000000090[3-7]';
DELETE FROM fee_entries WHERE member_id='ffff2026-0006-4000-8001-000000000001' AND fee_id GLOB 'ffff2026-0006-4000-8005-00000000090[3-57]' AND paid_at IS NULL;
INSERT INTO fee_entries (fee_id,member_id,amount_override,created_at,updated_at) VALUES ('ffff2026-0006-4000-8005-000000000910','ffff2026-0006-4000-8001-000000000001',600,'2026-12-23T06:00:00.000Z','2026-12-23T06:00:00.000Z') ON CONFLICT(fee_id,member_id) DO UPDATE SET amount_override=600,version=version+1 WHERE paid_at IS NULL;
DELETE FROM fee_entry_changes WHERE member_id='ffff2026-0006-4000-8001-000000000001' AND fee_id GLOB 'ffff2026-0006-4000-8005-0000000009*' AND actor_account_id IS NOT NULL;
UPDATE notifications SET read_at=NULL WHERE account_id='ffff2026-0006-4000-8002-000000000001' AND event_key IN ('synthetic:home:3','synthetic:home:4','synthetic:home:5');
