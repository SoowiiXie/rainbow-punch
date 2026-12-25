-- 划船路線：一艘船一天一條，由一個人上傳手錶軌跡。只存路線點，不存原始檔、心率與槳頻。
-- points_json 為 [[緯度, 經度, 距開始秒數], …]；距離、時間與最快 500 公尺由伺服器計算。帳號刪除時路線保留。
CREATE TABLE row_routes (
  id TEXT PRIMARY KEY NOT NULL,
  route_date TEXT NOT NULL CHECK(length(route_date) = 10),
  label TEXT NOT NULL COLLATE NOCASE CHECK(length(label) BETWEEN 1 AND 20),
  started_at TEXT NOT NULL,
  points_json TEXT NOT NULL CHECK(json_valid(points_json)),
  distance_m INTEGER NOT NULL CHECK(distance_m >= 0),
  duration_s INTEGER NOT NULL CHECK(duration_s >= 0),
  best_500_s INTEGER,
  uploaded_by_account_id TEXT REFERENCES accounts(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  UNIQUE(route_date, label)
);
--> statement-breakpoint
CREATE INDEX row_routes_uploader ON row_routes(uploaded_by_account_id);
