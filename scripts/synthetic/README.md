# 合成測試隊員

供 2.0 公測與發表會使用。**尚未寫入正式資料庫。**

```sh
SYNTHETIC_PASSWORD='自訂測試密碼' node scripts/synthetic/members.mjs seed --registered 80 --unregistered 20 > /tmp/seed.sql
npx wrangler d1 execute DB --local --file /tmp/seed.sql
node scripts/synthetic/members.mjs cleanup > /tmp/cleanup.sql
npx wrangler d1 execute DB --local --file /tmp/cleanup.sql
```

- 寫入正式站把 `--local` 改為 `--remote`，執行前須站主同意。產生的 SQL 含密碼雜湊，不要提交。
- 識別：ID 前綴 `synthetic-`、帳號 `syn-member-NNN`、姓名以「【模擬】」開頭、LINE ID `SYNTHETIC-UNNN`（真實 LINE ID 不含此格式）。頭像用站內圖示，不呼叫 LINE。證號刻意使用檢查碼不成立的號碼。
- 合成隊員會出現在公開繳費頁的隊員選單、LINE Bot 查詢與幹部畫面，並占用流水號；清除後若期間已新增真實隊員，流水號會留空號，不重編。
- 清除只刪合成列。合成隊員有繳費或參賽照片時清除會因外鍵失敗；排船座位、發布快照及操作紀錄內的合成內容不在清除範圍。
- 重複 seed 會因主鍵衝突失敗，須先清除。
