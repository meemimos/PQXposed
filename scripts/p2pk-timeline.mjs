// Monthly timeline of P2PK keys, from the committed known-keys dataset (data/p2pk/).
// A key counts from the first block where it showed up in a P2PK output. Each key is in two
// entries (compressed and uncompressed hash160), so keys are de-duplicated by curve point.
// Output: data/xposure/p2pk-timeline.json, { height, keys, points: [{ m: 'YYYY-MM', h, n, total }] }
// where h is the last block height up to that month that added a key, n is new keys that month (0 if none).
// Also writes data/xposure/p2pk-stats.json: public summary counts for researchers and for the site's
// stat lines (checker badge, OG image, PQIntel). Counts only, never addresses or keys.
// Usage: node scripts/p2pk-timeline.mjs [--in data/p2pk] [--out data/xposure/p2pk-timeline.json] [--stats data/xposure/p2pk-stats.json]
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

// x coordinate + y parity identifies a point, with no curve maths needed.
const pointId = k => {
  const p = k.slice(0, 2);
  if (p === '02' || p === '03') return k.slice(2, 66) + (p === '03' ? 1 : 0);
  return k.slice(2, 66) + (parseInt(k.at(-1), 16) & 1);
};

export function timeline(dir) {
  const man = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
  const first = new Map(); // point -> [height, time]
  for (const id of Object.keys(man.shards)) {
    for (const [keys, h, t] of Object.values(JSON.parse(readFileSync(join(dir, `${id}.json`), 'utf8')))) {
      for (const k of keys) {
        const pid = pointId(k), cur = first.get(pid);
        if (!cur || h < cur[0]) first.set(pid, [h, t]);
      }
    }
  }
  const months = new Map();
  let top = [0, 0]; // newest key [height, time], to estimate when the build height was mined
  for (const [h, t] of first.values()) {
    if (h > top[0]) top = [h, t];
    const m = new Date(t * 1000).toISOString().slice(0, 7), cur = months.get(m);
    if (cur) { cur.n++; cur.h = Math.max(cur.h, h); } else months.set(m, { m, h, n: 1 });
  }
  // Every month from the first to the last, so the x axis is linear in time (quiet months get n: 0).
  const ms = [...months.keys()].sort(), points = [];
  let total = 0, h = 0;
  for (let d = new Date(ms[0] + '-01T00:00:00Z'), end = ms.at(-1); ; d.setUTCMonth(d.getUTCMonth() + 1)) {
    const m = d.toISOString().slice(0, 7), p = months.get(m);
    if (p) h = p.h;
    points.push({ m, h, n: p ? p.n : 0, total: total += p ? p.n : 0 });
    if (m === end) break;
  }
  // Not in the JSON: the build block's month, estimated at 10 minutes a block past the newest key.
  const asOf = new Date((top[1] + (man.height - top[0]) * 600) * 1000).toISOString().slice(0, 7);
  return Object.defineProperty({ note: 'Built from data/p2pk by scripts/p2pk-timeline.mjs. Key counts only: no balances.', height: man.height, blockHash: man.blockHash, keys: first.size, points }, 'asOf', { value: asOf });
}

// Satoshi's last public post was in December 2010; keys first seen before 2011 count as Satoshi-era.
export const SATOSHI_ERA_END = '2011-01';
export function stats(tl, man) {
  const pts = tl.points, done = pts.filter(p => p.m < tl.asOf), last = done.at(-1);
  const byYear = [];
  for (const p of pts) {
    const y = +p.m.slice(0, 4), cur = byYear.at(-1);
    if (cur?.y === y) { cur.n += p.n; cur.total = p.total; } else byYear.push({ y, n: p.n, total: p.total });
  }
  return {
    note: 'Bitcoin keys exposed in pay-to-public-key (P2PK) outputs. Counts only: no addresses, keys or balances. Built by scripts/p2pk-timeline.mjs from data/p2pk.',
    license: 'MIT', source: 'https://github.com/meemimos/pqxposed/tree/main/data/p2pk',
    height: tl.height, blockHash: tl.blockHash, asOf: tl.asOf,
    keys: tl.keys, outputs: man.outputs, firstMonth: pts[0].m,
    satoshiEra: { before: SATOSHI_ERA_END, keys: pts.filter(p => p.m < SATOSHI_ERA_END).at(-1)?.total ?? 0 },
    lastMonth: last ? { m: last.m, n: last.n, total: last.total } : null,
    byYear,
    timeline: '/data/xposure/p2pk-timeline.json',
  };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const arg = (f, d) => { const i = process.argv.indexOf(f); return i > 0 ? process.argv[i + 1] : d; };
  const dir = arg('--in', 'data/p2pk'), out = timeline(dir);
  writeFileSync(arg('--out', 'data/xposure/p2pk-timeline.json'), JSON.stringify(out) + '\n');
  const st = stats(out, JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')));
  writeFileSync(arg('--stats', 'data/xposure/p2pk-stats.json'), JSON.stringify(st, null, 1) + '\n');
  console.error(`${out.keys} keys over ${out.points.length} months, to height ${out.height} (~${out.asOf}). Last full month ${st.lastMonth?.m}: +${st.lastMonth?.n}.`);
}
