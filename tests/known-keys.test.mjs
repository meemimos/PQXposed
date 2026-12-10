// KNOWN_KEYS exposure date and the BTC headline fallback. Offline: no network calls.
// Run with: node tests/known-keys.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { KNOWN_KEYS, STATS } from '../data.js';
import { btcExposedSince } from '../api.js';

let n = 0;
const t = async (name, fn) => { await fn(); n++; console.log(`PASS  ${name}`); };
// Any network call fails the test, so known keys must be answered from data.js.
globalThis.fetch = () => { throw new Error('unexpected network call'); };

const GENESIS = '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa';

await t('prototype keys are not known keys', async () => {
  assert.equal(await btcExposedSince('constructor', false, 0, 0), null); // no history read, and not treated as known
});
await t('every KNOWN_KEYS entry has a note and a valid date', () => {
  for (const [a, k] of Object.entries(KNOWN_KEYS)) {
    assert.ok(k.note && typeof k.note === 'string', a);
    assert.ok(Number.isFinite(k.since) && k.since > Date.UTC(2009, 0, 1) && k.since < Date.now(), a);
  }
});
await t('genesis is exposed since block 0 (3 Jan 2009)', async () => {
  const s = await btcExposedSince(GENESIS, true, 99999);
  assert.deepEqual(s, { t: Date.UTC(2009, 0, 3, 18, 15, 5), atLeast: false });
  assert.equal(new Date(s.t).toISOString().slice(0, 10), '2009-01-03');
});
await t('fallback BTC figure matches the newest Glassnode row', () => {
  const gn = JSON.parse(readFileSync(new URL('../data/xposure/btc-glassnode.json', import.meta.url)));
  const last = gn.points.at(-1);
  assert.equal(STATS.btcExposed.v, last.btc);
  assert.equal(STATS.btcExposed.asOf, last.d);
  assert.equal(STATS.btcExposed.src, /glassnode\.com/.test(last.src) ? 'Glassnode' : `Glassnode, via ${(h => h[0].toUpperCase() + h.slice(1))(new URL(last.src).hostname.replace(/^www\./, '').split('.').slice(-2, -1)[0])}`);
  const s = gn.points.filter(p => p.structural).at(-1);
  assert.equal(STATS.btcStructural.v, s.structural);
  assert.equal(STATS.btcStructural.asOf, s.d);
  assert.match(s.src, /glassnode\.com/);
});
await t('no stale 6.04M or unlabelled 6.9M figure on the site', () => {
  for (const f of ['index.html', 'app.js', 'data.js', 'xposure.html']) {
    const s = readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
    assert.ok(!/6\.04\s*M|6\.04e6/.test(s), `${f} has 6.04M`);
    assert.ok(!/6\.9\s*M|6\.9e6/.test(s), `${f} has 6.9M`);
  }
});
console.log(`\nSummary: ${n} passed.`);
