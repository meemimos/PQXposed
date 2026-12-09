// P2PK lookup and assess() logic, fully offline: fetch is mocked with fixture shards and Esplora answers.
// Run with: node tests/p2pk.test.mjs
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startFakeCore } from './fixtures/fake-core-rpc.mjs';
import { KEYS, ADDR, TIME, TIP } from './fixtures/p2pk-blocks.mjs';
import { p2pkScript, scripthash, h160 } from '../p2pk.js';
import { assess, P2PK_NOTE, P2PK_SPENT_NOTE } from '../assess.js';
import { clearBtcCache } from '../api.js';

let n = 0;
const t = async (name, fn) => { await fn(); n++; console.log(`PASS  ${name}`); };

// Build the fixture dataset with the real generator.
const core = await startFakeCore();
const dir = mkdtempSync(join(tmpdir(), 'p2pk-'));
await promisify(execFile)(process.execPath, ['scripts/p2pk-dataset.mjs', '--rpc', core.url, '--out', dir, '--to', String(TIP)]);
core.close();

const FIX = JSON.parse(readFileSync(new URL('./fixtures/esplora-scripthash-348dc4.json', import.meta.url)));
const stats = (funded, spent = 0, n = 1, ns = 0) => ({ chain_stats: { funded_txo_count: n, funded_txo_sum: funded, spent_txo_count: ns, spent_txo_sum: spent, tx_count: n + ns }, mempool_stats: { funded_txo_count: 0, funded_txo_sum: 0, spent_txo_count: 0, spent_txo_sum: 0, tx_count: 0 } });
const EMPTY = { chain_stats: { funded_txo_count: 0, funded_txo_sum: 0, spent_txo_count: 0, spent_txo_sum: 0, tx_count: 0 }, mempool_stats: { funded_txo_count: 0, funded_txo_sum: 0, spent_txo_count: 0, spent_txo_sum: 0, tx_count: 0 } };
const sh = async k => scripthash(p2pkScript(k));

// Mock network. `world` maps Esplora paths to answers; shards come from the fixture build.
let world = {}, shardFail = null, calls = [];
globalThis.fetch = async (url) => {
  url = String(url); calls.push(url);
  const ok = j => ({ ok: true, status: 200, json: async () => j });
  const no = s => ({ ok: false, status: s, json: async () => ({}) });
  const m = url.match(/\/data\/p2pk\/([0-9a-f]{2})\.json$/);
  if (m) return shardFail ? no(shardFail) : ok(JSON.parse(readFileSync(join(dir, `${m[1]}.json`))));
  const p = url.replace(/^https:\/\/[^/]+\/api/, '');
  if (p in world) return world[p] === 503 ? no(503) : ok(world[p]);
  return /^\/(address|scripthash)\//.test(p) ? ok(EMPTY) : no(404);
};

