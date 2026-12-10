// Edge functions in /api, called directly with a Request and a mocked fetch.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import rpc from '../api/rpc.js';
import btc from '../api/btc.js';
import prices from '../api/prices.js';
import leaderboard from '../api/leaderboard.js';
import { WHALES } from '../data.js';
import { mockFetch, stats, SITE, SOL_WALLET, BTC_P2SH, ETH_EOA } from './_mock.mjs';

let m;
afterEach(() => { m && m.restore(); delete process.env.SOL_RPC_URL; });
let ip = 0;
// Same-origin POST with a distinct client IP, as the page itself would send it.
const post = (path, body) => new Request(SITE + path, {
  method: 'POST',
  headers: { 'content-type': 'application/json', origin: SITE, 'x-forwarded-for': `192.0.2.${++ip}` },
  body: typeof body === 'string' ? body : JSON.stringify(body),
});

test('rpc: forwards an allowed call and never caches it', async () => {
  m = mockFetch({ sol: 42 });
  const res = await rpc(post('/api/rpc?c=sol', { method: 'getBalance', params: [SOL_WALLET] }));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.equal((await res.json()).result.value, 42);
  assert.equal(m.calls[0].url, 'https://solana-rpc.publicnode.com');
  assert.deepEqual(m.calls[0].body, { jsonrpc: '2.0', id: 1, method: 'getBalance', params: [SOL_WALLET] });
});

test('rpc: tries SOL_RPC_URL first, then public endpoints', async () => {
  process.env.SOL_RPC_URL = 'https://private.example/rpc';
  m = mockFetch({ fail: url => url.startsWith('https://private.example') ? 500 : 0 });
  const res = await rpc(post('/api/rpc?c=sol', { method: 'getBalance', params: [SOL_WALLET] }));
  assert.equal(res.status, 200);
  assert.deepEqual(m.calls.map(c => c.url), ['https://private.example/rpc', 'https://solana-rpc.publicnode.com']);
});

test('rpc: rejects wrong verb, bad JSON, unknown chain and disallowed methods', async () => {
  m = mockFetch();
  assert.equal((await rpc(new Request(SITE + '/api/rpc?c=sol', { headers: { origin: SITE } }))).status, 405);
  assert.equal((await rpc(post('/api/rpc?c=sol', '{oops'))).status, 400);
  assert.equal((await rpc(post('/api/rpc?c=btc', { method: 'getBalance', params: [SOL_WALLET] }))).status, 400);
  assert.equal((await rpc(post('/api/rpc?c=eth', { method: 'eth_sendRawTransaction', params: ['0x00'] }))).status, 400);
  assert.equal((await rpc(post('/api/rpc?c=eth', { method: 'eth_getBalance', params: 'nope' }))).status, 400);
  assert.equal(m.calls.length, 0);
});

test('rpc: 503 when every upstream fails', async () => {
  m = mockFetch({ fail: () => 502 });
  const res = await rpc(post('/api/rpc?c=eth', { method: 'eth_getCode', params: [ETH_EOA, 'latest'] }));
  assert.equal(res.status, 503);
  assert.equal(m.calls.length, 2);
});

test('btc: forwards an allowed path, falling back to blockstream.info', async () => {
  m = mockFetch({ btc: stats(1, 0, 0, 1), fail: url => url.includes('mempool.space') ? 503 : 0 });
  const res = await btc(post('/api/btc', { path: `/address/${BTC_P2SH}` }));
  assert.equal(res.status, 200);
  assert.equal((await res.json()).chain_stats.tx_count, 1);
  assert.deepEqual(m.calls.map(c => c.url), [`https://mempool.space/api/address/${BTC_P2SH}`, `https://blockstream.info/api/address/${BTC_P2SH}`]);
});

test('btc: rejects other paths and reports busy upstreams', async () => {
  m = mockFetch({ fail: () => 503 });
  assert.equal((await btc(post('/api/btc', { path: '/tx/push' }))).status, 400);
  assert.equal((await btc(post('/api/btc', { path: `/address/${BTC_P2SH}/../../tx` }))).status, 400);
  assert.equal(m.calls.length, 0);
  assert.equal((await btc(post('/api/btc', { path: `/address/${BTC_P2SH}` }))).status, 503);
});

test('prices: edge-cached CoinGecko, Coinbase fallback, 503 when both fail', async () => {
  m = mockFetch();
  let res = await prices();
  assert.equal(res.status, 200);
  assert.match(res.headers.get('cache-control'), /s-maxage=60/);
  assert.equal((await res.json()).BTC, 100000);
  m.restore();
  m = mockFetch({ fail: url => url.includes('coingecko') ? 429 : 0 });
  res = await prices();
  const j = await res.json();
  assert.deepEqual([j.BTC, j.ETH, j.SOL, j.chg], [100000, 4000, 200, null]);
  m.restore();
  m = mockFetch({ fail: () => 500 });
  assert.equal((await prices()).status, 503);
});

test('leaderboard: one row per whale, cached for 15 minutes', async () => {
  m = mockFetch({ btc: stats(1e8, 1e8, 1, 2), eth: { balance: 10n ** 18n, nonce: 1 }, sol: 1e9 });
  const res = await leaderboard();
  assert.equal(res.status, 200);
  assert.match(res.headers.get('cache-control'), /s-maxage=900/);
  const j = await res.json();
  assert.equal(j.rows.length, WHALES.length);
  assert.ok(j.rows.every(r => r.live && !r.err));
  assert.ok(!Number.isNaN(Date.parse(j.updated)));
});

test('leaderboard: 503 instead of caching a mostly failed board', async () => {
  m = mockFetch({ fail: () => 503 });
  assert.equal((await leaderboard()).status, 503);
});
