// Pre-built leaderboard: computed at the edge at most every 15 minutes and shared by every visitor.
// Only public whale addresses from data.js are looked up here. No visitor data is involved.
import { assess } from '../assess.js';
import { WHALES } from '../data.js';
import { json } from './_util.js';
import { setDataBase } from '../p2pk.js';
export const config = { runtime: 'edge' };
export default async function handler(req) {
  if (req?.url) setDataBase(new URL(req.url).origin); // known-keys shards are static files on this deployment
  const rows = [];
  for (let i = 0; i < WHALES.length; i += 3) {
    rows.push(...await Promise.all(WHALES.slice(i, i + 3).map(async w => {
      const r = await assess(w.addr);
      return { a: w.addr, name: w.name, chain: r.chain || w.chain, bal: r.bal, exposed: r.exposed, contract: !!r.contract, keyIn: !!r.keyIn, live: !!r.live, pk: r.p2pk ? { h: r.p2pk.h, t: r.p2pk.t } : null,
        r: r.r ? { st: r.r.st, type: r.r.type } : null, err: r.err || (r.live ? null : r.fail || 'Lookup failed') };
    })));
  }
  const ok = rows.filter(r => !r.err).length;
  if (ok < rows.length / 2) return json({ error: 'busy' }, 503);
  // Don't cache a board with failed or unknown rows, so a passing outage isn't served for 15 minutes.
  const cache = rows.some(r => r.err || r.exposed == null) ? 'no-store' : 'public, s-maxage=900, stale-while-revalidate=3600';
  return json({ updated: new Date().toISOString(), rows }, 200, cache);
}