await t('scripthash of the block 1 P2PK script is the plain sha256 (no byte reversal)', async () => {
  const s = await sh(KEYS.b1);
  assert.equal(p2pkScript(KEYS.b1), '41' + KEYS.b1 + 'ac');
  assert.equal(s, FIX.scripthash);
  assert.notEqual(s, s.match(/../g).reverse().join(''));
});
await t('block 1 address is Xposed via the P2PK output, with the P2PK balance and block 1 date', async () => {
  world = { [`/scripthash/${FIX.scripthash}`]: FIX };
  const r = await assess(ADDR.b1);
  assert.equal(r.exposed, true);
  assert.equal(r.note, P2PK_NOTE);
  assert.equal(r.p2pk.bal, 50.00005777);
  assert.equal(r.bal, 50.00005777);
  assert.equal(r.p2pk.h, 1);
  assert.equal(r.p2pk.t, TIME[1] * 1000);
  assert.equal(new Date(r.p2pk.t).toISOString().slice(0, 10), '2009-01-09');
});
await t('compressed-key address of the block 1 key is also Xposed', async () => {
  const r = await assess(ADDR.b1c);
  assert.equal(r.exposed, true);
  assert.equal(r.p2pk.bal, 50.00005777);
});
await t('a second Patoshi-era block (block 2) is Xposed', async () => {
  world = { [`/scripthash/${await sh(KEYS.b2)}`]: stats(5000000000) };
  const r = await assess(ADDR.b2);
  assert.equal(r.exposed, true); assert.equal(r.bal, 50); assert.equal(r.p2pk.h, 2);
});
await t('non-coinbase P2PK (block 170, Satoshi to Hal Finney) that was later spent: Xposed, balance 0', async () => {
  world = { [`/scripthash/${await sh(KEYS.hal)}`]: stats(1000000000, 1000000000, 1, 1) };
  const r = await assess(ADDR.hal);
  assert.equal(r.exposed, true); assert.equal(r.bal, 0); assert.equal(r.p2pk.h, 170);
  assert.equal(r.note, P2PK_SPENT_NOTE);
});
await t('mixed P2PK and P2PKH balances sum, and the earliest output dates the key', async () => {
  world = { [`/address/${ADDR.b9}`]: stats(12345678), [`/scripthash/${await sh(KEYS.b9)}`]: stats(9000000000, 0, 2) };
  const r = await assess(ADDR.b9);
  assert.equal(r.exposed, true);
  assert.equal(r.p2pk.addrBal, 0.12345678);
  assert.equal(r.p2pk.bal, 90);
  assert.equal(r.bal, 90.12345678);
  assert.equal(r.p2pk.h, 9); // paid at 9 and again at 170
});
await t('genesis is still Xposed', async () => {
  world = {};
  const r = await assess(ADDR.genesis);
  assert.equal(r.exposed, true); assert.equal(r.keyIn, true);
});
await t('spent P2PKH address is still Xposed; fresh unused P2PKH is Hidden for now', async () => {
  world = { '/address/1FeexV6bAHb8ybZjqQMjJrcCrHGW9sb6uF': stats(100, 50, 1, 1) };
  assert.equal((await assess('1FeexV6bAHb8ybZjqQMjJrcCrHGW9sb6uF')).exposed, true);
  const fresh = '1BoatSLRHtKNngkdXEeobR76b53LETtpyT';
  assert.equal(h160(fresh).length, 40);
  const r = await assess(fresh);
  assert.equal(r.exposed, false); assert.equal(r.p2pk, undefined);
});
await t('failed shard fetch: unknown (never Hidden), says what failed, and is not cached', async () => {
  world = {}; shardFail = 404;
  const addr = '1111111111111111111114oLvT2';            // hash160 00…00: shard 00, not loaded before
  let r = await assess(addr);
  assert.equal(r.exposed, null); assert.equal(r.live, false);
  assert.match(r.what, /Known-keys lookup failed/);
  shardFail = null; calls = [];
  r = await assess(addr);
  assert.equal(r.exposed, false);
  assert.ok(calls.some(u => u.endsWith('/data/p2pk/00.json')), 'shard is fetched again after a failure');
});
await t('spent address with a failed shard fetch is still Xposed', async () => {
  world = { '/address/1QLbz7JHiBTspS962RLKV8GndWFwi5j6Qr': stats(100, 50, 1, 1) }; shardFail = 503; // hash160 ff…ff: shard ff, not loaded yet
  const r = await assess('1QLbz7JHiBTspS962RLKV8GndWFwi5j6Qr');
  assert.equal(r.exposed, true); assert.equal(r.live, true); assert.match(r.note, /P2PK balance couldn't be checked/);
  shardFail = null;
});
await t('failed Esplora fetch: unknown, never Hidden', async () => {
  world = { [`/address/${ADDR.b2}`]: 503 };
  const r = await assess(ADDR.b2);
  assert.equal(r.exposed, null); assert.equal(r.bal, null);
  assert.match(r.what, /Blockchain API/);
});
await t('failed P2PK scripthash fetch after a dataset hit: still Xposed, balance flagged incomplete', async () => {
  world = { [`/scripthash/${await sh(KEYS.b2)}`]: 503 }; clearBtcCache();
  const r = await assess(ADDR.b2);
  assert.equal(r.exposed, true); assert.equal(r.p2pk.bal, null); assert.equal(r.p2pk.h, 2);
  assert.match(r.note, /balance couldn't be checked/);
});
await t('non-legacy addresses never fetch the known-keys dataset', async () => {
  world = {}; calls = [];
  await assess('bc1ql49ydapnjafl5t2cp9zqpjwe6pdgmxy98859v2');
  await assess('34xp4vRoCGJym3xR7yCVPFHoCNxv4Twseo');
  assert.ok(!calls.some(u => u.includes('/data/p2pk/')));
});
console.log(`\nSummary: ${n} passed.`);
