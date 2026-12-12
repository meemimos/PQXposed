// Taproot (P2TR) keeps st 'hot' and adds kind 'taproot' to pick its playbook, checked against the BIP-350 test vectors.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { classify } from '../core.js';
import { assess } from '../assess.js';
import { PLAYBOOK } from '../data.js';
import { mockFetch, stats, SOL_WALLET, SOL_PDA, BTC_P2WPKH, BTC_P2SH, ETH_EOA } from './_mock.mjs';

const P2TR = 'bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vqzk5jj0'; // BIP-350 valid, mainnet
const P2TR_BIP86 = 'bc1p5cyxnuxmeuwuvkwfem96lqzszd02n6xdcjrs20cac6yqjjwudpxqkedrcr';

let m;
afterEach(() => m && m.restore());

test('valid mainnet P2TR addresses stay hot and carry kind taproot', async () => {
  for (const a of [P2TR, P2TR_BIP86, P2TR_BIP86.toUpperCase()]) {
    const r = await classify(a);
    assert.equal(r.chain, 'BTC', a);
    assert.equal(r.type, 'Taproot (P2TR)', a);
    assert.equal(r.st, 'hot', a);
    assert.equal(r.kind, 'taproot', a);
  }
});

test('valid non-mainnet and non-v1 BIP-350 segwit vectors are not reported as Taproot', async () => {
  // Valid bech32m addresses on testnet, or with other witness versions, must never be marked as Taproot.
  for (const a of [
    'tb1pqqqqp399et2xygdj5xreqhjjvcmzhxw4aywxecjdzew6hylgvsesf3hn0c', // testnet v1, 32 bytes
    'bc1pw508d6qejxtdg4y5r3zarvary0c5xw7kw508d6qejxtdg4y5r3zarvary0c5xw7kt5nd6y', // v1, 40 bytes
    'BC1SW50QGDZ25J', // v16, 2 bytes
    'bc1zw508d6qejxtdg4y5r3zarvaryvaxxpcs', // v2, 16 bytes
  ]) {
    const r = await classify(a);
    assert.ok(r.err, a);
    assert.notEqual(r.kind, 'taproot', a);
  }
  const v0 = await classify('BC1QW508D6QEJXTDG4Y5R3ZARVARY0C5XW7KV8F3T4');
  assert.equal(v0.type, 'Native SegWit (P2WPKH)');
});

const BIP350_INVALID = [
  ['Invalid human-readable part', 'tc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vq5zuyut'],
  ['Invalid checksum (bech32 instead of bech32m), v1', 'bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vqh2y7hd'],
  ['Invalid checksum (bech32 instead of bech32m), testnet v2', 'tb1z0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vqglt7rf'],
  ['Invalid checksum (bech32 instead of bech32m), v16', 'BC1S0XLXVLHEMJA6C4DQV22UAPCTQUPFHLXM9H8Z3K2E72Q4K9HCZ7VQ54WELL'],
  ['Invalid checksum (bech32m instead of bech32), v0', 'bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kemeawh'],
  ['Invalid checksum (bech32m instead of bech32), testnet v0', 'tb1q0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vq24jc47'],
  ['Invalid character in checksum', 'bc1p38j9r5y49hruaue7wxjce0updqjuyyx0kh56v8s25huc6995vvpql3jow4'],
  ['Invalid witness version', 'BC130XLXVLHEMJA6C4DQV22UAPCTQUPFHLXM9H8Z3K2E72Q4K9HCZ7VQ7ZWS8R'],
  ['Invalid program length (1 byte)', 'bc1pw5dgrnzv'],
  ['Invalid program length (41 bytes)', 'bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7v8n0nx0muaewav253zgeav'],
  ['Invalid program length for witness version 0', 'BC1QR508D6QEJXTDG4Y5R3ZARVARYV98GJ9P'],
  ['Mixed case', 'tb1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vq47Zagq'],
  ['Mixed case, mainnet P2TR', 'bc1p5cyxnuxmeuwuvkwfem96lqzszd02n6xdcjrs20cac6yqjjwudpxqkedrcR'],
  ['Zero padding of more than 4 bits', 'bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7v07qwwzcrf'],
  ['Non-zero padding in 8-to-5 conversion', 'tb1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vpggkg4j'],
  ['Empty data section', 'bc1gmk9yu'],
];

