// Build the P2PK known-keys dataset (data/p2pk/) from a full, unpruned Bitcoin Core node.
//
// Walks every block from the last recorded height (or 0) up to a pinned height with
// `getblock <hash> 2`, and collects every output whose script type is `pubkey` (P2PK),
// coinbase or not, spent or not. Each key is indexed under the hash160 of BOTH its
// compressed and uncompressed encoding, because both standard addresses expose it.
//
// Usage:
//   BITCOIN_RPC_URL=http://user:pass@127.0.0.1:8332 node scripts/p2pk-dataset.mjs --to 875000
//   (or --cookie ~/.bitcoin/.cookie with --rpc http://127.0.0.1:8332)
// Options: --out data/p2pk  --concurrency 8  --full (ignore the existing manifest and rebuild)
//          --max-seconds N (stop cleanly after N seconds and record the last complete height; rerun to continue)
//          --tip [--confirmations 6]: print the node's tip height minus N confirmations and exit (the monthly
//          refresh builds from manifest.height + 1 up to that height, so no block is fetched twice)
//
// Output: 256 shards <first byte of hash160>.json, each { "<hash160>": [[keys as on chain], height, blockTime] },
// plus manifest.json with the build height, counts and the sha256 of every shard.
// Rebuild monthly or on demand; each run is incremental and lands as a reviewed PR.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { normalise, hashesOf, sha256 } from './p2pk-lib.mjs';

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args[i + 1]; };
const OUT = opt('out', 'data/p2pk');
const TIP = args.includes('--tip');
const CONFS = Number(opt('confirmations', 6));
const TO = Number(opt('to'));
const CONC = Number(opt('concurrency', 8));
const FULL = args.includes('--full');
const MAX_MS = Number(opt('max-seconds', 0)) * 1000;
let RPC = opt('rpc', process.env.BITCOIN_RPC_URL || 'http://127.0.0.1:8332');
const cookie = opt('cookie');

const url = new URL(RPC);
let auth = url.username ? `${decodeURIComponent(url.username)}:${decodeURIComponent(url.password)}` : null;
if (cookie) auth = readFileSync(cookie.replace(/^~/, process.env.HOME), 'utf8').trim();
url.username = ''; url.password = '';
async function rpc(method, params) {
  for (let attempt = 0; ; attempt++) {
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...(auth ? { authorization: 'Basic ' + Buffer.from(auth).toString('base64') } : {}) }, body: JSON.stringify({ jsonrpc: '1.0', id: 1, method, params }) });
      const j = await r.json();
      if (j.error) throw new Error(`${method}: ${j.error.message}`);
      return j.result;
    } catch (e) { if (attempt >= 4) throw e; await new Promise(r => setTimeout(r, 500 * 2 ** attempt)); }
  }
}

if (TIP) {
  if (!Number.isInteger(CONFS) || CONFS < 0) { console.error('--confirmations must be a whole number'); process.exit(2); }
  console.log((await rpc('getblockcount', [])) - CONFS);
  process.exit(0);
}
if (!Number.isInteger(TO) || TO < 0) { console.error('Pass a pinned block height: --to <height>'); process.exit(2); }

// keys: point "x:y" -> { enc: Set of encodings seen on chain, h, t }
const keys = new Map();
const skipped = { offCurve: 0, badLength: 0, badHex: 0, badHybridParity: 0 };
let outputs = 0, from = 0;
const manPath = join(OUT, 'manifest.json');
if (!FULL && existsSync(manPath)) {
  const man = JSON.parse(readFileSync(manPath, 'utf8'));
  from = man.height + 1; outputs = man.outputs; Object.assign(skipped, man.skipped);
  for (let i = 0; i < 256; i++) {
    const s = JSON.parse(readFileSync(join(OUT, `${i.toString(16).padStart(2, '0')}.json`), 'utf8'));
    for (const [, [enc, h, t]] of Object.entries(s)) {
      const pt = normalise(enc[0]); const id = `${pt.x}:${pt.y}`;
      const k = keys.get(id) || { enc: new Set(), h, t };
      enc.forEach(e => k.enc.add(e)); keys.set(id, k);
    }
  }
}
if (from > TO) { console.error(`Dataset is already at height ${from - 1}.`); process.exit(0); }

