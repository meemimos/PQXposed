// Keeps the PQ readiness scoreboard data honest: known statuses, sources and dates on every entry.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const data = JSON.parse(readFileSync(new URL('../data/readiness/readiness.json', import.meta.url), 'utf8'));
const STATUS = ['live', 'partial', 'building', 'plan', 'none'];
const KIND = ['chain', 'custody', 'wallet', 'infra'];
const day = /^\d{4}-\d{2}-\d{2}$/;

test('every status is explained', () => {
  assert.deepEqual(Object.keys(data.statuses).sort(), [...STATUS].sort());
  assert.match(data.updated, day);
});

test('entries have unique ids, a known status and kind, and short copy', () => {
  const ids = new Set();
  for (const e of data.entries) {
    assert.ok(!ids.has(e.id), `duplicate id ${e.id}`); ids.add(e.id);
    assert.match(e.id, /^[a-z0-9-]+$/);
    assert.ok(STATUS.includes(e.status), `${e.id}: status ${e.status}`);
    assert.ok(KIND.includes(e.kind), `${e.id}: kind ${e.kind}`);
    for (const f of ['name', 'what', 'gap']) assert.ok(e[f] && e[f].length <= 160, `${e.id}: ${f} missing or too long`);
    assert.match(e.checked, day);
    assert.ok(e.checked <= data.updated, `${e.id}: checked after updated`);
  }
});

test('every entry cites a source: https, or a PQIntel page that exists', () => {
  for (const e of data.entries) {
    assert.ok(e.src?.length, `${e.id}: no source`);
    for (const s of e.src) {
      assert.ok(s.t, `${e.id}: source without title`);
      if (s.url.startsWith('/intel/')) assert.ok(existsSync(new URL(`..${s.url}.html`, import.meta.url)), `${e.id}: ${s.url} not found`);
      else assert.match(s.url, /^https:\/\/[a-z0-9.-]+\//, `${e.id}: ${s.url}`);
    }
  }
});
