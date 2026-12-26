// 個資告知：版本、文字、確認紀錄與註冊限制。文字在 i18n/privacy.json，草案說明與待確認事項見 docs/privacy-notice-draft.md。
//
// 修改告知內容時一定要換新的版本代號，舊版的確認紀錄會保留，隊員需要重新確認。
// 2026/12/23 阿水決定以試用版開放註冊，12/25 改為要有連結（RP_REGISTRATION=invite）；同月 25 日換 trial-2：暱稱、槳側與體重改為全隊看得到；同日再換 trial-3：補上 Grinder 與划船路線，trial-4：補上意見信箱；12/26 換 trial-5：統一體重公開範圍文字（暱稱、槳側與體重全隊看得到，隊長與阿水確認）；12/27 換 trial-6：納入阿水 12/26 確認的全體幹部可查看賽務資料、未續約保留資料、意見信箱為聯絡窗口與 365 天保留。正式版待與隊長確認後換新版本。
// 生效方式：告知內容確認後，把 wrangler.jsonc 的 RP_PRIVACY_NOTICE 設成與這裡相同的版本；不一致（含空白）時視為尚未確認，所有新註冊都關閉。
// RP_REGISTRATION：'invite' 只開放持有效註冊連結（全隊共用）或認領連結（個人）的人；'open' 開放所有人。其他值一律當作 'invite'。
const privacyVersion = '2026-12-trial-6';
const privacyApproved = env => env.RP_PRIVACY_NOTICE === privacyVersion;
const registrationAllowed = (env, link) => privacyApproved(env) && Boolean(link || env.RP_REGISTRATION === 'open');

const privacyNotice = () => ({ version: privacyVersion, sections: [
  [msg('privacy.purpose_title'), msg('privacy.purpose')],
  [msg('privacy.items_title'), msg('privacy.items')],
  [msg('privacy.access_title'), msg('privacy.access')],
  [msg('privacy.weight_title'), msg('privacy.weight')],
  [msg('privacy.card_title'), msg('privacy.card')],
  [msg('privacy.routes_title'), msg('privacy.routes')],
  [msg('privacy.feedback_title'), msg('privacy.feedback')],
  [msg('privacy.emergency_title'), msg('privacy.emergency')],
  [msg('privacy.race_title'), msg('privacy.race')],
  [msg('privacy.files_title'), msg('privacy.files')],
  [msg('privacy.retention_title'), msg('privacy.retention')],
  [msg('privacy.line_title'), msg('privacy.line')],
  [msg('privacy.cloud_title'), msg('privacy.cloud')],
  [msg('privacy.rights_title'), msg('privacy.rights')],
  [msg('privacy.changes_title'), msg('privacy.changes')],
].map(([title, body]) => ({ title, body })) });

// 送出的版本必須是目前版本，避免以舊頁面確認了沒看過的內容。
const requirePrivacyVersion = version => requireValue(version === privacyVersion, 400, msg('auth.privacy_notice_must_be_confirmed'));
const privacyWrite = (db, accountId, language, now, condition, bindings) => sql(db, 'INSERT INTO privacy_acknowledgements (account_id,version,language,acknowledged_at) SELECT ?,?,?,? WHERE ' + condition + ' ON CONFLICT DO NOTHING',
  accountId, privacyVersion, language, now, ...bindings);

// /api/me/privacy：本人查看目前版本並確認。尚未生效時不提供草案內容。
async function privacyApi(request, env, method, account) {
  const db = env.DB;
  requireValue(['GET', 'POST'].includes(method), 405, msg('common.action_isnt_available_here'));
  if (!privacyApproved(env)) {
    requireValue(method === 'GET', 409, msg('auth.registration_not_open'));
    return json({ notice: null, acknowledged_at: null });
  }
  if (method === 'POST') {
    const body = await bodyOf(request);
    requirePrivacyVersion(body.version);
    await db.batch([privacyWrite(db, account.id, requestLanguage(request), timestamp(), actorGuard, actorBindings(account)), auditAfterWrite(db, account, ['privacy.acknowledged'], privacyVersion)]);
  }
  const row = await sql(db, 'SELECT acknowledged_at FROM privacy_acknowledgements WHERE account_id=? AND version=?', account.id, privacyVersion).first();
  return json({ notice: privacyNotice(), acknowledged_at: row?.acknowledged_at ?? null });
}
