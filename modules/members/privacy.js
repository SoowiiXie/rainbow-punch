// 報名賽事才必填的項目；註冊時一律選填。隊長的規則：要參加比賽，個人資料要全部填完才能送出（阿水 2026/12/27 確認開啟）。
// 改成 false 就不催收、缺了也不擋報名；報名檢查、提醒、缺件與頁面說明一起生效。伺服器與隊員頁面共用。
const raceCollects = { national_id: true, address: true, id_front: true, id_back: true };
