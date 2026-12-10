// Relay hardening: parameter validation, body cap, origin check and rate limit.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { validRpc, validBtcPath } from '../api/_validate.js';
import { originAllowed, rateLimit, resetRateLimit, MAX_BODY } from '../api/_guard.js';
import rpc from '../api/rpc.js';
import btc from '../api/btc.js';

const SOL = '5tzFkiKscXHK5ZXCGbXZxdw7gTjjD1mBwuoFbhUvuAi9';
const SIG = '5'.repeat(88);
const ETH = '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045';
const SITE = 'https://pqxposed.vercel.app';
let ip = 0;
const req = (path, body, headers = {}) => new Request(`${SITE}${path}`, {
  method: 'POST',
  headers: { origin: SITE, 'content-type': 'application/json', 'x-forwarded-for': `10.0.0.${++ip}`, ...headers },
  body: typeof body === 'string' ? body : JSON.stringify(body),
});

let realFetch, calls;
beforeEach(() => {
  resetRateLimit();
  delete process.env.ALLOWED_ORIGINS;
  calls = [];
  realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => { calls.push({ url: String(url), init }); return new Response('{"result":1}', { status: 200 }); };
});
afterEach(() => { globalThis.fetch = realFetch; });

test('validRpc accepts exactly the calls api.js makes', () => {
  assert.ok(validRpc('sol', { method: 'getBalance', params: [SOL] }));
  assert.ok(validRpc('sol', { method: 'getSignaturesForAddress', params: [SOL, { limit: 1000 }] }));
  assert.ok(validRpc('sol', { method: 'getSignaturesForAddress', params: [SOL, { limit: 1000, before: SIG }] }));
  for (const m of ['eth_getBalance', 'eth_getTransactionCount', 'eth_getCode']) assert.ok(validRpc('eth', { method: m, params: [ETH, 'latest'] }), m);
});

test('validRpc rejects everything else', () => {
  const bad = [
    ['sol', { method: 'getBalance', params: [] }],
    ['sol', { method: 'getBalance', params: [SOL, { commitment: 'finalized' }] }],
    ['sol', { method: 'getBalance', params: ['not-base58-0OIl'] }],
    ['sol', { method: 'getBalance', params: [{ toString: SOL }] }],
    ['sol', { method: 'getSignaturesForAddress', params: [SOL, { limit: 5000 }] }],
    ['sol', { method: 'getSignaturesForAddress', params: [SOL, { limit: 10, until: SIG }] }],
    ['sol', { method: 'getSignaturesForAddress', params: [SOL, { before: 'x' }] }],
    ['sol', { method: 'sendTransaction', params: ['AAAA'] }],
    ['eth', { method: 'eth_getBalance', params: [ETH] }],
    ['eth', { method: 'eth_getBalance', params: [ETH, 'pending'] }],
    ['eth', { method: 'eth_getBalance', params: ['0x1234', 'latest'] }],
    ['eth', { method: 'eth_sendRawTransaction', params: ['0x00'] }],
    ['eth', { method: 'toString', params: [] }],
    ['constructor', { method: 'getBalance', params: [SOL] }],
    ['btc', { method: 'getBalance', params: [SOL] }],
    ['sol', null],
    ['sol', [1, 2]],
  ];
  for (const [c, b] of bad) assert.equal(validRpc(c, b), false, JSON.stringify([c, b]));
});

test('validBtcPath allows mainnet address paths only', () => {
  const tx = 'a'.repeat(64);
  for (const p of ['/address/34xp4vRoCGJym3xR7yCVPFHoCNxv4Twseo', '/address/1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa/txs/chain',
    `/address/bc1ql49ydapnjafl5t2cp9zqpjwe6pdgmxy98859v2/txs/chain/${tx}`, '/address/BC1QW508D6QEJXTDG4Y5R3ZARVARY0C5XW7KV8F3T4']) assert.ok(validBtcPath(p), p);
  for (const p of ['/address/tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx', '/address/mipcBbFg9gMiCh81Kj8tqqdgoZub1ZJRfn',
    '/address/34xp4vRoCGJym3xR7yCVPFHoCNxv4Twseo/utxo', '/address/../../tx/push', `/tx/${tx}`, '', 42]) assert.equal(validBtcPath(p), false, String(p));
});

