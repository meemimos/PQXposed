// Testnet addresses must never reach the mainnet explorers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assess } from '../assess.js';

const TESTNET = [
  'tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx',
  'mipcBbFg9gMiCh81Kj8tqqdgoZub1ZJRfn',
  '2MzQwSSnBHWHqSAqtTVQ6v47XtaisrJa1Vc',
];

test('assess() rejects testnet addresses without any network call', async () => {
  const calls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async url => { calls.push(String(url)); throw new Error('network disabled in tests'); };
  try {
    for (const a of TESTNET) {
      const res = await assess(a);
      assert.equal(res.testnet, true, a);
      assert.match(res.err, /testnet/i, a);
      assert.equal(res.chain, undefined, a);
    }
  } finally {
    globalThis.fetch = realFetch;
  }
  assert.deepEqual(calls, []);
});
