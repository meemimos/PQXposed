// Browser test: verdict banner, share link, copy summary, clipboard fallback, secret fragments, analytics and the 60 s redraw.
// Explorers and prices are faked, so it needs no network. Needs Playwright with Chromium. Run with: node tests/e2e/share.e2e.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';
import { SOL_PDA, BTC_P2WPKH } from '../_mock.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const TAPROOT = 'bc1p5cyxnuxmeuwuvkwfem96lqzszd02n6xdcjrs20cac6yqjjwudpxqkedrcr';
const MAY_2023 = 1684108800; // 2023-05-15 UTC
const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const SECRETS = {
  'WIF key': 'K' + Array.from({ length: 51 }, (_, i) => B58[(i * 7 + 3) % 58]).join(''),
  'xprv': 'xprv' + Array.from({ length: 107 }, (_, i) => B58[(i * 5 + 1) % 58]).join(''),
  'seed phrase': 'abandon ability able about above absent absorb abstract absurd abuse access accident',
  'BIP38 encrypted key': '6P' + Array.from({ length: 56 }, (_, i) => B58[(i * 3 + 5) % 58]).join(''),
  'mini key, 22 chars': 'S' + Array.from({ length: 21 }, (_, i) => B58[(i * 11 + 2) % 58]).join(''),
  'mini key, 30 chars': 'S' + Array.from({ length: 29 }, (_, i) => B58[(i * 13 + 4) % 58]).join(''),
  'seed, 3 words, spaces': 'abandon ability able',
  'seed, 3 words, plus signs': 'abandon+ability+able',
  'seed, 3 words, %20': 'abandon%20ability%20able',
  'yprv': 'yprv' + Array.from({ length: 107 }, (_, i) => B58[(i * 5 + 2) % 58]).join(''),
  'zprv': 'zprv' + Array.from({ length: 107 }, (_, i) => B58[(i * 5 + 3) % 58]).join(''),
  'tprv': 'tprv' + Array.from({ length: 107 }, (_, i) => B58[(i * 5 + 4) % 58]).join(''),
};

// Static server that sends the same headers as vercel.json (CSP included), minus upgrade-insecure-requests which breaks plain http.
const vercel = JSON.parse(readFileSync('vercel.json', 'utf8'));
const csp = vercel.headers[0].headers.find(h => h.key === 'Content-Security-Policy').value.replace('; upgrade-insecure-requests', '');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const srv = createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const f = join(process.cwd(), p === '/' ? 'index.html' : p);
  if (!existsSync(f) || statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': TYPES[extname(f)] || 'application/octet-stream', 'content-security-policy': csp });
  res.end(readFileSync(f));
});
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const origin = `http://127.0.0.1:${srv.address().port}`;

const stats = (funded, spent = 0) => ({ chain_stats: { funded_txo_count: funded ? 1 : 0, funded_txo_sum: funded, spent_txo_count: spent ? 1 : 0, spent_txo_sum: spent, tx_count: funded ? 1 : 0 }, mempool_stats: { funded_txo_count: 0, funded_txo_sum: 0, spent_txo_count: 0, spent_txo_sum: 0, tx_count: 0 } });
const TX = [{ txid: 'aa'.repeat(32), status: { block_time: MAY_2023 }, vin: [] }];

const browser = await chromium.launch();
let n = 0;
const t = async (name, fn) => { await fn(); n++; console.log(`PASS  ${name}`); };

