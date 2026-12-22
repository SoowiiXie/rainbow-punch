// 只附加在展示版建置結果；正式站建置不包含此檔。
const demoWorker = {
  fetch(request, env) {
    const { RP_MCP_RELAY_URL, RP_MCP_RELAY_PRIVATE_KEY, ...rest } = env; // 展示版永不轉送到其他站
    return baseWorker.fetch(request, { ...rest, ATTACHMENTS: demoBucket(env.DB, env.ATTACHMENTS) });
  },
};

// 沒有 R2 時的展示用附件儲存：合成附件隨程式提供，訪客上傳存入 D1 的 demo_objects
// （seed 建立，重設展示資料時清空）。有綁定 R2 時上傳走 R2，合成附件仍由內建資料提供。
const demoUploadLimit = 1.5 * 1024 * 1024;
function demoBucket(db, real) {
  const bundled = {
    async get(key) {
      const stored = real ? await real.get(key) : null;
      if (stored) return stored;
      const row = await db.prepare('SELECT body FROM demo_objects WHERE key=?').bind(key).first();
      if (row) return { body: new Uint8Array(row.body) };
      if (!Object.hasOwn(demoObjects, key)) return null;
      return { body: Uint8Array.from(atob(demoObjects[key].base64), char => char.charCodeAt(0)) };
    },
    async put(key, bytes) {
      requireValue(bytes.length <= demoUploadLimit, 413, '展示版單一檔案上限 1.5MB。');
      await db.prepare('INSERT OR REPLACE INTO demo_objects(key,body) VALUES (?,?)').bind(key, bytes).run();
    },
    async delete(key) { await db.prepare('DELETE FROM demo_objects WHERE key=?').bind(key).run(); },
  };
  return real ? { get: bundled.get, put: real.put.bind(real), delete: real.delete.bind(real) } : bundled;
}

export default demoWorker;
