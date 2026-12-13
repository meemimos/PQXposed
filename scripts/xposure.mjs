// Blockchain Xposure: daily snapshot of value behind exposed public keys.
// Runs in GitHub Actions (Node 20+). Touches only public rich-list addresses, never visitor data.
// BTC = Glassnode's published figures (data/xposure/btc-glassnode.json).
// ETH = top N accounts by balance (Blockscout). Exposed = EOA that has sent a tx (nonce > 0).
// SOL = largest accounts (getLargestAccounts). Exposed = on-curve address (the address is the key).
import { readFile, writeFile } from 'node:fs/promises';
import { b58, onCurve } from '../core.js';

const DIR = new URL('../data/xposure/', import.meta.url);
const ETH_TOP = Number(process.env.ETH_TOP || 250);
const ETH_RPC = [process.env.ETH_RPC_URL, 'https://ethereum-rpc.publicnode.com', 'https://eth.llamarpc.com'].filter(Boolean);
// getLargestAccounts is disabled on most free public RPCs. Set SOL_RPC_URL (e.g. a free Helius key) as a repo secret.
const SOL_RPC = [process.env.SOL_RPC_URL, 'https://api.mainnet-beta.solana.com', 'https://solana.drpc.org', 'https://solana-rpc.publicnode.com'].filter(Boolean);
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function get(url, opts = {}, tries = 4) {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url, { ...opts, signal: AbortSignal.timeout(20000) });
      if (!r.ok) throw new Error(`${new URL(url).host} ${r.status}`);
      return await r.json();
    } catch (e) { if (i >= tries - 1) throw e; await sleep(1500 * 2 ** i); }
  }
}
async function rpc(urls, method, params) {
  let last;
  for (const u of urls) {
    try {
      const j = await get(u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) }, 2);
      if (j.error) throw new Error(j.error.message);
      return j.result;
    } catch (e) { last = e; console.warn(`${method} via ${new URL(u).host}: ${e.message}`); }
  }
  throw last;
}

async function prices() {
  const j = await get('https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum,solana&vs_currencies=usd');
  return { BTC: j.bitcoin.usd, ETH: j.ethereum.usd, SOL: j.solana.usd };
}

async function eth() {
  const items = [];
  let next = null;
  while (items.length < ETH_TOP) {
    const q = next ? '?' + new URLSearchParams(next) : '';
    const j = await get(`https://eth.blockscout.com/api/v2/addresses${q}`);
    items.push(...j.items);
    if (!j.next_page_params) break;
    next = j.next_page_params;
    await sleep(300);
  }
  const seen = new Set();
  const top = items.filter(a => !seen.has(a.hash) && seen.add(a.hash)).slice(0, ETH_TOP);
  let exp = 0, tot = 0, contracts = 0, ok = 0;
  for (const a of top) {
    const bal = Number(BigInt(a.coin_balance || '0')) / 1e18;
    tot += bal;
    if (a.is_contract) { contracts += bal; ok++; continue; }
    try {
      const n = Number(BigInt(await rpc(ETH_RPC, 'eth_getTransactionCount', [a.hash, 'latest'])));
      if (n > 0) exp += bal;
      ok++;
    } catch { /* counted as unknown */ }
    await sleep(100);
  }
  if (ok < top.length * 0.9) throw new Error(`ETH: only ${ok}/${top.length} lookups succeeded`);
  // pct = share of wallet-held (non-contract) ETH among the top holders that is exposed.
  return { n: top.length, tot: r0(tot), exp: r0(exp), contracts: r0(contracts), pct: r1(100 * exp / (tot - contracts)) };
}

async function sol() {
  const r = await rpc(SOL_RPC, 'getLargestAccounts', [{ filter: 'circulating' }]);
  const list = r.value || r;
  let exp = 0, tot = 0;
  for (const a of list) {
    const bal = a.lamports / 1e9;
    tot += bal;
    const b = b58(a.address);
    if (b && b.length === 32 && onCurve(b)) exp += bal;
  }
  const s = await rpc(SOL_RPC, 'getSupply', [{ excludeNonCirculatingAccountsList: true }]);
  return { n: list.length, tot: r0(tot), exp: r0(exp), pct: r1(100 * exp / tot), circulating: r0(s.value.circulating / 1e9) };
}

const r0 = x => Math.round(x), r1 = x => Math.round(x * 10) / 10;
const today = new Date().toISOString().slice(0, 10);
const gn = JSON.parse(await readFile(new URL('btc-glassnode.json', DIR), 'utf8')).points.filter(p => p.d <= today).at(-1);

// Each source is optional: if prices, ETH or SOL fail (timeout, RPC error), keep the last good figures
// (ETH and SOL marked stale) so one slow chain never stops the whole daily run.
const prevRows = JSON.parse(await readFile(new URL('history.json', DIR), 'utf8'));
const lastGood = k => prevRows.map(h => h[k]).filter(x => x && !x.stale).at(-1) || null;
const fallback = (name, last) => err => {
  console.warn(`::warning::${name} skipped: ${err.message}`);
  return last && { ...last, stale: true };
};
const [px, e, s] = await Promise.all([
  prices().catch(err => { console.warn(`::warning::Prices skipped: ${err.message}`); return prevRows.at(-1)?.px; }),
  eth().catch(fallback('ETH', lastGood('eth'))),
  sol().catch(fallback('SOL', lastGood('sol'))),
]);
if (!px || !e) throw new Error('No prices or ETH figures, and no earlier ones to fall back on');
const row = {
  d: today, m: 1, px,
  btc: { exp: gn.btc, pct: gn.pct, asOf: gn.d, src: gn.src },
  eth: e, sol: s,
};
row.usd = r0(gn.btc * px.BTC + e.exp * px.ETH + (s ? s.exp * px.SOL : 0));

const hist = prevRows.filter(h => h.d !== today);
hist.push(row);
await writeFile(new URL('history.json', DIR), JSON.stringify(hist) + '\n');
await writeFile(new URL('latest.json', DIR), JSON.stringify({ updated: new Date().toISOString(), ...row }, null, 2) + '\n');
console.log(JSON.stringify(row, null, 2));