// A page with fake explorers. ctl.down aborts every explorer call; ctl.gate (a promise) holds explorer answers; ctl.priceGate holds the price answer.
async function open(hash = '', { ctl = {}, init, viewport = { width: 1280, height: 900 }, install = false } = {}) {
  const context = await browser.newContext({ viewport });
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin });
  const p = await context.newPage();
  if (init) await p.addInitScript(init);
  if (install) await p.clock.install();
  const seen = [];
  p.on('request', r => seen.push(r.url() + ' ' + (r.postData() || '')));
  const errors = [];
  p.on('pageerror', e => errors.push(e.message));
  p.on('console', m => { if (m.type() === 'error' && /Content Security Policy/.test(m.text())) errors.push(m.text()); });
  await p.route(u => !u.href.startsWith(origin), async r => {
    const u = r.request().url();
    if (u.includes('coingecko')) {
      if (ctl.priceGate) await ctl.priceGate;
      return r.fulfill({ json: { bitcoin: { usd: 43000, usd_24h_change: 1 }, ethereum: { usd: 3000, usd_24h_change: 1 }, solana: { usd: 150, usd_24h_change: 1 } } });
    }
    if (!/mempool\.space|blockstream\.info|solana-rpc|mainnet-beta/.test(u)) return r.abort();
    if (ctl.gate) await ctl.gate;
    if (ctl.down) return r.abort();
    if (/solana/.test(u)) return r.fulfill({ json: { jsonrpc: '2.0', id: 1, result: { value: 1e9 } } });
    if (u.includes(`/address/${TAPROOT}/txs`)) return r.fulfill({ json: TX });
    if (u.includes(`/address/${TAPROOT}`)) return r.fulfill({ json: stats(42000000) });
    if (u.includes(`/address/${BTC_P2WPKH}`)) return r.fulfill({ json: stats(1460000) });
    return r.fulfill({ json: stats(0) });
  });
  await p.goto(origin + '/' + hash);
  return { p, seen, errors, context };
}
const banner = async p => (await p.innerText('#out > .vbar')).replace(/\s+/g, ' ').trim();
const done = (p, sel = '#out > .vbar:not(.vbar--busy)') => p.waitForSelector(sel, { timeout: 15000 });
const scan = async (p, a) => { await p.fill('#addr', a); await p.click('#go'); await done(p); };

