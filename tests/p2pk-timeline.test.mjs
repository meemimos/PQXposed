import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { timeline } from '../scripts/p2pk-timeline.mjs';

const committed = JSON.parse(readFileSync('data/xposure/p2pk-timeline.json', 'utf8'));
const man = JSON.parse(readFileSync('data/p2pk/manifest.json', 'utf8'));

test('committed P2PK timeline matches the committed dataset', () => {
  assert.deepEqual(committed, timeline('data/p2pk'));
});
test('P2PK timeline totals add up to the manifest', () => {
  assert.equal(committed.height, man.height);
  assert.equal(committed.keys, man.keys);
  assert.equal(committed.points.at(-1).total, man.keys);
  committed.points.forEach((p, i, a) => {
    assert.match(p.m, /^\d{4}-\d\d$/);
    assert.ok(p.n >= 0 && p.h <= man.height);
    if (i) { assert.ok(p.m > a[i - 1].m); assert.equal(p.total, a[i - 1].total + p.n); }
  });
});

import { stats } from '../scripts/p2pk-timeline.mjs';
const pub = JSON.parse(readFileSync('data/xposure/p2pk-stats.json', 'utf8'));
test('public P2PK stats match the dataset and hold counts only', () => {
  assert.deepEqual(pub, stats(timeline('data/p2pk'), man));
  assert.equal(pub.keys, man.keys);
  assert.ok(pub.satoshiEra.keys > 0 && pub.satoshiEra.keys < pub.keys);
  assert.ok(pub.lastMonth.m < pub.asOf);
  assert.equal(pub.byYear.at(-1).total, pub.keys);
  // No hash160s, keys or addresses: nothing long and hex-like or base58-like beyond the block hash.
  const text = JSON.stringify({ ...pub, blockHash: '' });
  assert.doesNotMatch(text, /[0-9a-f]{40}|[13][1-9A-HJ-NP-Za-km-z]{25,34}/);
});