test('every BIP-350 invalid segwit address is rejected, not treated as testnet or Taproot', async () => {
  for (const [why, a] of BIP350_INVALID) {
    const r = await classify(a);
    assert.ok(r && typeof r.err === 'string' && r.err.length > 0, `${why}: ${a} -> ${JSON.stringify(r)}`);
    assert.equal(r.chain, undefined, why);
    assert.equal(r.type, undefined, why);
    assert.equal(r.st, undefined, why);
    assert.notEqual(r.testnet, true, `${why}: must not be reported as testnet`);
  }
});

test('assess(): Taproot is exposed even when it has never spent, and carries kind taproot', async () => {
  m = mockFetch({ btc: stats(2e8, 0, 0, 1) }); // funded, never spent
  const res = await assess(P2TR);
  assert.equal(res.r.st, 'hot');
  assert.equal(res.r.kind, 'taproot');
  assert.equal(res.keyIn, true);
  assert.equal(res.exposed, true);
  assert.equal(res.spent, false);
  assert.equal(res.bal, 2);
});

test('assess(): Taproot stays exposed when the explorers are busy', async () => {
  m = mockFetch({ fail: () => 429 });
  const res = await assess(P2TR);
  assert.equal(res.live, false);
  assert.equal(res.r.st, 'hot');
  assert.equal(res.r.kind, 'taproot');
  assert.equal(res.exposed, true);
});

test('assess(): invalid Taproot input returns an error and makes no request', async () => {
  m = mockFetch();
  const res = await assess('bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vqh2y7hd');
  assert.ok(res.err);
  assert.equal(m.calls.length, 0);
});

test('existing states do not change', async () => {
  const expected = [
    ['03678afdb0fe5548271967f1a67130b7105cd6a828e03909a67962e0ea1f61deb6', 'Raw public key (P2PK)', 'hot'],
    ['1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa', 'Legacy (P2PKH)', 'cond'],
    [BTC_P2SH, 'Script hash (P2SH)', 'cond'],
    [BTC_P2WPKH, 'Native SegWit (P2WPKH)', 'cond'],
    ['bc1qgdjqv0av3q56jvd82tkdjpy7gdp9ut8tlqmgrpmv24sq90ecnvqqjwvw97', 'SegWit script (P2WSH)', 'cond'],
    [ETH_EOA, 'Externally owned account or contract', 'cond'],
    [SOL_WALLET, 'Ed25519 wallet (on curve)', 'hot'],
    [SOL_PDA, 'Program-derived address (off curve)', 'safe'],
  ];
  for (const [a, type, st] of expected) {
    const r = await classify(a);
    assert.equal(r.type, type, a);
    assert.equal(r.st, st, a);
  }
  // Unspent P2WPKH stays hidden; spent P2WPKH is exposed; Solana wallet stays exposed.
  m = mockFetch({ btc: stats(1e8, 0, 0, 1) });
  let res = await assess(BTC_P2WPKH);
  assert.equal(res.r.st, 'cond');
  assert.equal(res.exposed, false);
  m.restore();
  m = mockFetch({ btc: stats(1e8, 1e8, 1, 2) });
  res = await assess(BTC_P2WPKH);
  assert.equal(res.exposed, true);
  m.restore();
  m = mockFetch({ sol: 1e9 });
  res = await assess(SOL_WALLET);
  assert.equal(res.r.st, 'hot');
  assert.equal(res.exposed, true);
  res = await assess(SOL_PDA);
  assert.equal(res.r.st, 'safe');
  assert.equal(res.exposed, false);
});

test('PLAYBOOK has Taproot steps, and other states keep their chain playbook', () => {
  assert.ok(Array.isArray(PLAYBOOK.taproot) && PLAYBOOK.taproot.length > 0);
  for (const [chain, st] of [['BTC', 'cond'], ['BTC', 'hot'], ['ETH', 'cond'], ['SOL', 'hot'], ['SOL', 'safe']]) {
    assert.equal(PLAYBOOK[st], undefined);
    assert.ok(Array.isArray(PLAYBOOK[chain]));
  }
  // The chain playbook must exist and not be empty; its wording is not pinned here.
  assert.ok(PLAYBOOK.BTC.length > 0);
  for (const s of PLAYBOOK.BTC) assert.equal(typeof s, 'string');
  for (const s of PLAYBOOK.taproot) assert.doesNotMatch(s, /—/);
});
