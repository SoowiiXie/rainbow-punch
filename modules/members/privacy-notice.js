// 個資告知：版本、文字、確認紀錄與註冊限制。文字在 i18n/privacy.json，草案說明與待確認事項見 docs/privacy-notice-draft.md。
//
// 修改告知內容時一定要換新的版本代號，舊版的確認紀錄會保留。小修改（錯字、說法）到此為止，確認過的人自動算看過，不打擾任何人；
// 真的影響隊員的修改，另外在 privacyUpdates 加一筆，只有確認過舊版的人會在首頁待辦看到改了什麼（阿水 2026/12/28）。
// 2026/12/27 換成正式版：依阿水確認的原則（賽務資料與誰還沒繳費全體幹部可看，船次與出席維持只看自己的）整理，未經法律專業審查。試用版 trial-1～6 的內容見 Git 歷史。
// 生效方式：告知內容確認後，把 wrangler.jsonc 的 RP_PRIVACY_NOTICE 設成與這裡相同的版本；不一致（含空白）時視為尚未確認，所有新註冊都關閉。
// RP_REGISTRATION：'invite' 只開放持有效註冊連結（全隊共用）或認領連結（個人）的人；'open' 開放所有人。其他值一律當作 'invite'。
const privacyVersion = '2026-12-28c';
// 要請大家看的修改，新的放最前面。since 為上線時間，最後一次確認早於它、而且沒確認過目前版本的人才會看到；text 直接寫改了什麼。
const privacyUpdates = [
  { since: '2026-12-28T03:40:00.000Z', text: msg('privacy.update_social_staff') },
  { since: '2026-12-28T01:00:00.000Z', text: msg('privacy.update_name_kept') },
  { since: '2026-12-27T16:08:00.000Z', text: msg('privacy.update_feedback_ai') },
];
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

// 本人最後一次確認的時間，以及在那之後要請他看的修改。從沒確認過的人不算「有更新」。
async function privacyState(db, accountId) {
  const { at, latest } = await sql(db, 'SELECT max(acknowledged_at) AS at,max(version=?) AS latest FROM privacy_acknowledgements WHERE account_id=?', privacyVersion, accountId).first();
  const updates = at && !latest ? privacyUpdates.filter(update => update.since > at).map(update => update.text) : [];
  return { acknowledged_at: updates.length ? null : at, updates };
}
async function privacyReminder(db, accountId) {
  const { updates } = await privacyState(db, accountId);
  return updates.length ? { key: 'privacy', title: msg('privacy.update_title'), items: updates, action: { label: msg('privacy.update_view'), url: '/members?part=privacy' } } : null;
}

// /api/me/privacy：本人查看目前版本並確認。updates 為上次確認後改了什麼。尚未生效時不提供草案內容。
async function privacyApi(request, env, method, account) {
  const db = env.DB;
  requireValue(['GET', 'POST'].includes(method), 405, msg('common.action_isnt_available_here'));
  if (!privacyApproved(env)) {
    requireValue(method === 'GET', 409, msg('auth.registration_not_open'));
    return json({ notice: null, acknowledged_at: null, updates: [] });
  }
  if (method === 'POST') {
    const body = await bodyOf(request);
    requirePrivacyVersion(body.version);
    await db.batch([privacyWrite(db, account.id, requestLanguage(request), timestamp(), actorGuard, actorBindings(account)), auditAfterWrite(db, account, ['privacy.acknowledged'], privacyVersion)]);
  }
  return json({ notice: privacyNotice(), ...await privacyState(db, account.id) });
}
