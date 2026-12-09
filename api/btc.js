// Stateless Esplora relay (mempool.space, then blockstream.info), used only when both are busy
// straight from the browser. The path is sent in the POST body and never logged, cached or stored.
import { json, upstream } from './_util.js';
export const config = { runtime: 'edge' };
const UP = ['https://mempool.space/api', 'https://blockstream.info/api'];
const OK = /^(\/address\/[A-Za-z0-9]{20,100}(\/txs\/chain(\/[0-9a-f]{64})?)?|\/scripthash\/[0-9a-f]{64})$/;
export default async function handler(req) {
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  let path;
  try { ({ path } = await req.json()); } catch { return json({ error: 'bad json' }, 400); }
  if (typeof path !== 'string' || !OK.test(path)) return json({ error: 'not allowed' }, 400);
  for (const base of UP) {
    try {
      const r = await upstream(base + path, { method: 'GET' });
      if (r.ok) return json(await r.json());
    } catch {}
  }
  return json({ error: 'busy' }, 503);
}
