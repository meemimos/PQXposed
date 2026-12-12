// Browser test: no known-keys fetch at page load, P2PK result display, and the grey "Couldn't verify" state.
// Needs Playwright with Chromium. Run with: node tests/e2e/p2pk.e2e.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtempSync, readFileSync, existsSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, extname } from 'node:path';
import { startFakeCore } from '../fixtures/fake-core-rpc.mjs';
import { ADDR, TIP } from '../fixtures/p2pk-blocks.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const FIX = JSON.parse(readFileSync(new URL('../fixtures/esplora-scripthash-348dc4.json', import.meta.url)));
const EMPTY = { chain_stats: { funded_txo_count: 0, funded_txo_sum: 0, spent_txo_count: 0, spent_txo_sum: 0, tx_count: 0 }, mempool_stats: { funded_txo_count: 0, funded_txo_sum: 0, spent_txo_count: 0, spent_txo_sum: 0, tx_count: 0 } };

// Fixture dataset from the real generator.
const core = await startFakeCore();
const data = mkdtempSync(join(tmpdir(), 'p2pk-'));
await promisify(execFile)(process.execPath, ['scripts/p2pk-dataset.mjs', '--rpc', core.url, '--out', data, '--to', String(TIP)]);
core.close();

// Static server for the repo; /data/p2pk/* comes from the fixture build.
let shardStatus = 200;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const srv = createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const m = p.match(/^\/data\/p2pk\/([0-9a-f]{2}\.json)$/);
  if (m && shardStatus !== 200) { res.writeHead(shardStatus); return res.end(); }
  const f = m ? join(data, m[1]) : join(process.cwd(), p === '/' ? 'index.html' : p);
  if (!existsSync(f) || statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': TYPES[extname(f)] || 'application/octet-stream' });
  res.end(readFileSync(f));
});
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const origin = `http://127.0.0.1:${srv.address().port}`;

const browser = await chromium.launch();
let n = 0;
const t = async (name, fn) => { await fn(); n++; console.log(`PASS  ${name}`); };
async function page() {
  const p = await browser.newPage();
  const seen = [];
  p.on('request', r => seen.push(r.url()));
  await p.route(u => !u.href.startsWith(origin), r => {
    const u = r.request().url();
    if (u.includes(`/scripthash/${FIX.scripthash}`)) return r.fulfill({ json: FIX });
    if (/\/api\/(address|scripthash)\//.test(u)) return r.fulfill({ json: EMPTY });
    return r.abort();
  });
  await p.goto(origin + '/');
  await p.waitForLoadState('networkidle');
  return { p, seen };
}
const scan = async (p, a) => { await p.fill('#addr', a); await p.click('#go'); };
try {
  await t('no known-keys dataset fetch at page load', async () => {
    const { p, seen } = await page();
    assert.equal(seen.filter(u => u.includes('/data/p2pk/')).length, 0);
    await p.close();
  });
  await t('block 1 address shows Xposed, P2PK reason, P2PK balance line and Jan 2009', async () => {
    const { p, seen } = await page();
    await scan(p, ADDR.b1);
    await p.waitForSelector('#out .stamp');
    const txt = await p.textContent('#out');
    assert.match(txt, /P2PK output/);
    assert.match(txt, /pay-to-public-key \(P2PK\) output/);
    assert.match(txt, /P2PK outputs 50\.00005777 BTC/);
    assert.match(txt, /p2pk\/\/block 1 · Jan 2009\/\/satoshi-era/);
    await p.waitForFunction(() => /Jan 2009/.test(document.getElementById('timer')?.textContent || ''));
    assert.equal(seen.filter(u => u.includes('/data/p2pk/')).length, 1, 'exactly one shard fetched');
    await p.close();
  });
  await t('failed shard fetch shows the grey "Couldn\'t verify" state, never Hidden', async () => {
    shardStatus = 503;
    const { p } = await page();
    await scan(p, ADDR.b2);
    await p.waitForSelector('#out .vbar--na:not(.vbar--busy)', { timeout: 15000 });
    const txt = await p.textContent('#out');
    assert.match(txt, /Can't tell yet:/);
    assert.match(txt, /we couldn't reach the data we need/i);
    assert.doesNotMatch(txt, /Hidden for now|Safe for now/);
    assert.equal(await p.getAttribute('#out .vbar--na', 'role'), 'status');
    assert.ok(await p.isVisible('#retry'));
    assert.match(await p.textContent('#out details'), /Known-keys lookup failed/);
    shardStatus = 200;
    await p.click('#retry');
    await p.waitForSelector('#out .stamp', { timeout: 15000 });
    await p.close();
  });
} finally { await browser.close(); srv.close(); }
console.log(`\nSummary: ${n} passed.`);
