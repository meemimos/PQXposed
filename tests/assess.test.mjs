// assess(): offline classification combined with (mocked) live chain data.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { assess } from '../assess.js';
import { KNOWN_KEYS } from '../data.js';
import { mockFetch, stats, SOL_WALLET, SOL_PDA, BTC_P2WPKH, BTC_P2SH, ETH_EOA } from './_mock.mjs';

let m;
afterEach(() => m && m.restore());

test('invalid input returns an error and makes no request', async () => {
  m = mockFetch();
  assert.deepEqual(await assess('not an address'), { a: 'not an address', err: 'Not a recognised Solana, Bitcoin or Ethereum address.' });
  assert.equal((await assess('   ')).err, 'Empty');
  assert.equal(m.calls.length, 0);
});

test('raw BTC public key is exposed without a lookup', async () => {
  m = mockFetch();
  const res = await assess('03678afdb0fe5548271967f1a67130b7105cd6a828e03909a67962e0ea1f61deb6');
  assert.equal(res.exposed, true);
  assert.match(res.note, /not looked up/);
  assert.equal(m.calls.length, 0);
});

test('BTC address that has spent is exposed, with balance from esplora', async () => {
  m = mockFetch({ btc: stats(5e8, 2e8, 3, 7) });
  const res = await assess(BTC_P2WPKH);
  assert.equal(res.live, true);
  assert.equal(res.exposed, true);
  assert.equal(res.bal, 3);
  assert.equal(res.txs, 7);
  assert.equal(m.calls[0].url, `https://mempool.space/api/address/${BTC_P2WPKH}`);
});

test('BTC address that never spent stays hidden; unused gets a note', async () => {
  m = mockFetch({ btc: stats(1e8, 0, 0, 1) });
  let res = await assess(BTC_P2SH);
  assert.equal(res.exposed, false);
  assert.equal(res.note, '');
  m.restore();
  m = mockFetch({ btc: stats(0, 0, 0, 0) });
  res = await assess(BTC_P2SH);
  assert.equal(res.exposed, false);
  assert.match(res.note, /never been used/);
});

test('BTC falls back to blockstream.info when mempool.space is busy', async () => {
  m = mockFetch({ btc: stats(1e8, 1e8, 1, 2), fail: url => url.includes('mempool.space') ? 429 : 0 });
  const res = await assess(BTC_P2SH);
  assert.equal(res.live, true);
  assert.deepEqual(m.calls.map(c => new URL(c.url).host), ['mempool.space', 'blockstream.info']);
});

test('known public keys mark a BTC address exposed even before it spends', async t => {
  const known = Object.keys(KNOWN_KEYS).find(a => /^(1|3|bc1)/.test(a));
  if (!known) return t.skip('no BTC address in KNOWN_KEYS');
  m = mockFetch({ btc: stats(1e8, 0, 0, 1) });
  const res = await assess(known);
  assert.equal(res.keyIn, true);
  assert.equal(res.exposed, true);
});

test('ETH: account with a sent transaction is exposed, contract is not', async () => {
  m = mockFetch({ eth: { balance: 2n * 10n ** 18n, nonce: 5 } });
  let res = await assess(ETH_EOA);
  assert.equal(res.exposed, true);
  assert.equal(res.bal, 2);
  assert.deepEqual(m.calls.map(c => c.body.method).sort(), ['eth_getBalance', 'eth_getCode', 'eth_getTransactionCount']);
  m.restore();
  m = mockFetch({ eth: { balance: 0, nonce: 1, code: '0x6080' } });
  res = await assess(ETH_EOA);
  assert.equal(res.exposed, false);
  assert.equal(res.contract, true);
  m.restore();
  m = mockFetch({ eth: { balance: 0, nonce: 0 } });
  assert.equal((await assess(ETH_EOA)).exposed, false);
});

test('SOL: wallet on curve is exposed, PDA is not', async () => {
  m = mockFetch({ sol: 1.5e9 });
  let res = await assess(SOL_WALLET);
  assert.equal(res.exposed, true);
  assert.equal(res.bal, 1.5);
  res = await assess(SOL_PDA);
  assert.equal(res.exposed, false);
});

test('when every explorer is busy, fall back to what the format says', async () => {
  m = mockFetch({ fail: () => 429 });
  let res = await assess(SOL_WALLET);
  assert.equal(res.live, false);
  assert.equal(res.busy, true);
  assert.equal(res.exposed, true); // address = key
  res = await assess(BTC_P2SH);
  assert.equal(res.busy, true);
  assert.equal(res.exposed, null); // depends on spends we could not read
  assert.match(res.fail, /busy/);
});
