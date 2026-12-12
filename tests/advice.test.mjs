// Tailored safety advice: each exposure state from assess() maps to its own advice.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { assess } from '../assess.js';
import { ADVICE, PLAYBOOK, adviceState, adviceFor } from '../data.js';
import { mockFetch, stats, SOL_WALLET, SOL_PDA, BTC_P2WPKH, BTC_P2SH, ETH_EOA } from './_mock.mjs';

const TAPROOT = 'bc1p5cyxnuxmeuwuvkwfem96lqzszd02n6xdcjrs20cac6yqjjwudpxqkedrcr';
const P2PKH = '1FeexV6bAHb8ybZjqQMjJrcCrHGW9sb6uF';
const P2WSH = 'bc1qgdjqv0av3q56jvd82tkdjpy7gdp9ut8tlqmgrpmv24sq90ecnvqqjwvw97';
let m;
afterEach(() => m && m.restore());

const check = async (a, mock) => { m = mockFetch(mock); const res = await assess(a); m.restore(); m = null; return res; };

test('Taproot with funds: send to a fresh bc1q, not another bc1p', async () => {
  const res = await check(TAPROOT, { btc: stats(5e8, 0, 0, 1) });
  assert.deepEqual(adviceState(res), ['taproot']);
  assert.match(adviceFor(res).steps[0], /fresh bc1q address, not another bc1p/);
});

test('reused P2WPKH that has spent: move to a fresh address and never reuse it', async () => {
  const res = await check(BTC_P2WPKH, { btc: stats(5e8, 2e8, 3, 7) });
  assert.deepEqual(adviceState(res), ['reusedSpent']);
  assert.equal(adviceFor(res).steps[0], ADVICE.reusedSpent);
});

test('reused P2PKH that has spent gets the same advice', async () => {
  const res = await check(P2PKH, { btc: stats(9e8, 1e8, 1, 4) });
  assert.equal(res.r.type, 'Legacy (P2PKH)');
  assert.deepEqual(adviceState(res), ['reusedSpent']);
});

test('Ethereum account that has sent: use a new account', async () => {
  const res = await check(ETH_EOA, { eth: { balance: 2n * 10n ** 18n, nonce: 5 } });
  assert.deepEqual(adviceState(res), ['ethSent']);
  assert.match(adviceFor(res).steps[0], /new account/);
});

test('hidden-key address: safe until spent, then spend everything at once', async () => {
  const btc = await check(BTC_P2WPKH, { btc: stats(5e8, 0, 0, 1) });
  assert.deepEqual(adviceState(btc), ['hidden']);
  assert.match(adviceFor(btc).steps[0], /safe until you spend.*spend everything at once/);
  const eth = await check(ETH_EOA, { eth: { balance: 1, nonce: 0 } });
  assert.deepEqual(adviceState(eth), ['hidden']);
});

