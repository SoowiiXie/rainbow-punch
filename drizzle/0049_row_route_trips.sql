-- 划船路線：同一天同船名可以有多趟（二刷），時間重疊才算同一趟，由程式在同一交易內檢查。
-- 取消 0048 對日期加船名的唯一限制須重建資料表，既有路線保留。ended_at 供判斷重疊；boat_id 為自動對應的船次，可為空。
CREATE TABLE row_routes_next (
  id TEXT PRIMARY KEY NOT NULL,
  route_date TEXT NOT NULL CHECK(length(route_date) = 10),
  label TEXT NOT NULL COLLATE NOCASE CHECK(length(label) BETWEEN 1 AND 20),
  started_at TEXT NOT NULL,
  ended_at TEXT NOT NULL,
  points_json TEXT NOT NULL CHECK(json_valid(points_json)),
  distance_m INTEGER NOT NULL CHECK(distance_m >= 0),
  duration_s INTEGER NOT NULL CHECK(duration_s >= 0),
  best_500_s INTEGER,
  boat_id TEXT REFERENCES dispatch_boats(id) ON DELETE SET NULL,
  uploaded_by_account_id TEXT REFERENCES accounts(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  CHECK(started_at < ended_at)
);
--> statement-breakpoint
INSERT INTO row_routes_next (id,route_date,label,started_at,ended_at,points_json,distance_m,duration_s,best_500_s,uploaded_by_account_id,created_at)
SELECT id,route_date,label,started_at,strftime('%Y-%m-%dT%H:%M:%fZ',started_at,'+'||json_extract(points_json,'$[#-1][2]')||' seconds'),points_json,distance_m,duration_s,best_500_s,uploaded_by_account_id,created_at FROM row_routes;
--> statement-breakpoint
DROP TABLE row_routes;
--> statement-breakpoint
ALTER TABLE row_routes_next RENAME TO row_routes;
--> statement-breakpoint
CREATE INDEX row_routes_day ON row_routes(route_date, label);
--> statement-breakpoint
CREATE INDEX row_routes_boat ON row_routes(boat_id);
--> statement-breakpoint
CREATE INDEX row_routes_uploader ON row_routes(uploaded_by_account_id);
