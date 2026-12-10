// BTC still sitting in P2PK outputs, as a share of issued supply. One point per run, appended to
// data/xposure/p2pk-value.json. Asks the node to scan its UTXO set (scantxoutset) for the P2PK
// script of every key in data/p2pk/, in batches. History before the first run is not rebuilt.
// Usage: node scripts/p2pk-value.mjs [--in data/p2pk] [--out data/xposure/p2pk-value.json] [--batch 20000] [--rpc URL]
// Needs BITCOIN_RPC_URL (or --rpc): a Bitcoin Core node with scantxoutset enabled.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { p2pkScript, issued } from './p2pk-lib.mjs';

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args[i + 1]; };
const IN = opt('in', 'data/p2pk'), OUT = opt('out', 'data/xposure/p2pk-value.json'), BATCH = Number(opt('batch', 20000));
const url = new URL(opt('rpc', process.env.BITCOIN_RPC_URL || 'http://127.0.0.1:8332'));
const auth = url.username ? `${decodeURIComponent(url.username)}:${decodeURIComponent(url.password)}` : null;
url.username = ''; url.password = '';
async function rpc(method, params) {
  for (let attempt = 0; ; attempt++) {
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...(auth ? { authorization: 'Basic ' + Buffer.from(auth).toString('base64') } : {}) }, body: JSON.stringify({ jsonrpc: '1.0', id: 1, method, params }) });
      const j = await r.json();
      if (j.error) throw new Error(`${method}: ${j.error.message}`);
      return j.result;
    } catch (e) { if (attempt >= 4) throw e; await new Promise(r => setTimeout(r, 2000 * 2 ** attempt)); }
  }
}

// Every distinct P2PK script in the dataset (each key as it appeared on chain).
const scripts = new Set();
const man = JSON.parse(readFileSync(join(IN, 'manifest.json'), 'utf8'));
for (const id of Object.keys(man.shards)) for (const [keys] of Object.values(JSON.parse(readFileSync(join(IN, `${id}.json`), 'utf8')))) for (const k of keys) scripts.add(p2pkScript(k));
const all = [...scripts];

let sats = 0n, utxos = 0, height = null;
for (let i = 0; i < all.length; i += BATCH) {
  const r = await rpc('scantxoutset', ['start', all.slice(i, i + BATCH).map(s => `raw(${s})`)]);
  if (!r?.success) throw new Error('scantxoutset did not complete');
  // Batches run one after another, so the tip can move a block or two between them. Keep the first height.
  height ??= r.height;
  utxos += r.unspents.length;
  for (const u of r.unspents) sats += BigInt(Math.round(u.amount * 1e8));
  console.error(`scanned ${Math.min(i + BATCH, all.length)}/${all.length} scripts`);
}
const supply = issued(height), btc = Number(sats) / 1e8;
const point = { d: new Date().toISOString().slice(0, 10), h: height, btc: Math.round(btc * 100) / 100, utxos, supply: Number(supply / 100_000_000n), pct: Math.round(Number(sats) / Number(supply) * 1e6) / 1e4, set: man.height };
const file = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : { note: 'BTC in unspent P2PK outputs of the keys in data/p2pk, from our own node (scripts/p2pk-value.mjs). pct is of issued supply. Starts at the first run; earlier history is not rebuilt.', points: [] };
file.points = [...file.points.filter(p => p.h !== point.h), point].sort((a, b) => a.h - b.h);
writeFileSync(OUT, JSON.stringify(file, null, 1) + '\n');
console.error(`${point.btc} BTC in ${utxos} P2PK outputs at height ${height}: ${point.pct}% of ${point.supply} BTC issued.`);