test('empty but exposed address: do not receive there again', async () => {
  const btc = await check(BTC_P2WPKH, { btc: stats(5e8, 5e8, 2, 3) });
  assert.equal(btc.bal, 0);
  assert.deepEqual(adviceState(btc), ['emptyExposed']);
  assert.match(adviceFor(btc).steps[0], /Don't receive funds here again/);
  const eth = await check(ETH_EOA, { eth: { balance: 0, nonce: 3 } });
  assert.deepEqual(adviceState(eth), ['emptyExposed']);
  // An empty or never-used Taproot address has nothing to send, so the Taproot line is left out.
  for (const mock of [{ btc: stats(1e8, 1e8, 1, 2) }, { btc: stats(0, 0, 0, 0) }]) {
    const tr = await check(TAPROOT, mock);
    assert.equal(tr.bal, 0);
    assert.deepEqual(adviceState(tr), ['emptyExposed']);
    assert.deepEqual(adviceFor(tr).steps, [ADVICE.emptyExposed, ...PLAYBOOK.BTC]);
    assert.ok(!adviceFor(tr).steps.some(s => /Send these funds/.test(s)));
  }
  assert.deepEqual(adviceState({ state: 'taproot_exposed', bal: 0 }), []);
});

test('Taproot with funds, or with an unknown balance, still gets the send-to-bc1q line', async () => {
  const funded = await check(TAPROOT, { btc: stats(5e8, 1e8, 1, 3) });
  assert.deepEqual(adviceState(funded), ['taproot']);
  const busy = await check(TAPROOT, { fail: () => 503 });
  assert.equal(busy.bal, null);
  assert.deepEqual(adviceState(busy), ['taproot']);
});

test('empty Solana wallet keeps the chain playbook: every Solana wallet is exposed', async () => {
  const sol = await check(SOL_WALLET, { sol: 0 });
  assert.equal(sol.bal, 0);
  assert.equal(sol.exposed, true);
  assert.deepEqual(adviceState(sol), []);
  assert.deepEqual(adviceFor(sol), { tailored: 0, steps: PLAYBOOK.SOL });
  const pda = await check(SOL_PDA, { sol: 0 });
  assert.deepEqual(adviceState(pda), []);
});

test('spent P2SH and P2WSH get the reused-address advice, like P2PKH and P2WPKH', async () => {
  for (const [a, type] of [[BTC_P2SH, 'Script hash (P2SH)'], [P2WSH, 'SegWit script (P2WSH)']]) {
    const res = await check(a, { btc: stats(5e8, 2e8, 3, 7) });
    assert.equal(res.r.type, type);
    assert.equal(res.spent, true);
    assert.deepEqual(adviceState(res), ['reusedSpent'], a);
    assert.deepEqual(adviceFor(res), { tailored: 1, steps: [ADVICE.reusedSpent, ...PLAYBOOK.BTC] }, a);
    const unspent = await check(a, { btc: stats(5e8, 0, 0, 2) });
    assert.deepEqual(adviceState(unspent), ['hidden'], a);
    const empty = await check(a, { btc: stats(5e8, 5e8, 3, 7) });
    assert.equal(empty.bal, 0);
    assert.deepEqual(adviceState(empty), ['emptyExposed'], a);
  }
});

test('states with no tailored advice fall back to the chain playbook', async () => {
  for (const [a, mock] of [[SOL_WALLET, { sol: 5e9 }], [SOL_PDA, {}], [ETH_EOA, { eth: { balance: 0, nonce: 1, code: '0x6080' } }]]) {
    const res = await check(a, mock);
    assert.deepEqual(adviceState(res), [], a);
    assert.deepEqual(adviceFor(res), { tailored: 0, steps: PLAYBOOK[res.chain] }, a);
  }
});

test('failed lookup gives no tailored advice beyond what the format proves', async () => {
  const res = await check(BTC_P2WPKH, { fail: () => 503 });
  assert.equal(res.exposed, null);
  assert.deepEqual(adviceState(res), []);
  assert.equal(adviceFor(res).steps.length, PLAYBOOK.BTC.length);
});

test('errors and empty input give no advice', () => {
  assert.deepEqual(adviceState({ a: 'x', err: 'nope' }), []);
  assert.deepEqual(adviceState(null), []);
  assert.deepEqual(adviceFor({ a: 'x', err: 'nope' }), { tailored: 0, steps: [] });
});

test('tailored advice comes first, followed by the full chain playbook', async () => {
  const res = await check(TAPROOT, { btc: stats(5e8, 0, 0, 1) });
  const a = adviceFor(res);
  assert.equal(a.tailored, 1);
  assert.deepEqual(a.steps.slice(1), PLAYBOOK.BTC);
});

test('the taproot_exposed state from assess() maps to the Taproot advice', async () => {
  assert.equal(ADVICE.taproot_exposed, ADVICE.taproot);
  const res = await check(TAPROOT, { btc: stats(5e8, 0, 0, 1) });
  assert.deepEqual(adviceState({ ...res, state: 'taproot_exposed' }), ['taproot']);
  // Even without the address-type check, the state alone picks the Taproot advice.
  const viaState = { a: TAPROOT, chain: 'BTC', exposed: true, bal: 5, state: 'taproot_exposed', r: { chain: 'BTC', type: 'Unknown', st: 'hot' } };
  assert.deepEqual(adviceState(viaState), ['taproot']);
  assert.match(adviceFor(viaState).steps[0], /fresh bc1q address, not another bc1p/);
  assert.deepEqual(adviceFor({ state: 'taproot_exposed' }).steps, [ADVICE.taproot, ...PLAYBOOK.BTC]);
  assert.deepEqual(Object.keys(PLAYBOOK), ['BTC', 'ETH', 'SOL']);
  assert.ok(Object.values(PLAYBOOK).every(v => Array.isArray(v) && v.every(x => typeof x === 'string')), 'PLAYBOOK shape unchanged');
});

test('a state-specific playbook (PLAYBOOK[r.st]) wins over the chain playbook', async () => {
  const res = await check(TAPROOT, { btc: stats(5e8, 0, 0, 1) });
  const state = { ...res, r: { ...res.r, st: 'taproot_exposed' } };
  assert.deepEqual(adviceFor(state).steps, [ADVICE.taproot, ...PLAYBOOK.BTC], 'no state entry yet: chain playbook');
  PLAYBOOK.taproot_exposed = ['Move these coins to a fresh bc1q address.', 'Stop receiving to bc1p addresses.'];
  try {
    assert.deepEqual(adviceState(state), ['taproot']);
    assert.deepEqual(adviceFor(state), { tailored: 1, steps: [ADVICE.taproot, ...PLAYBOOK.taproot_exposed] });
    assert.deepEqual(adviceFor(res).steps.slice(1), PLAYBOOK.BTC, 'plain hot state still gets the chain playbook');
    assert.deepEqual(adviceFor({ ...res, state: 'taproot_exposed' }).steps.slice(1), PLAYBOOK.taproot_exposed, 'top-level state works too');
  } finally { delete PLAYBOOK.taproot_exposed; }
  // Inherited keys such as toString never count as a playbook.
  assert.deepEqual(adviceFor({ ...res, r: { ...res.r, st: 'toString' } }).steps.slice(1), PLAYBOOK.BTC);
});