try {
  await t('exposed: banner is the first element in #out, with since and value, and no CSP errors', async () => {
    const { p, errors, context } = await open('');
    await scan(p, TAPROOT);
    assert.equal(await p.evaluate(() => document.getElementById('out').firstElementChild.className), 'vbar');
    assert.equal(await p.getAttribute('#out > .vbar', 'aria-label'), 'Verdict');
    await p.waitForFunction(() => /Exposed since May 2023\./.test(document.getElementById('vsub').textContent));
    assert.equal(await banner(p), "Not safe: this address's public key is on chain. Exposed since May 2023. $18,060 at risk on Q-day.");
    assert.match(await p.textContent('#out .stamp, #out'), /Satoshi has/); // the old result is still below the banner
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t('hidden, no key and unknown banners follow the existing exposure logic', async () => {
    let x = await open(''); await scan(x.p, BTC_P2WPKH);
    assert.match(await banner(x.p), /^Safe for now: this address's public key is still hidden\. Hidden until the first spend\./);
    assert.ok(await x.p.isVisible('#copySum')); await x.context.close();
    x = await open(''); await scan(x.p, SOL_PDA);
    assert.match(await banner(x.p), /^No private key: nothing here for a quantum computer to crack\. A program controls this address\./);
    await x.context.close();
    x = await open('', { ctl: { down: true } });
    await x.p.fill('#addr', BTC_P2WPKH); await x.p.click('#go');
    await x.p.waitForSelector('#out > .vbar--na[role=status]:not(.vbar--busy)', { timeout: 15000 });
    const txt = await x.p.textContent('#out');
    assert.match(txt, /Can't tell yet: block explorers are busy right now\./);
    assert.ok(await x.p.isVisible('#retry') && await x.p.locator('#out details summary').textContent() === 'What failed');
    assert.doesNotMatch(txt, /Safe for now|Hidden for now|Copy summary|Copy link/); // never green, nothing to share
    assert.ok(await x.p.isVisible('#retry'));
    assert.equal(await x.p.locator('#out > .vbar').evaluate(el => getComputedStyle(el).borderTopColor), 'rgb(138, 143, 168)'); // --mute, not --ok
    await x.context.close();
  });

  await t('loading banner names the shared link, then the result replaces it', async () => {
    let release; const gate = new Promise(r => { release = r; });
    const { p, context } = await open(`#btc:${TAPROOT}`, { ctl: { gate } });
    await p.waitForSelector('#out > .vbar--busy');
    assert.equal(await p.getAttribute('#out', 'aria-busy'), 'true');
    assert.match(await banner(p), /Checking: reading the chain… Opened from a shared link\. Looking up bc1p5c…drcr\./);
    assert.equal(await p.locator('#copySum').count(), 0);
    release(); await done(p);
    assert.equal(await p.getAttribute('#out', 'aria-busy'), null);
    assert.equal(await p.inputValue('#addr'), TAPROOT);
    await context.close();
  });

  await t('share link round trip: Copy link copies #btc:<address>, and opening it in a fresh page reruns the check', async () => {
    const a = await open(''); await scan(a.p, TAPROOT);
    await a.p.click('#copyLink');
    const link = await a.p.evaluate(() => navigator.clipboard.readText());
    assert.equal(link, `${origin}/#btc:${TAPROOT}`);
    assert.equal(await a.p.evaluate(() => location.hash), '', 'a normal check never writes the address into the URL');
    const c = await open(new URL(link).hash); await done(c.p);
    assert.match(await banner(c.p), /Not safe:/);
    assert.equal(await c.p.inputValue('#addr'), TAPROOT);
    await a.context.close(); await c.context.close();
  });

  await t('back and forward between two share links rerun the check', async () => {
    const { p, context } = await open(`#btc:${TAPROOT}`); await done(p);
    await p.evaluate(h => { location.hash = h; }, `#btc:${BTC_P2WPKH}`);
    await p.waitForFunction(() => /Safe for now/.test(document.getElementById('out').textContent));
    assert.equal(await p.inputValue('#addr'), BTC_P2WPKH);
    await p.goBack();
    await p.waitForFunction(() => /Not safe/.test(document.getElementById('out').textContent));
    assert.equal(await p.inputValue('#addr'), TAPROOT);
    await p.goForward();
    await p.waitForFunction(() => /Safe for now/.test(document.getElementById('out').textContent));
    await context.close();
  });

  await t('anchors #how and #sources never start a check', async () => {
    for (const hash of ['#how', '#sources', '#check', '#portfolio']) {
      const { p, context } = await open(hash);
      await p.waitForTimeout(400);
      assert.equal(await p.locator('#out > .vbar').count(), 0, hash);
      assert.equal(await p.inputValue('#addr'), '', hash);
      assert.equal(await p.getAttribute('#out', 'aria-busy'), null, hash);
      await context.close();
    }
  });

  await t('Copy summary copies the plain-text verdict, with the short address and the link', async () => {
    const { p, context } = await open(''); await scan(p, TAPROOT);
    await p.waitForFunction(() => /Exposed since May 2023\./.test(document.getElementById('vsub').textContent));
    await p.click('#copySum');
    assert.equal(await p.evaluate(() => navigator.clipboard.readText()), [
      "Not safe: this BTC address's public key is on chain.", 'Address: bc1p5c…drcr (BTC)', 'Exposed since May 2023. $18,060 at risk on Q-day.', `See this result: ${origin}/#btc:${TAPROOT}`].join('\n'));
    await p.waitForFunction(() => /Summary copied/.test(document.getElementById('srStatus').textContent), null, { timeout: 100 + 400 });
    assert.match(await p.textContent('.vstatus'), /Summary copied\. Paste it anywhere\./);
    assert.match(await p.textContent('#copySum'), /Copied/);
    assert.equal(await p.evaluate(() => document.activeElement.id), 'copySum', 'focus stays on the pressed button');
    await p.waitForFunction(() => !document.querySelector('.vstatus'), null, { timeout: 5000 }); // clears after 3 s
    assert.match(await p.textContent('#copySum'), /Copy summary/);
    await context.close();
  });

  await t('the privacy warning is visible before the buttons, and the buttons are at least 44px tall, at 390 and 1280', async () => {
    for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 900 }]) {
      const { p, context } = await open('', { viewport }); await scan(p, TAPROOT);
      const warn = await p.locator('.vwarn').boundingBox(), sum = await p.locator('#copySum').boundingBox(), lnk = await p.locator('#copyLink').boundingBox();
      assert.match(await p.textContent('.vwarn'), /Anyone with this link can see this address\./);
      assert.ok(await p.isVisible('.vwarn') && warn.y + warn.height <= sum.y, 'warning sits above the buttons');
      assert.ok(sum.height >= 43.9 && lnk.height >= 43.9 && sum.width >= 129.9 && lnk.width >= 129.9, JSON.stringify({ sum, lnk }));
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no horizontal scroll');
      await context.close();
    }
  });

  await t('clipboard fallback: execCommand route works without the Clipboard API, and a visible selected text box appears when both fail', async () => {
    let x = await open('', { init: () => Object.defineProperty(navigator, 'clipboard', { value: undefined }) }); await scan(x.p, TAPROOT);
    await x.p.click('#copySum');
    assert.match(await x.p.textContent('.vstatus'), /Summary copied/);
    assert.equal(await x.p.locator('#vfall').count(), 0);
    await x.context.close();
    x = await open('', { init: () => { Object.defineProperty(navigator, 'clipboard', { value: undefined }); document.execCommand = () => false; } }); await scan(x.p, TAPROOT);
    await x.p.waitForFunction(() => /Exposed since May 2023\./.test(document.getElementById('vsub').textContent));
    await x.p.click('#copySum');
    assert.match(await x.p.textContent('.vstatus--warn'), /Couldn't copy automatically\. The text is selected below: press Ctrl\+C \(Cmd\+C on Mac\)\./);
    const sel = await x.p.$eval('#vfall', el => ({ v: el.value, s: el.selectionStart, e: el.selectionEnd, active: document.activeElement === el, ro: el.readOnly }));
    assert.match(sel.v, /^Not safe: this BTC address's public key is on chain\.\nAddress: bc1p5c…drcr \(BTC\)\n/);
    assert.ok(sel.ro && sel.active && sel.s === 0 && sel.e === sel.v.length, JSON.stringify(sel));
    assert.equal(await x.p.getAttribute('#vfall', 'class'), 'vfall');
    await x.context.close();
  });

  await t('must-ship 2: a private key, xprv or seed phrase in the link is never looked up or echoed, and the address bar is cleared', async () => {
    for (const [name, s] of Object.entries(SECRETS)) {
      for (const hash of [`#btc:${encodeURIComponent(s)}`, `#${encodeURIComponent(s)}`]) {
        const { p, seen, context } = await open(hash);
        await p.waitForSelector('#out > .vbar--warn');
        assert.match(await banner(p), /Not run: this link looks like a private key or seed phrase\./, name);
        assert.equal(await p.getAttribute('#out > .vbar', 'role'), 'alert');
        assert.equal(await p.evaluate(() => location.hash), '', `${name} cleared from the address bar`);
        assert.equal(await p.evaluate(() => location.href), origin + '/');
        const html = await p.evaluate(() => document.documentElement.outerHTML + [...document.querySelectorAll('input,textarea')].map(e => e.value).join());
        const needle = s.split(' ')[0] === 'abandon' ? 'ability able about' : s.slice(0, 20);
        assert.ok(!html.includes(needle), `${name} is not in the page`);
        assert.ok(!seen.some(u => u.includes(encodeURIComponent(s.slice(0, 12))) || u.includes(s.slice(0, 12)) ), `${name}: no request mentions it`);
        assert.equal(await p.inputValue('#addr'), '');
        assert.equal(await p.locator('#copySum').count(), 0);
        await p.click('#enter');
        assert.equal(await p.evaluate(() => document.activeElement.id), 'addr');
        await context.close();
      }
    }
  });

  await t('invalid links (wrong chain, bad checksum, testnet, markup) show the invalid banner, make no lookup and are cleared', async () => {
    for (const [hash, what] of [[`#eth:${TAPROOT}`, /chain in the link doesn't match/], ['#btc:1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNb', /not a valid/], ['#btc:tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx', /testnet/], ['#btc:%3Cimg%20src=x%20onerror=alert(1)%3E', /not a valid|isn't valid/]]) {
      const { p, seen, context } = await open(hash);
      await p.waitForSelector('#out > .vbar[role=alert]');
      assert.match(await banner(p), /Not run: that link's address isn't valid\./);
      assert.match(await banner(p), what);
      assert.equal(await p.evaluate(() => location.hash), '');
      assert.ok(!seen.some(u => u.includes(hash.split(':')[1]?.slice(0, 14) ?? 'x')), 'no request mentions the address');
      assert.ok(!(await p.content()).includes('onerror=alert'));
      await context.close();
    }
  });

  await t('must-ship 1: the analytics queue strips the fragment from every event, so a shared address never reaches Vercel', async () => {
    const { p, context } = await open(`#btc:${TAPROOT}`); await done(p);
    const out = await p.evaluate(href => { const q = [...window.vaq].map(a => [...a]); const fn = q.find(a => a[0] === 'beforeSend')[1]; return [location.href, fn({ type: 'pageview', url: href }).url, fn({ type: 'event', url: href + '#x', payload: {} }).url]; }, origin + '/#btc:' + TAPROOT);
    assert.ok(out[0].includes('#btc:'), 'the page really is on a share link');
    assert.deepEqual(out.slice(1), [origin + '/', origin + '/']);
    await context.close();
  });

  await t('must-ship 3: a price-driven redraw keeps focus on the share buttons, keeps "Why" open and its summary focused', async () => {
    const { p, context } = await open('', { install: true });
    await scan(p, TAPROOT);
    await p.focus('#copyLink');
    await p.click('#out details:nth-of-type(1) summary'); // opens "Why" and focuses its summary
    assert.equal(await p.evaluate(() => document.querySelectorAll('#out details')[0].open), true);
    for (const target of ['#out details summary', '#copyLink']) {
      await p.focus(target);
      await p.evaluate(() => { document.querySelector('#out .vbar').dataset.old = '1'; });
      await p.clock.fastForward(61000); // fires the 60 s price refresh, which redraws the result
      await p.waitForFunction(() => !document.querySelector('#out .vbar').dataset.old, null, { timeout: 8000 });
      assert.equal(await p.evaluate(() => document.querySelectorAll('#out details')[0].open), true, 'Why stays open');
      assert.equal(await p.evaluate(() => document.activeElement.id + '|' + document.activeElement.tagName), target === '#copyLink' ? 'copyLink|BUTTON' : '|SUMMARY');
    }
    await context.close();
  });

  await t('a price refresh during a lookup does not paint the previous result over the loading banner', async () => {
    let release, releasePrice; const gate = new Promise(r => { release = r; }), priceGate = new Promise(r => { releasePrice = r; });
    const ctl = { priceGate };
    const { p, context } = await open('', { ctl });
    await scan(p, TAPROOT); // result A; the first price answer is still held
    ctl.gate = gate;
    await p.fill('#addr', BTC_P2WPKH); await p.click('#go');
    await p.waitForSelector('#out > .vbar--busy');
    releasePrice(); // loadPrices finishes now and redraws if it can
    await p.waitForTimeout(500);
    assert.ok(await p.locator('#out > .vbar--busy').count(), 'loading banner still showing');
    release(); await done(p);
    assert.match(await banner(p), /Safe for now/);
    await context.close();
  });
} finally { await browser.close(); srv.close(); }
console.log(`\nSummary: ${n} passed.`);
