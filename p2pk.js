// P2PK known-keys lookup. A legacy 1... address is a hash of a key, so a live explorer can't tell
// that the same key also sits in plain view in a pay-to-public-key (P2PK) output. The dataset in
// data/p2pk/ (built by scripts/p2pk-dataset.mjs) maps hash160 -> keys as they appear on chain.
// One shard (by first byte of hash160) is fetched only when someone checks a 1... address.
import { b58 } from './core.js';

let BASE = '';
export const setDataBase = b => { BASE = b; }; // for the edge leaderboard, which has no page origin
const shards = new Map();

export const toHex = b => [...b].map(x => x.toString(16).padStart(2, '0')).join('');
// Mainnet P2PKH address -> hash160 hex, or null. Checksum is already verified by classify().
export function h160(a) {
  const b = b58(a);
  return b && b.length === 25 && b[0] === 0 ? toHex(b.slice(1, 21)) : null;
}
// Satoshi's last public post was in December 2010: keys first seen before 2011 are Satoshi-era.
export const satoshiEra = t => t < Date.UTC(2011, 0, 1);
export const p2pkScript = k => (k.length / 2).toString(16).padStart(2, '0') + k + 'ac';
// Esplora's /scripthash/:hash takes the plain sha256 of the script. No byte reversal
// (that's the Electrum protocol's convention, and Esplora silently returns nothing for it).
export async function scripthash(scriptHex) {
  const bytes = new Uint8Array(scriptHex.match(/../g).map(h => parseInt(h, 16)));
  return toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)));
}

const failed = what => Object.assign(new Error(what), { what });
async function shard(id) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), 10000);
  try {
    const r = await fetch(`${BASE}/data/p2pk/${id}.json`, { signal: c.signal });
    if (!r.ok) throw failed(`Known-keys lookup failed (${r.status})`);
    return await r.json();
  } catch (e) {
    throw e.what ? e : failed(e.name === 'AbortError' ? 'Known-keys lookup timed out' : 'Known-keys lookup failed');
  } finally { clearTimeout(t); }
}
// -> { keys: [hex as on chain], h: height, t: ms } or null. Throws (with .what) if the shard can't load.
export async function knownKey(a) {
  const h = h160(a);
  if (!h) return null;
  const id = h.slice(0, 2);
  if (!shards.has(id)) shards.set(id, shard(id).catch(e => { shards.delete(id); throw e; })); // never cache a failure
  const e = (await shards.get(id))[h];
  return e ? { keys: e[0], h: e[1], t: e[2] * 1000 } : null;
}
