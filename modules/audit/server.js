async function auditPageApi(request, db, method) {
    if (method === 'GET') {
      const before = Number(new URL(request.url).searchParams.get('before') ?? Number.MAX_SAFE_INTEGER);
      requireValue(Number.isSafeInteger(before) && before > 0, 400, msg('audit.invalid_activity_log_page'));
      const rows = (await sql(db, 'SELECT id, actor, occurred_at, action, target, detail FROM audit_log WHERE id < ? ORDER BY id DESC LIMIT 51', before).all()).results;
      return json({ entries: rows.slice(0, 50), next: rows.length > 50 ? rows[49].id : null });
    }
  throw new RequestError(404, msg('common.feature_wasnt_found'));
}
