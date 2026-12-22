# 隊員繳費（財務）

- server.js：feeManageApi、memberFeeApi、feeFinanceApi、feeProofApi、feeCsvExport；收費項目、應繳名單、繳款證明與查帳。
- page.js：本人繳費表單 HTML；public.js：前台選項、預覽、上傳、送出；admin.js / admin-actions.js：收費設定、後台名單、篩選、金額排序及證明調閱。
- /fees、/api/fees、/api/admin/fees/*；D1 fee_items、fee_entries、fee_methods，繳費資料及附件欄位見 drizzle/0021–0023。私人 R2 證明沿用原 bucket，隊員公開端不可回讀舊附件。
- 指定應繳／自願報名、個別金額、實際繳款金額與轉帳末五碼；公開送出必須證明且同項目同隊員重新上傳取代。已登記不等於實收對帳完成；後台需要 finance 權限。
- `/api/fees` 須登入，隊員取自帳號的 member_id，不提供隊員清單、不接受編號；停用隊員只能查看。收費連結只帶項目（`/fees?fee=`），未登入時登入後會回到同一項目。
- `memberFees()`：本人項目查詢，網站、首頁提醒與 LINE Bot 共用；`feeOwed()` 是唯一的待繳判斷。
- `feeSummary()`：隊員首頁的未繳筆數與合計，規則同 `feeOwed()`。
- `feeReminder()`：隊員首頁的待繳提醒，只列啟用中、應繳且未登記、金額大於 0 的本人項目；自願報名不算欠費。
- 未登記變成已登記時，本人會收到站內通知（`feeRegisteredNotice()`）；文字註明登記不代表財務已核對入帳。
- LINE 我的繳費、MCP fee_query / fee_manage 使用受限查詢介面，不傳附件。測試 npm run test:fees。
- 業務規劃：[繳費規劃](../../docs/fee-management-plan.md)；AI 圖片識別尚未實作，不屬本次重構。
