// Keeps the Content-Security-Policy in vercel.json in step with what every page loads.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const read = f => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const header = JSON.parse(read('vercel.json')).headers.flatMap(h => h.headers).find(h => h.key === 'Content-Security-Policy');
const csp = Object.fromEntries(header.value.split(';').map(s => s.trim().split(/\s+/)).filter(p => p[0]).map(([k, ...v]) => [k, v]));
const htmlIn = d => readdirSync(new URL(`../${d}`, import.meta.url)).filter(f => f.endsWith('.html')).map(f => d ? `${d}/${f}` : f);
const pages = [...htmlIn(''), ...htmlIn('intel')]; // PQIntel pages are generated, so check them too
const scripts = readdirSync(new URL('..', import.meta.url)).filter(f => f.endsWith('.js'));

test('CSP is enforced, not report-only, and allows no inline or eval script', () => {
  assert.ok(header);
  assert.ok(!csp['script-src'].includes("'unsafe-inline'"));
  assert.ok(!csp['script-src'].includes("'unsafe-eval'"));
  assert.ok(!csp['style-src'].includes("'unsafe-inline'"), 'inline <style> blocks must live in a file');
  assert.deepEqual(csp['object-src'], ["'none'"]);
  assert.deepEqual(csp['frame-ancestors'], ["'none'"]);
});

test('every host the browser fetches is in connect-src', () => {
  const hosts = new Set();
  for (const f of scripts) {
    const src = read(f);
    const pattern = f === 'api.js' ? /'(https:\/\/[a-z0-9.-]+)/g : /fetch\(\s*'(https:\/\/[a-z0-9.-]+)/g;
    for (const [, o] of src.matchAll(pattern)) hosts.add(o);
  }
  assert.ok(hosts.size >= 10, `found only ${[...hosts]}`);
  for (const h of hosts) assert.ok(csp['connect-src'].includes(h), `${h} missing from connect-src`);
});

test('there is at least index.html, the Xposure page and PQIntel to check', () => {
  assert.ok(pages.includes('index.html'));
  assert.ok(pages.includes('xposure.html'));
  assert.ok(pages.includes('intel/index.html'));
});

for (const page of pages) {
  test(`${page}: no inline script, style block or handlers; external assets are allowed`, () => {
    const html = read(page);
    for (const [tag, attrs, body] of html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)) {
      if (/type="application\/ld\+json"/.test(attrs)) continue; // data block, never executed
      assert.match(attrs, /\ssrc="/, `inline script: ${tag.slice(0, 80)}`);
      assert.equal(body.trim(), '');
    }
    assert.doesNotMatch(html, /<style[\s>]/i, 'inline <style> block');
    assert.doesNotMatch(html, /\son[a-z]+=/i);
    for (const [, u] of html.matchAll(/<script[^>]*\ssrc="(https?:[^"]+)"/g)) assert.ok(csp['script-src'].includes(new URL(u).origin), u);
    for (const [, u] of html.matchAll(/<link[^>]*href="(https:[^"]+)"[^>]*rel="stylesheet"|<link[^>]*rel="stylesheet"[^>]*href="(https:[^"]+)"/g)) {
      const url = u || ''; if (url) assert.ok(csp['style-src'].includes(new URL(url).origin), url);
    }
    for (const [, u] of html.matchAll(/<img[^>]*\ssrc="(https?:[^"]+)"/g)) assert.fail(`external image ${u} is blocked by img-src 'self'`);
    assert.ok(csp['style-src'].includes('https://fonts.googleapis.com'));
    assert.ok(csp['font-src'].includes('https://fonts.gstatic.com'));
    assert.ok(csp['font-src'].includes("'self'"), 'self-hosted /fonts/*.woff2 need font-src self');
  });
}

test('page scripts render no inline event handlers', () => {
  for (const f of scripts) assert.doesNotMatch(read(f), /<[^>]+\son[a-z]+=["'$]/i, f);
});
