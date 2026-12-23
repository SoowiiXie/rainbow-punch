// R1: member-owned photos in private R2. D1 stores metadata only.
// A race officer can access a photo only through an assigned race with
// that member currently enrolled; the super-only member route does not
// depend on any race. Object keys and audit details contain no filenames.
const raceAttachmentMaxSize = 5 * 1024 * 1024;
const raceAttachmentTypes = {
  'image/jpeg': { extension: 'jpg', magic: [0xFF, 0xD8, 0xFF] },
  'image/png': { extension: 'png', magic: [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A] },
  'application/pdf': { extension: 'pdf', magic: [0x25, 0x50, 0x44, 0x46, 0x2D] }, // %PDF-
};
const raceAttachmentColumns = 'a.id,a.member_id,a.object_key,a.filename,a.content_type,' +
  'a.size,a.status,a.uploaded_by,a.created_at,a.updated_at,a.deleted_at';

function requireAttachmentBucket(env) {
  requireValue(env?.ATTACHMENTS && typeof env.ATTACHMENTS.put === 'function' &&
    typeof env.ATTACHMENTS.get === 'function' && typeof env.ATTACHMENTS.delete === 'function',
    503, msg('members.race_photo_storage_isnt_set_up'));
  return env.ATTACHMENTS;
}


function attachmentAudit(db, actor, action, raceId, attachment) {
  return sql(db, 'INSERT INTO audit_log(actor,occurred_at,action,target,detail) VALUES (?,?,?,?,?)',
    actor, timestamp(), action, raceId, JSON.stringify({ attachment_id: attachment.id,
      size: attachment.size, content_type: attachment.content_type }));
}

function attachmentView(row) {
  const { object_key, member_id, ...view } = row;
  return { ...view, field_id: null };
}

// 參賽照片與活動封面共用；label、types 決定提示文字與接受的格式。
async function validatedAttachmentUpload(request, { label = msg('members.race_photo'), types = raceAttachmentTypes } = {}) {
  requireSameOrigin(request);
  requireValue(request.headers.get('Content-Type')?.split(';')[0] === 'multipart/form-data',
    415, msg('members.multipart_upload_required'));
  let form;
  try { form = await request.formData(); } catch { throw new RequestError(400, msg('common.invalid_upload_format')); }
  const file = form.get('file');
  requireValue(file && typeof file.arrayBuffer === 'function' && typeof file.size === 'number',
    400, msg('members.choose_file_label', { label }));
  const type = Object.hasOwn(types, file.type) && types[file.type];
  requireValue(type, 400, types === raceAttachmentTypes ? msg('members.label_only_jpg_png_pdf_files', { label }) : msg('members.label_only_jpg_png_files_accepted', { label }));
  requireValue(file.size >= 1 && file.size <= raceAttachmentMaxSize, 413, msg('members.label_must_5_mb_smaller', { label }));
  const bytes = new Uint8Array(await file.arrayBuffer());
  requireValue(bytes.length === file.size && bytes.length <= raceAttachmentMaxSize,
    413, msg('members.label_must_5_mb_smaller', { label }));
  requireValue(type.magic.every((byte, index) => bytes[index] === byte),
    400, msg('members.label_content_doesnt_match_file_type', { label }));
  // Uploads are always the member's shared photo; no field assignment.
  const rawName = typeof file.name === 'string' ? file.name.split(/[\\/]/).pop() : '';
  const filename = rawName.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 200) ||
    'attachment.' + type.extension;
  return { bytes, filename, contentType: file.type, extension: type.extension };
}

async function storeRaceAttachment(env, db, raceId, entry, upload, actor) {
  const bucket = requireAttachmentBucket(env);
  const id = crypto.randomUUID();
  const objectKey = 'race-attachments/members/' + id + '.' + upload.extension;
  const now = timestamp();
  const attachment = { id, member_id: entry.member_id, object_key: objectKey,
    filename: upload.filename, content_type: upload.contentType, size: upload.bytes.length,
    status: 'active', uploaded_by: actor, created_at: now, updated_at: now, deleted_at: null };
  const replaced = (await sql(db, 'SELECT ' + raceAttachmentColumns +
    " FROM member_race_attachments a WHERE a.member_id=? AND a.status='active'", entry.member_id).all()).results;
  await bucket.put(objectKey, upload.bytes, { httpMetadata: { contentType: upload.contentType } });
  try {
    // Retire only the rows observed above. The partial unique index rejects
    // overlapping uploads instead of silently leaving two active photos.
    await db.batch([
      ...replaced.flatMap(old => [
        sql(db, "UPDATE member_race_attachments SET status='deleted',deleted_at=?,updated_at=? " +
          "WHERE id=? AND status='active'", now, now, old.id),
        attachmentAudit(db, actor, 'race_attachment.deleted', raceId, old),
      ]),
      sql(db, 'INSERT INTO member_race_attachments (id,member_id,object_key,filename,content_type,' +
        'size,status,uploaded_by,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
        id, entry.member_id, objectKey, upload.filename, upload.contentType,
        upload.bytes.length, 'active', actor, now, now),
      attachmentAudit(db, actor, 'race_attachment.uploaded', raceId, attachment),
    ]);
  } catch (error) {
    try { await bucket.delete(objectKey); } catch { /* orphan cleanup is in the launch checklist */ }
    throw error;
  }
  for (const old of replaced) {
    try { await bucket.delete(old.object_key); } catch { /* orphan cleanup is in the launch checklist */ }
  }
  return attachment;
}

async function raceAttachmentRow(db, attachmentId) {
  return sql(db, 'SELECT ' + raceAttachmentColumns + ' FROM member_race_attachments a WHERE a.id=?',
    attachmentId).first();
}

async function downloadRaceAttachment(env, attachment, inline = false) {
  const bucket = requireAttachmentBucket(env);
  requireValue(attachment.status === 'active', 404, msg('common.race_photo_not_found'));
  const object = await bucket.get(attachment.object_key);
  requireValue(object, 404, msg('members.race_photo_file_not_found'));
  return new Response(object.body, { headers: { ...privateHeaders,
    'Content-Type': attachment.content_type, 'Content-Length': String(attachment.size),
    'Content-Security-Policy': 'sandbox',
    // Inline only for images so thumbnails and click-to-view render in the
    // browser; PDFs and plain downloads keep attachment disposition.
    'Content-Disposition': (inline && attachment.content_type.startsWith('image/')
      ? 'inline' : 'attachment') + "; filename*=UTF-8''" + encodeURIComponent(attachment.filename) } });
}

// Soft-delete first so access is revoked immediately, then remove the R2
// object. If object removal fails the row stays deleted (undownloadable)
// and the orphan is reported for manual cleanup.
async function deleteRaceAttachment(env, db, attachment, actor, auditTarget) {
  const bucket = requireAttachmentBucket(env);
  requireValue(attachment.status === 'active', 404, msg('common.race_photo_not_found'));
  const now = timestamp();
  const results = await db.batch([
    sql(db, "UPDATE member_race_attachments SET status='deleted',deleted_at=?,updated_at=? " +
      "WHERE id=? AND status='active'", now, now, attachment.id),
    attachmentAudit(db, actor, 'race_attachment.deleted', auditTarget, attachment),
  ]);
  requireValue(results[0].meta.changes === 1, 409, msg('common.race_photo_has_been_deleted'));
  let objectDeleted = true;
  try { await bucket.delete(attachment.object_key); } catch { objectDeleted = false; }
  return { ok: true, object_deleted: objectDeleted };
}

// Admin attachment API: assigned officers and super admins, same gate as
// entries/links. List/upload are per entry; download/delete per attachment.