function addBlock(b) {
  for (const tx of b.tx) for (const o of tx.vout) {
    if (o.scriptPubKey.type !== 'pubkey') continue;
    const hex = o.scriptPubKey.hex, k = hex.slice(2, -2); // <push len> <key> ac
    outputs++;
    const pt = normalise(k);
    if (pt.skip) { skipped[pt.skip]++; continue; }
    const id = `${pt.x}:${pt.y}`, cur = keys.get(id);
    if (!cur) keys.set(id, { enc: new Set([k]), h: b.height, t: b.time });
    else { cur.enc.add(k); if (b.height < cur.h) { cur.h = b.height; cur.t = b.time; } }
  }
}
const t0 = Date.now();
let done = from - 1; // last height fully processed
let failed = null;
const blockHashAt = new Map(); // so the manifest can be written even if the node is unreachable
for (let h = from; h <= TO; h += CONC) {
  if (MAX_MS && Date.now() - t0 > MAX_MS) break;
  const hs = Array.from({ length: Math.min(CONC, TO - h + 1) }, (_, i) => h + i);
  let blocks;
  // On an RPC failure (after retries), keep everything up to the last complete height and exit non-zero.
  try { blocks = await Promise.all(hs.map(async n => rpc('getblock', [await rpc('getblockhash', [n]), 2]))); }
  catch (e) { failed = e; console.error(`RPC failed at height ${h}: ${e.message}. Saving progress to ${done}.`); break; }
  blocks.forEach(b => { addBlock(b); if (b.hash) blockHashAt.set(b.height, b.hash); });
  done = hs.at(-1);
  if (hs.at(-1) % 10000 < CONC) console.error(`height ${hs.at(-1)} · ${keys.size} keys · ${((Date.now() - t0) / 1000).toFixed(0)}s`);
}

if (done < from) { console.error('No new blocks processed.'); process.exit(failed ? 1 : 0); }

// Write shards deterministically (sorted keys) so a rebuild at the same height is byte-identical.
const shards = Array.from({ length: 256 }, () => ({}));
let entries = 0;
for (const [id, k] of keys) {
  const [x, y] = id.split(':');
  const enc = [...k.enc].sort();
  for (const h160 of new Set(hashesOf({ x, y }))) { shards[parseInt(h160.slice(0, 2), 16)][h160] = [enc, k.h, k.t]; entries++; }
}
mkdirSync(OUT, { recursive: true });
const digests = {}; let maxBytes = 0;
shards.forEach((s, i) => {
  const name = i.toString(16).padStart(2, '0');
  const body = JSON.stringify(Object.fromEntries(Object.keys(s).sort().map(k => [k, s[k]])));
  writeFileSync(join(OUT, `${name}.json`), body);
  digests[name] = sha256(Buffer.from(body)).toString('hex');
  maxBytes = Math.max(maxBytes, body.length);
});
const man = { version: 1, source: 'Bitcoin Core getblock verbosity 2, scriptPubKey.type == "pubkey"', target: TO, height: done, blockHash: blockHashAt.get(done) ?? await rpc('getblockhash', [done]), outputs, keys: keys.size, entries, skipped, maxShardBytes: maxBytes, shards: digests };
writeFileSync(manPath, JSON.stringify(man, null, 2) + '\n');
console.error(`${done < TO ? `Partial (rerun to continue to ${TO})` : 'Done'}: height ${done}, ${outputs} P2PK outputs, ${keys.size} keys, ${entries} entries, largest shard ${maxBytes} bytes.`);
if (failed) process.exit(1);
