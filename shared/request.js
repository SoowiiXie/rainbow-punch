function audit(db, actor, action, target) {
  return sql(db, 'INSERT INTO audit_log(actor, occurred_at, action, target) VALUES (?, ?, ?, ?)', actor, timestamp(), action, target);
}

// Same-origin guard for state-changing requests. Mobile browsers vary:
// some omit Origin on same-origin form posts, some send an http Origin
// behind the https site, and Sec-Fetch-Site may be same-site rather than
// same-origin. Accept same host (any scheme) or same-origin/same-site;
// cross-site is always rejected. The 403 carries origin/sec-fetch-site
// values for diagnosis (no sensitive data).
function requireSameOrigin(request) {
  const origin = request.headers.get('Origin');
  const secFetchSite = request.headers.get('Sec-Fetch-Site');
  let originHost = null;
  try { originHost = origin ? new URL(origin).host : null; } catch { originHost = null; }
  const allowed = secFetchSite !== 'cross-site' && (originHost
    ? originHost === new URL(request.url).host
    : (!secFetchSite || secFetchSite === 'same-origin' || secFetchSite === 'same-site'));
  const clean = value => String(value ?? '無').replace(/[^\x20-\x7e]/g, '').slice(0, 120);
  requireValue(allowed, 403, msg('common.do_from_website_origin_clean_sec', { clean: clean(origin), clean2: clean(secFetchSite) }));
}

async function bodyOf(request, maxLength = 16000) {
  requireSameOrigin(request);
  requireValue(request.headers.get('Content-Type')?.split(';')[0] === 'application/json', 415, msg('common.json_request_required'));
  const raw = await request.text();
  requireValue(raw.length <= maxLength, 413, msg('common.content_too_long'));
  let body;
  try { body = JSON.parse(raw); } catch { throw new RequestError(400, msg('common.invalid_json_format')); }
  requireValue(body && typeof body === 'object' && !Array.isArray(body), 400, msg('common.invalid_data_format'));
  return body;
}

