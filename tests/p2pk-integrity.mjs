// Integrity checks for a built P2PK dataset directory. Used on the fixture build and on data/p2pk/.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { normalise, hashesOf, sha256 } from '../scripts/p2pk-lib.mjs';

// Per-shard size budget (bytes, uncompressed JSON). Provisional until the first full build reports
// its real maxShardBytes; then pin this to roughly 1.25x that figure.
export const SHARD_BUDGET = 1_500_000;
// The height the committed data/p2pk/ must be built to. Set it with the first full build and on each refresh,
// so a half-built chunk (from --max-seconds) can't pass.
export const PINNED_HEIGHT = null;

export function checkDataset(dir, expectHeight) {
  const man = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
  assert.ok(Number.isInteger(expectHeight), 'expected build height is pinned');
  assert.equal(man.target, expectHeight, 'manifest was built towards the pinned height');
  assert.equal(man.height, expectHeight, `build is complete (reached ${man.height} of ${expectHeight})`);
  const ids = Object.keys(man.shards);
  assert.equal(ids.length, 256, 'exactly 256 shards');
  let entries = 0;
  for (const id of ids) {
    const raw = readFileSync(join(dir, `${id}.json`));
    assert.equal(sha256(raw).toString('hex'), man.shards[id], `shard ${id} matches its pinned sha256`);
    assert.ok(raw.length <= SHARD_BUDGET, `shard ${id} is ${raw.length} bytes, over the ${SHARD_BUDGET} budget`);
    for (const [h160, [keys, h, t]] of Object.entries(JSON.parse(raw))) {
      assert.match(h160, /^[0-9a-f]{40}$/);
      assert.equal(h160.slice(0, 2), id, `${h160} is in the right shard`);
      assert.ok(Array.isArray(keys) && keys.length > 0, `${h160} has keys`);
      assert.ok(Number.isInteger(h) && h >= 0 && h <= man.height && Number.isInteger(t) && t >= 1231006505, `${h160} has a height and block time`);
      for (const k of keys) {
        const pt = normalise(k);
        assert.ok(!pt.skip, `${h160}: key ${k.slice(0, 12)}… is valid`);
        assert.ok(hashesOf(pt).includes(h160), `${h160}: hash160 of key ${k.slice(0, 12)}… matches`);
      }
      entries++;
    }
  }
  assert.equal(entries, man.entries, 'entry count matches the manifest');
  return man;
}
