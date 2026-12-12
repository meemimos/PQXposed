// Unit tests for the network leak matcher in tests/e2e/leak-lib.mjs. No browser needed.
// The browser-level check lives in tests/e2e/network-leak.e2e.mjs (npm run test:leak).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inspectRequest, inspectPageUrl, inspectLinks, contains } from './e2e/leak-lib.mjs';
import { BIP84, BIP86, secretsOf } from './fixtures/xpub-vectors.mjs';

const SITE = 'http://127.0.0.1:1234';
const secrets = secretsOf(BIP84).map(value => ({ value, label: value.slice(0, 8) }));
const strict = { mode: 'strict', secrets, siteOrigin: SITE };
const typed = BIP84.receive[0].p2wpkh;
const lookup = { mode: 'lookup', secrets: [{ value: typed, label: 'typed' }], siteOrigin: SITE, lookupHosts: ['mempool.space'], relayPaths: ['/api/btc'] };
const req = (url, extra = {}) => ({ url, method: 'GET', headers: {}, body: null, resourceType: 'fetch', ...extra });

test('fixtures: xpub, ypub, zpub and all derived addresses are present', () => {
  assert.equal(BIP84.zpub, 'zpub6rFR7y4Q2AijBEqTUquhVz398htDFrtymD9xYYfG1m4wAcvPhXNfE3EfH1r1ADqtfSdVCToUG868RvUUkgDKf31mGDtKsAYz2oz2AGutZYs');
  assert.equal(BIP84.receive[0].p2wpkh, 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu'); // BIP-84 vector
  assert.equal(BIP84.change[0].p2wpkh, 'bc1q8c6fshw2dlwun7ekn9qwf37cu2rn755upcp6el'); // BIP-84 vector
  assert.equal(BIP86.receive[0].p2tr, 'bc1p5cyxnuxmeuwuvkwfem96lqzszd02n6xdcjrs20cac6yqjjwudpxqkedrcr'); // BIP-86 vector
  assert.equal(secretsOf(BIP84).length, 3 + 30);
});

// P2TR (BIP-86) derived addresses. The xpub wallet scan (#41) does not preview bc1p addresses yet, but
// they are already in the watched list, so a leak of one is caught once P2TR derivation lands there.
test('fixtures: every BIP-86 P2TR derived address (bc1p) is watched', () => {
  const watched = secretsOf(BIP86);
  const p2tr = [...BIP86.receive, ...BIP86.change].map(r => r.p2tr);
  assert.equal(p2tr.length, 10);
  for (const a of p2tr) {
    assert.match(a, /^bc1p[02-9ac-hj-np-z]{58}$/);
    assert.ok(watched.includes(a), a + ' is not watched');
  }
});

test('strict mode flags a leaked P2TR derived address (bc1p) in the path, query, body and fragment analytics', () => {
  const taproot = { mode: 'strict', secrets: secretsOf(BIP86).map(value => ({ value, label: value.slice(0, 8) })), siteOrigin: SITE };
  const a = BIP86.receive[1].p2tr, b = BIP86.change[0].p2tr;
  assert.ok(inspectRequest(req('https://mempool.space/api/address/' + a), taproot).some(h => h.where === 'url-path'));
  assert.ok(inspectRequest(req('https://t.example/c?addr=' + b), taproot).some(h => h.where === 'url-query'));
  assert.ok(inspectRequest(req('https://t.example/c', { method: 'POST', body: Buffer.from(JSON.stringify({ o: SITE + '/#' + a })) }), taproot).some(h => h.where === 'body'));
  assert.equal(inspectPageUrl(SITE + '/?a=' + a, taproot.secrets)[0].where, 'page-search');
});

test('strict mode finds a secret in the url path, query, host, body, any header and the referer', () => {
  const x = BIP84.xpub, a = BIP84.receive[1].p2wpkh;
  const cases = [
    [req(`https://t.example/${x}`), 'url-path'],
    [req(`https://t.example/c?k=${a}`), 'url-query'],
    [req(`https://${a}.t.example/`), 'url-host'],
    [req('https://t.example/c', { method: 'POST', body: Buffer.from(JSON.stringify({ k: BIP84.zpub })) }), 'body'],
    [req('https://t.example/c', { headers: { 'x-trace': BIP84.ypub } }), 'header:x-trace'],
    [req('https://t.example/c', { headers: { referer: `${SITE}/?x=${a}` } }), 'referer'],
    [req('https://t.example/c', { headers: { cookie: `s=${a}` } }), 'header:cookie'],
  ];
  for (const [r, where] of cases) assert.ok(inspectRequest(r, strict).some(h => h.where === where), where);
});

test('strict mode sees through percent-encoding, base64, base64url and hex', () => {
  const a = BIP84.change[0].p2wpkh;
  const b = s => Buffer.from(s);
  for (const body of [encodeURIComponent(a), encodeURIComponent(encodeURIComponent(a)), b('pre:' + a + ':post').toString('base64'), b('xx' + a).toString('base64url'), b(a).toString('hex'), a.toUpperCase()]) {
    assert.ok(inspectRequest(req('https://t.example/', { method: 'POST', body: b(body) }), strict).length, body.slice(0, 30));
  }
});

test('strict mode ignores unrelated traffic and a different address', () => {
  assert.deepEqual(inspectRequest(req('https://api.coingecko.com/api/v3/simple/price?ids=bitcoin'), strict), []);
  assert.deepEqual(inspectRequest(req('https://mempool.space/api/address/bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq'), strict), []);
});

test('strict mode flags even an explorer lookup of a derived address', () => {
  assert.equal(inspectRequest(req(`https://mempool.space/api/address/${BIP84.receive[0].p2wpkh}`), strict).length, 1);
});

test('lookup mode allows the typed address only on a chain explorer, in path, query or body', () => {
  assert.deepEqual(inspectRequest(req(`https://mempool.space/api/address/${typed}`), lookup), []);
  assert.deepEqual(inspectRequest(req(`${SITE}/api/btc`, { method: 'POST', body: Buffer.from(`{"path":"/address/${typed}"}`) }), lookup), []);
  assert.equal(inspectRequest(req(`https://analytics.example/p?a=${typed}`), lookup).length, 1);
  assert.equal(inspectRequest(req(`https://api.coingecko.com/${typed}`), lookup).length, 1);
  assert.equal(inspectRequest(req(`${SITE}/api/other`, { method: 'POST', body: Buffer.from(typed) }), lookup).length, 1);
  assert.equal(inspectRequest(req(`https://mempool.space/api/address/${typed}`, { headers: { referer: `${SITE}/?a=${typed}` } }), lookup).length, 1);
  assert.equal(inspectRequest(req('https://mempool.space/api/x', { headers: { 'x-a': typed } }), lookup).length, 1);
  assert.equal(inspectRequest(req(`https://${typed}.mempool.space/`), lookup).length, 1);
});

test('page url: the secret may sit in the fragment only', () => {
  const a = BIP84.receive[0].p2wpkh;
  assert.deepEqual(inspectPageUrl(`${SITE}/#${a}`, secrets), []);
  assert.equal(inspectPageUrl(`${SITE}/?a=${a}`, secrets)[0].where, 'page-search');
  assert.equal(inspectPageUrl(`${SITE}/${a}`, secrets)[0].where, 'page-path');
});

test('links: same origin may hold the secret in the fragment, another origin may not', () => {
  const a = BIP84.receive[0].p2wpkh;
  assert.deepEqual(inspectLinks([{ href: `${SITE}/#${a}` }, { href: 'https://x.com/intent/post?text=hi' }], SITE, secrets), []);
  assert.equal(inspectLinks([{ href: `${SITE}/?a=${a}` }], SITE, secrets).length, 1);
  assert.equal(inspectLinks([{ href: `https://x.com/intent/post?url=${encodeURIComponent(`${SITE}/#${a}`)}` }], SITE, secrets).length, 1);
});

test('links: an explorer link for a typed address is fine in lookup mode only', () => {
  const l = [{ href: `https://mempool.space/address/${typed}` }];
  assert.deepEqual(inspectLinks(l, SITE, lookup.secrets, lookup.lookupHosts), []);
  assert.equal(inspectLinks(l, SITE, lookup.secrets).length, 1);
  assert.equal(inspectLinks([{ href: `https://evil.example/?a=${typed}` }], SITE, lookup.secrets, lookup.lookupHosts).length, 1);
});

test('contains: case-insensitive, empty-safe', () => {
  assert.ok(contains('XX' + BIP84.xpub.toUpperCase(), BIP84.xpub));
  assert.ok(!contains('', BIP84.xpub));
  assert.ok(!contains(null, BIP84.xpub));
});
