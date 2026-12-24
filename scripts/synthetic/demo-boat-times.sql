-- 2026/12/25 隊長 Demo：替 12/26 模擬甲船補上集合 06:40、暖身 06:45 與帶暖身的人（草稿與已公布的快照一起改，內容相同，不會顯示「有未公布的修改」）。
-- 只動合成船次 1；可重複執行，不通知任何人，不改座位、體重與版本。之後重跑 home-demo 的新環境已內含這些資料。
UPDATE dispatch_publications SET data=json_set(data,'$.boat.gatherAt','06:40','$.boat.warmupAt','06:45','$.boat.warmup',json_extract(data,'$.boat.coach')) WHERE id=(SELECT snapshot_id FROM dispatch_boats WHERE id='ffff2026-0006-4000-8007-000000000001');
UPDATE dispatch_boats SET details=json_set(details,'$.gatherAt','06:40','$.warmupAt','06:45','$.warmup',json_extract(details,'$.coach')) WHERE id='ffff2026-0006-4000-8007-000000000001';
SELECT json_extract(details,'$.gatherAt') AS gather,json_extract(details,'$.warmupAt') AS warmup_at,json_extract(details,'$.warmup') AS warmup FROM dispatch_boats WHERE id='ffff2026-0006-4000-8007-000000000001';
