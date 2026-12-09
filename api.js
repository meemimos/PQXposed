// Live lookups. Calls go straight from the visitor's browser to free public APIs.
// If they are all busy, the browser falls back to our stateless relay (/api/*), which
// keeps no logs, sets no cookies and never stores or caches an address.
export const SOURCES = {
  price: 'api.coingecko.com',
  BTC: 'mempool.space + blockstream.info',
  ETH: 'ethereum-rpc.publicnode.com + eth.blockscout.com',
  SOL: 'solana-rpc.publicnode.com',
};
import { KNOWN_KEYS } from './data.js';

const IN_BROWSER = typeof window !== 'undefined' && typeof location !== 'undefined' && /^https?:$/.test(location.protocol);
const RELAY = IN_BROWSER ? '/api' : null; // same-origin relay, only used as a last resort
const SOL_RPC = ['https://solana-rpc.publicnode.com', 'https://api.mainnet-beta.solana.com'];
const ETH_RPC = ['https://ethereum-rpc.publicnode.com', 'https://eth.llamarpc.com', 'https://cloudflare-eth.com'];
const ESPLORA = ['https://mempool.space/api', 'https://blockstream.info/api'];
const BLOCKSCOUT = 'https://eth.blockscout.com/api';

// "Busy" = rate limited, overloaded or timed out. The UI shows a friendly retry for these.
export const isBusy = e => !!e && (e.busy || e.name === 'AbortError' || /\b(429|5\d\d)\b|timed out|Failed to fetch|NetworkError|Load failed/i.test(e.message || ''));
function fail(host, status) {
  const e = new Error(`${host} answered ${status}`);
  e.busy = status === 429 || status >= 500;
  return e;
}
async function get(url, opts = {}, ms = 12000) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), ms);
  try {
    const r = await fetch(url, { ...opts, signal: c.signal });
    if (!r.ok) throw fail(url.startsWith('/') ? 'our relay' : new URL(url).host, r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}
const post = (url, body, ms) => get(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }, ms);
async function rpc(urls, method, params, chain) {
  let last;
  const body = { jsonrpc: '2.0', id: 1, method, params };
  for (const u of RELAY ? [...urls, `${RELAY}/rpc?c=${chain}`] : urls) {
    try {
      const j = await post(u, body);
      if (j.error) throw new Error(j.error.message || 'RPC error');
      return j.result;
    } catch (e) { last = e; }
  }
  throw last;
}
// Esplora (mempool.space / blockstream.info) with fallback, then the relay.
async function esplora(path) {
  let last;
  try { return await esploraRaw(path); } catch (e) { last = e; }
  last.what = last.what || (last.name === 'AbortError' || /timed out/i.test(last.message) ? 'Blockchain API timed out' : 'Blockchain API unavailable');
  throw last;
}
async function esploraRaw(path) {
  let last;
  for (const base of ESPLORA) {
    try { return await get(base + path); } catch (e) { last = e; }
  }
  if (RELAY) { try { return await post(`${RELAY}/btc`, { path }); } catch (e) { last = e; } }
  throw last;
}

// Prices: no address involved, so the edge-cached endpoint goes first. Cached in memory for 60 s.
let priceCache = null;
async function coingecko() {
  const j = await get('https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum,solana&vs_currencies=usd&include_24hr_change=true', {}, 8000);
  return { BTC: j.bitcoin.usd, ETH: j.ethereum.usd, SOL: j.solana.usd, chg: { BTC: j.bitcoin.usd_24h_change, ETH: j.ethereum.usd_24h_change, SOL: j.solana.usd_24h_change } };
}
async function coinbase() {
  const one = async s => Number((await get(`https://api.coinbase.com/v2/prices/${s}-USD/spot`, {}, 8000)).data.amount);
  const [BTC, ETH, SOL] = await Promise.all(['BTC', 'ETH', 'SOL'].map(one));
  return { BTC, ETH, SOL, chg: null };
}
export async function fetchPrices() {
  try { return await coingecko(); } catch (e) { return await coinbase(); }
}
export async function prices() {
  if (priceCache && Date.now() - priceCache.at < 60000) return priceCache.v;
  let v;
  if (RELAY) { try { v = await get(`${RELAY}/prices`, {}, 8000); } catch {} }
  if (!v || !v.BTC) v = await fetchPrices();
  priceCache = { at: Date.now(), v };
  return v;
}

