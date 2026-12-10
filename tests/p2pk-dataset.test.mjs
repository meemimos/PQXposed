// Generator + dataset integrity. Builds the fixture dataset from a fake Bitcoin Core RPC, then checks
// it, then checks the committed data/p2pk/ dataset if it has been built.
// Run with: node tests/p2pk-dataset.test.mjs
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startFakeCore } from './fixtures/fake-core-rpc.mjs';
import { TIP, KEYS, TIME } from './fixtures/p2pk-blocks.mjs';
import { checkDataset, PINNED_HEIGHT } from './p2pk-integrity.mjs';
import { normalise, hashesOf, issued } from '../scripts/p2pk-lib.mjs';

let n = 0;
const t = async (name, fn) => { await fn(); n++; console.log(`PASS  ${name}`); };
// Async, so the in-process fake RPC server can answer while the generator runs.
const gen = (rpc, out, ...a) => promisify(execFile)(process.execPath, ['scripts/p2pk-dataset.mjs', '--rpc', rpc, '--out', out, ...a]);

const core = await startFakeCore();
const dir = mkdtempSync(join(tmpdir(), 'p2pk-'));
try {
  await t('generator builds the fixture dataset and it passes integrity checks', async () => {
    await gen(core.url, dir, '--to', String(TIP));
    const man = checkDataset(dir, TIP);
    assert.equal(man.height, TIP);
    assert.equal(man.outputs, 7);           // genesis, 1, 2, 9, 170 x2, 171 off-curve
    assert.equal(man.keys, 5);
    assert.equal(man.entries, 10);           // every key under both hash160s
    assert.equal(man.skipped.offCurve, 1);
  });
  await t('a partial (time-boxed) build fails the integrity check', async () => {
    const part = mkdtempSync(join(tmpdir(), 'p2pk-part-'));
    await gen(core.url, part, '--to', '100');
    assert.throws(() => checkDataset(part, TIP), /pinned height/);
  });
  await t('an RPC failure mid-run keeps progress up to the last complete height and exits non-zero', async () => {
    const part = mkdtempSync(join(tmpdir(), 'p2pk-fail-'));
    // Port 9 (discard) refuses connections, so every call fails: nothing processed, exit 1, no manifest.
    await assert.rejects(gen('http://127.0.0.1:9', part, '--to', '5'), e => e.code === 1);
    await gen(core.url, part, '--to', '50');
    const flaky = await startFakeCore({ failFrom: 120 });
    await assert.rejects(gen(flaky.url, part, '--to', String(TIP)), e => e.code === 1);
    flaky.close();
    const man = JSON.parse(readFileSync(join(part, 'manifest.json')));
    assert.ok(man.height >= 50 && man.height < 120, `kept progress (${man.height})`);
    await gen(core.url, part, '--to', String(TIP));
    assert.deepEqual(JSON.parse(readFileSync(join(part, 'manifest.json'))), JSON.parse(readFileSync(join(dir, 'manifest.json'))));
  });
  await t('--tip prints the tip height minus the confirmations', async () => {
    assert.equal((await gen(core.url, dir, '--tip')).stdout.trim(), String(TIP - 6));
    assert.equal((await gen(core.url, dir, '--tip', '--confirmations', '0')).stdout.trim(), String(TIP));
  });
  await t('incremental rebuild is byte-identical to a full build', async () => {
    const inc = mkdtempSync(join(tmpdir(), 'p2pk-inc-'));
    await gen(core.url, inc, '--to', '100');
    await gen(core.url, inc, '--to', String(TIP));
    assert.deepEqual(JSON.parse(readFileSync(join(inc, 'manifest.json'))), JSON.parse(readFileSync(join(dir, 'manifest.json'))));
  });
  await t('p2pk-value sums unspent P2PK outputs, appends one point per height and takes % of issued supply', async () => {
    const out = join(mkdtempSync(join(tmpdir(), 'p2pk-val-')), 'v.json');
    const run = (...a) => promisify(execFile)(process.execPath, ['scripts/p2pk-value.mjs', '--rpc', core.url, '--in', dir, '--out', out, ...a]);
    await run('--batch', '2'); await run();
    const v = JSON.parse(readFileSync(out));
    assert.equal(v.points.length, 1, 'same height replaces, not duplicates');
    const p = v.points[0], scripts = 5; // the 5 fixture keys, each seen in one encoding
    assert.equal(p.h, TIP); assert.equal(p.utxos, scripts); assert.equal(p.btc, 50 * scripts);
    assert.equal(p.supply, 50 * (TIP + 1));
    assert.equal(p.pct, Math.round(scripts / (TIP + 1) * 1e6) / 1e4);
    assert.equal(issued(0), 5_000_000_000n);
    assert.equal(issued(209999), 210000n * 5_000_000_000n);
    assert.equal(issued(210000), 210000n * 5_000_000_000n + 2_500_000_000n);
    assert.equal(issued(979397), 2_012_311_875_000_000n); // 19,687,500 BTC by the 4th halving + 139,398 blocks x 3.125
  });
  await t('hybrid 06/07 keys are kept and indexed by their point; bad lengths are skipped', () => {
    const k = '0411db93e1dcdb8a016b49840f8c53bc1eb68a382e97b1482ecad7b148a6909a5cb2e0eaddfb84ccf9744464f82e160bfa9b8b64f9d4c03f999b8643f656b412a3';
    const y = BigInt('0x' + k.slice(66));
    const hybrid = ((y & 1n) ? '07' : '06') + k.slice(2), wrong = ((y & 1n) ? '06' : '07') + k.slice(2);
    assert.deepEqual(hashesOf(normalise(hybrid)), hashesOf(normalise(k)));
    assert.equal(normalise(wrong).skip, 'badHybridParity');
    assert.equal(normalise('04abcd').skip, 'badLength');
    assert.equal(normalise('05' + k.slice(2)).skip, 'badLength');
  });
} finally { core.close(); }

// The site needs the dataset, so a missing one is a failure, not a skip.
await t('committed data/p2pk dataset exists and passes integrity checks', () => {
  assert.ok(existsSync('data/p2pk/manifest.json'), 'data/p2pk is not built yet: run scripts/p2pk-dataset.mjs against a full node');
  assert.ok(Number.isInteger(PINNED_HEIGHT), 'set PINNED_HEIGHT in tests/p2pk-integrity.mjs to the build height');
  checkDataset('data/p2pk', PINNED_HEIGHT);
});
// Spot checks on the real data: known keys are present under both hash160s with the right first height.
await t('real dataset has genesis, block 1, block 9 and the block 170 (Hal) key at their first heights', () => {
  const look = h => JSON.parse(readFileSync(`data/p2pk/${h.slice(0, 2)}.json`))[h];
  for (const [name, h] of [['genesis', 0], ['b1', 1], ['b2', 2], ['b9', 9], ['hal', 170]]) {
    for (const h160 of hashesOf(normalise(KEYS[name]))) {
      const e = look(h160);
      assert.ok(e, `${name} ${h160} present`);
      assert.ok(e[0].includes(KEYS[name]), `${name} key matches`);
      assert.equal(e[1], h, `${name} first seen at ${h}`);
      assert.equal(e[2], TIME[h], `${name} block time`);
    }
  }
  assert.equal(look('119b098e2e980a229e139a9ed01a469e518e6f26')[1], 1);
  assert.equal(look('f4d294debc9799f1b6e0d15cd696b207ce6df0f9')[1], 1);
});
console.log(`\nSummary: ${n} passed.`);