test('originAllowed: same origin, production, localhost and ALLOWED_ORIGINS', () => {
  const r = (url, h) => new Request(url, { method: 'POST', headers: h });
  assert.ok(originAllowed(r('https://pqxposed-git-x-team.vercel.app/api/rpc', { origin: 'https://pqxposed-git-x-team.vercel.app' })));
  assert.ok(originAllowed(r('https://other.host/api/rpc', { origin: SITE })));
  assert.ok(originAllowed(r('https://other.host/api/rpc', { origin: 'http://localhost:8000' })));
  assert.ok(originAllowed(r('https://other.host/api/rpc', { referer: 'http://127.0.0.1:3000/index.html' })));
  assert.equal(originAllowed(r('https://other.host/api/rpc', { origin: 'https://evil.example' })), false);
  assert.equal(originAllowed(r('https://other.host/api/rpc', { origin: 'https://pqxposed.vercel.app.evil.example' })), false);
  assert.equal(originAllowed(r('https://other.host/api/rpc', { origin: 'null' })), false);
  assert.equal(originAllowed(r('https://other.host/api/rpc', {})), false);
  process.env.ALLOWED_ORIGINS = 'https://pqx.example, https://*.preview.example';
  assert.ok(originAllowed(r('https://other.host/api/rpc', { origin: 'https://pqx.example' })));
  assert.ok(originAllowed(r('https://other.host/api/rpc', { origin: 'https://pr-12.preview.example' })));
  assert.equal(originAllowed(r('https://other.host/api/rpc', { origin: 'https://a.b.preview.example' })), false);
});

test('rateLimit is a sliding window per key', () => {
  for (let i = 0; i < 3; i++) assert.ok(rateLimit('k', 3, 1000 + i).ok);
  const no = rateLimit('k', 3, 1003);
  assert.equal(no.ok, false);
  assert.ok(no.retryAfter >= 1);
  assert.ok(rateLimit('other', 3, 1003).ok);
  assert.ok(rateLimit('k', 3, 61001).ok);
});

test('rpc relay forwards a valid call', async () => {
  const res = await rpc(req('/api/rpc?c=sol', { method: 'getBalance', params: [SOL] }));
  assert.equal(res.status, 200);
  assert.equal(calls.length, 1);
  assert.deepEqual(JSON.parse(calls[0].init.body), { jsonrpc: '2.0', id: 1, method: 'getBalance', params: [SOL] });
});

test('rpc relay rejects bad origin, bad params, oversize body and floods', async () => {
  assert.equal((await rpc(req('/api/rpc?c=sol', { method: 'getBalance', params: [SOL] }, { origin: 'https://evil.example' }))).status, 403);
  assert.equal((await rpc(req('/api/rpc?c=sol', { method: 'getBalance', params: ['x'] }))).status, 400);
  assert.equal((await rpc(req('/api/rpc?c=__proto__', { method: 'getBalance', params: [SOL] }))).status, 400);
  assert.equal((await rpc(req('/api/rpc?c=sol', '{nope'))).status, 400);
  assert.equal((await rpc(req('/api/rpc?c=sol', { method: 'getBalance', params: [SOL], pad: 'x'.repeat(MAX_BODY) }))).status, 413);
  assert.equal((await rpc(new Request(`${SITE}/api/rpc?c=sol`, { headers: { origin: SITE } }))).status, 405);
  assert.equal(calls.length, 0);
  const flood = { 'x-forwarded-for': '203.0.113.9' };
  for (let i = 0; i < 120; i++) assert.equal((await rpc(req('/api/rpc?c=eth', { method: 'eth_getCode', params: [ETH, 'latest'] }, flood))).status, 200);
  const limited = await rpc(req('/api/rpc?c=eth', { method: 'eth_getCode', params: [ETH, 'latest'] }, flood));
  assert.equal(limited.status, 429);
  assert.ok(Number(limited.headers.get('retry-after')) >= 1);
});

test('btc relay validates the path and origin', async () => {
  assert.equal((await btc(req('/api/btc', { path: '/address/34xp4vRoCGJym3xR7yCVPFHoCNxv4Twseo' }))).status, 200);
  assert.equal(calls[0].url, 'https://mempool.space/api/address/34xp4vRoCGJym3xR7yCVPFHoCNxv4Twseo');
  assert.equal((await btc(req('/api/btc', { path: '/address/tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx' }))).status, 400);
  assert.equal((await btc(req('/api/btc', { path: '/address/34xp4vRoCGJym3xR7yCVPFHoCNxv4Twseo' }, { origin: 'https://evil.example' }))).status, 403);
  assert.equal(calls.length, 1);
});