/* ---------- Bitcoin ---------- */
const stats = j => {
  const c = j.chain_stats, m = j.mempool_stats;
  const sats = c.funded_txo_sum - c.spent_txo_sum + m.funded_txo_sum - m.spent_txo_sum;
  return { sats, bal: sats / 1e8, spent: c.spent_txo_count + m.spent_txo_count > 0, txs: c.tx_count, used: c.tx_count + m.tx_count > 0 };
};
export async function btc(a) {
  return stats(await esplora(`/address/${a}`));
}
// Balance of one output script (e.g. P2PK), by the plain sha256 of the script. Successes are
// kept in memory for 60 s; failures are never cached.
const shCache = new Map();
export const clearBtcCache = () => shCache.clear(); // tests
export async function btcScripthash(sh) {
  const hit = shCache.get(sh);
  if (hit && Date.now() - hit.at < 60000) return hit.v;
  const v = stats(await esplora(`/scripthash/${sh}`));
  shCache.set(sh, { at: Date.now(), v });
  return v;
}
// When did the key become public? Known keys: the date it was published. Taproot: first funding.
// Hashed types: first spend. Pages back through history (25 txs a page, newest first), capped so busy wallets stay fast.
export async function btcExposedSince(a, keyInAddress, txCount, maxPages = 8) {
  if (Object.hasOwn(KNOWN_KEYS, a)) return { t: KNOWN_KEYS[a].since, atLeast: false };
  let all = [], path = `/address/${a}/txs/chain`;
  for (let p = 0; p < maxPages; p++) {
    const page = await esplora(path);
    all = all.concat(page);
    if (page.length < 25) break;
    path = `/address/${a}/txs/chain/${page[page.length - 1].txid}`;
  }
  const complete = all.length >= txCount;
  const hits = all.filter(t => t.status && t.status.block_time && (keyInAddress || t.vin.some(v => v.prevout && v.prevout.scriptpubkey_address === a)));
  if (!hits.length) return complete ? null : { t: null, atLeast: true };
  return { t: Math.min(...hits.map(t => t.status.block_time)) * 1000, atLeast: !complete };
}

/* ---------- Ethereum ---------- */
export async function eth(a) {
  const [bal, nonce, code] = await Promise.all([
    rpc(ETH_RPC, 'eth_getBalance', [a, 'latest'], 'eth'),
    rpc(ETH_RPC, 'eth_getTransactionCount', [a, 'latest'], 'eth'),
    rpc(ETH_RPC, 'eth_getCode', [a, 'latest'], 'eth'),
  ]);
  return { bal: Number(BigInt(bal)) / 1e18, nonce: Number(BigInt(nonce)), contract: code && code !== '0x' };
}
export async function ethFirstSend(a) {
  const j = await get(`${BLOCKSCOUT}?module=account&action=txlist&address=${a}&sort=asc&page=1&offset=100`);
  const list = Array.isArray(j.result) ? j.result : [];
  const tx = list.find(t => (t.from || '').toLowerCase() === a.toLowerCase());
  return tx ? { t: Number(tx.timeStamp) * 1000, atLeast: false } : null;
}

/* ---------- Solana ---------- */
export async function sol(a) {
  const r = await rpc(SOL_RPC, 'getBalance', [a], 'sol');
  return { bal: r.value / 1e9 };
}
// Solana keys are public from birth; we date "birth" as the oldest signature we can reach.
export async function solFirstSeen(a, maxPages = 4) {
  // Some RPCs cap a page below the requested limit, so only an empty page proves we reached the start.
  let before, oldest = null, complete = false;
  for (let p = 0; p < maxPages; p++) {
    const sigs = await rpc(SOL_RPC, 'getSignaturesForAddress', [a, before ? { limit: 1000, before } : { limit: 1000 }], 'sol');
    if (!sigs.length) { complete = true; break; }
    const last = sigs[sigs.length - 1];
    if (last.blockTime) oldest = last.blockTime * 1000;
    before = last.signature;
  }
  return oldest ? { t: oldest, atLeast: !complete } : null;
}
