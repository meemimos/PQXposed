// Keeps the hand-curated Q-day progress data (data/xposure/qday.json) well formed and sourced.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const q = JSON.parse(readFileSync(new URL('../data/xposure/qday.json', import.meta.url), 'utf8'));
const day = /^\d{4}-\d{2}-\d{2}$/, https = /^https:\/\/[a-z0-9.-]+\//;

test('points have dates, positive counts and a name, in date order', () => {
  for (const k of ['estimates', 'alt', 'chips', 'keys']) {
    let last = '';
    for (const p of q[k]) {
      assert.match(p.d, day, `${k}: ${p.d}`);
      assert.ok(p.d >= last, `${k} not in date order at ${p.d}`); last = p.d;
      assert.ok(p.d <= q.updated, `${k}: ${p.d} is after updated`);
      assert.ok(p.by, `${k}: missing by`);
      if (k === 'keys') assert.ok(p.bits > 0 && p.bits <= q.target);
      else assert.ok(Number.isInteger(p.q) && p.q >= 10 && p.q <= 1e8, `${k}: ${p.q} outside the chart's 10 to 100M range`);
    }
  }
});

test('every estimate and key record cites an https source', () => {
  for (const p of [...q.estimates, ...q.alt, ...q.keys]) assert.match(p.src, https, p.by);
  assert.match(q.chipsSrc, https);
});
