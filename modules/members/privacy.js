// 需依個資告知與賽事需求才收的項目（2026/12/22、12/23）：定案前一律 false，隊員可自行先填，但不催收、缺了也不擋報名。
// 定案後把對應項目改為 true，報名檢查、提醒、缺件與頁面說明會一起生效。伺服器與隊員頁面共用。
const raceCollects = { national_id: false, address: false, id_front: false, id_back: false };
