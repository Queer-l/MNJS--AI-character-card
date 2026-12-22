const MAX_BYTES = 8 * 1024 * 1024;

function imageRequest({ url, key, params, reference }, timeout, saveImage) {
  const controller = new AbortController();
  let reason = '绘图已取消';
  const timer = setTimeout(() => {
    reason = '绘图超时，请检查画廊和服务商记录后再重试';
    controller.abort();
  }, timeout);
  async function run() {
    try {
      const headers = { Authorization: 'Bearer ' + key };
      let body;
      if (reference) {
        body = new FormData();
        for (const [name, value] of Object.entries(params)) body.set(name, String(value));
        body.set('image', new Blob([Buffer.from(reference, 'base64')], { type: 'image/jpeg' }), 'reference.jpg');
      } else {
        headers['Content-Type'] = 'application/json';
        body = JSON.stringify(params);
      }
      const response = await fetch(url, { method: 'POST', headers, body, signal: controller.signal, redirect: 'error' });
      if (!response.ok) {
        await response.body?.cancel();
        throw new Error('绘图请求失败 (HTTP ' + response.status + ')，请检查地址、密钥、模型权限与额度');
      }
      const chunks = [];
      let length = 0;
      for await (const chunk of response.body) {
        length += chunk.length;
        if (length > MAX_BYTES * 1.5) throw new Error('绘图响应过大，请降低尺寸或质量');
        chunks.push(chunk);
      }
      const raw = JSON.parse(Buffer.concat(chunks).toString('utf8')).data?.[0]?.b64_json;
      if (typeof raw !== 'string') throw new Error('绘图接口未返回 b64_json 图片');
      const bytes = Buffer.from(raw, 'base64');
      if (controller.signal.aborted) throw new Error(reason);
      return saveImage({ name: 'AI 绘图', bytes: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) });
    } catch (error) {
      if (controller.signal.aborted) throw new Error(reason);
      if (error instanceof SyntaxError) throw new Error('绘图接口响应不是有效 JSON');
      if (error instanceof TypeError) throw new Error('无法连接绘图接口，请检查接口地址与网络');
      throw error;
    } finally { clearTimeout(timer); }
  }
  return { result: run(), cancel: () => controller.abort() };
}
module.exports = { imageRequest };
