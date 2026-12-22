// 只附加在展示版建置結果；正式站建置不包含此檔。
const demoWorker = {
  fetch(request, env) {
    const { RP_MCP_RELAY_URL, RP_MCP_RELAY_PRIVATE_KEY, ...rest } = env; // 展示版永不轉送到其他站
    return baseWorker.fetch(request, { ...rest, ATTACHMENTS: demoBucket(env.ATTACHMENTS) });
  },
};

// 合成附件隨程式提供；有 R2 時上傳照常使用 R2，沒有時明確回報未啟用。
function demoBucket(real) {
  const disabled = () => { throw new RequestError(503, '展示版未啟用檔案上傳。'); };
  return {
    async get(key) {
      const stored = real ? await real.get(key) : null;
      if (stored || !Object.hasOwn(demoObjects, key)) return stored;
      return { body: Uint8Array.from(atob(demoObjects[key].base64), char => char.charCodeAt(0)) };
    },
    async put(...args) { return real ? real.put(...args) : disabled(); },
    async delete(key) { if (real) await real.delete(key); },
  };
}

export default demoWorker;
