// Stateless Esplora relay (mempool.space, then blockstream.info), used only when both are busy
// straight from the browser. The path is sent in the POST body and never logged, cached or stored.
import { json, upstream } from './_util.js';
import { guard, readJson } from './_guard.js';
import { validBtcPath } from './_validate.js';
export const config = { runtime: 'edge' };
const UP = ['https://mempool.space/api', 'https://blockstream.info/api'];
export default async function handler(req) {
  const blocked = guard(req, 'btc', 120);
  if (blocked) return blocked;
  const { body, error, status } = await readJson(req);
  if (error) return json({ error }, status);
  const path = body && body.path;
  if (!validBtcPath(path)) return json({ error: 'not allowed' }, 400);
  for (const base of UP) {
    try {
      const r = await upstream(base + path, { method: 'GET' });
      if (r.ok) return json(await r.json());
    } catch {}
  }
  return json({ error: 'busy' }, 503);
}
