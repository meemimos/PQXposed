// Stateless JSON-RPC relay, used only when the public RPCs are busy.
// The address travels in the POST body, is forwarded once and is never logged, cached or stored.
import { json, upstream } from './_util.js';
import { guard, readJson } from './_guard.js';
import { validRpc } from './_validate.js';
export const config = { runtime: 'edge' };
const UP = {
  // Optional private endpoints (e.g. Helius, Alchemy) set in Vercel env vars; public ones otherwise.
  sol: () => [process.env.SOL_RPC_URL, 'https://solana-rpc.publicnode.com', 'https://api.mainnet-beta.solana.com'].filter(Boolean),
  eth: () => [process.env.ETH_RPC_URL, 'https://ethereum-rpc.publicnode.com', 'https://eth.llamarpc.com'].filter(Boolean),
};
export default async function handler(req) {
  const blocked = guard(req, 'rpc', 120);
  if (blocked) return blocked;
  const c = new URL(req.url).searchParams.get('c');
  const { body, error, status } = await readJson(req);
  if (error) return json({ error }, status);
  if (!Object.hasOwn(UP, c) || !validRpc(c, body)) return json({ error: 'not allowed' }, 400);
  const payload = JSON.stringify({ jsonrpc: '2.0', id: 1, method: body.method, params: body.params });
  for (const u of UP[c]()) {
    try {
      const r = await upstream(u, { method: 'POST', body: payload });
      if (r.ok) return json(await r.json());
    } catch {}
  }
  return json({ error: 'busy' }, 503);
}
