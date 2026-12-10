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
