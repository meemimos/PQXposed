// Network leak check helpers. No dependency on Playwright here: the matcher and the
// policy are plain functions (unit tested in ../leak-matcher.test.mjs), and the
// browser glue only uses the context object it is handed.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO_ROOT = fileURLToPath(new URL('../../', import.meta.url));

/* ---------- matcher ---------- */

const lower = s => s.toLowerCase();
// Every text a secret could hide in once decoded: the text itself, percent-decoded (up to 3 layers),
// and the decoded content of any base64/base64url or hex looking token.
export function views(text) {
  const raw = [];
  let cur = text;
  for (let i = 0; i < 4; i++) {
    raw.push(cur);
    let next;
    try { next = decodeURIComponent(cur.replace(/\+/g, ' ')); } catch { break; }
    if (next === cur) break;
    cur = next;
  }
  const out = new Set(raw.map(lower));
  for (const v of raw) {
    for (const [tok] of v.matchAll(/[A-Za-z0-9+/_-]{16,}={0,2}/g)) {
      for (const enc of ['base64', 'base64url']) {
        const d = Buffer.from(tok, enc);
        out.add(lower(d.toString('utf8'))); out.add(lower(d.toString('latin1')));
      }
    }
    for (const [tok] of v.matchAll(/(?:[0-9a-fA-F]{2}){16,}/g)) out.add(lower(Buffer.from(tok, 'hex').toString('latin1')));
  }
  return [...out];
}
export const contains = (text, secret) => {
  if (!text) return false;
  const needles = [lower(secret), lower(encodeURIComponent(secret))];
  return views(text).some(v => needles.some(n => v.includes(n)));
};

// Where the secret was found: url-host, url-path, url-query, url-hash, body, referer, header:<name>.
export function findIn(req, secrets) {
  const hits = [];
  let u;
  try { u = new URL(req.url); } catch { u = null; }
  const parts = [];
  if (u) parts.push(['url-host', u.host], ['url-path', u.pathname], ['url-query', u.search], ['url-hash', u.hash]);
  else parts.push(['url-path', req.url]);
  if (req.body && req.body.length) parts.push(['body', Buffer.from(req.body).toString('latin1')], ['body', Buffer.from(req.body).toString('utf8')]);
  for (const [k, v] of Object.entries(req.headers || {})) parts.push([k.toLowerCase() === 'referer' ? 'referer' : `header:${k.toLowerCase()}`, String(v)]);
  for (const s of secrets) {
    const where = new Set(parts.filter(([, text]) => contains(text, s.value)).map(([w]) => w));
    for (const w of where) hits.push({ label: s.label, where: w });
  }
  return hits;
}

// policy.mode 'strict': the secret must not appear in any request at all.
// policy.mode 'lookup': a typed address may be sent to a chain explorer (url path, query or body), nowhere else.
export function inspectRequest(req, policy) {
  const hits = findIn(req, policy.secrets);
  if (!hits.length) return [];
  let host = '', path = '', origin = '';
  try { const u = new URL(req.url); host = u.hostname; path = u.pathname; origin = u.origin; } catch {}
  const lookup = (policy.lookupHosts || []).includes(host) || (origin === policy.siteOrigin && (policy.relayPaths || []).includes(path));
  return hits
    .filter(h => policy.mode === 'strict' || !(lookup && ['url-path', 'url-query', 'body'].includes(h.where)))
    .map(h => ({ ...h, kind: 'request', method: req.method, host: host || req.url.slice(0, 40), path, type: req.resourceType }));
}

// A page URL may carry the secret in the fragment only. location.search and the path must stay clean.
export function inspectPageUrl(href, secrets) {
  let u; try { u = new URL(href); } catch { return []; }
  const hits = [];
  for (const s of secrets) {
    for (const [where, text] of [['page-host', u.host], ['page-path', u.pathname], ['page-search', u.search]]) {
      if (contains(text, s.value)) hits.push({ label: s.label, where, kind: 'page-url', url: u.origin + u.pathname });
    }
  }
  return hits;
}
// Links and forms on the page: same-origin may hold it in the fragment, another origin may not hold it at all.
// allowHosts: explorers a typed address may be linked to (the "view on explorer" links the user can click).
export function inspectLinks(links, siteOrigin, secrets, allowHosts = []) {
  const hits = [];
  for (const l of links) {
    let u; try { u = new URL(l.href, siteOrigin); } catch { continue; }
    if (allowHosts.includes(u.hostname)) continue;
    for (const s of secrets) {
      const same = u.origin === siteOrigin;
      const text = same ? u.host + u.pathname + u.search : u.href;
      if (contains(text, s.value)) hits.push({ label: s.label, where: same ? 'link-non-fragment' : 'link-other-origin', kind: 'link', url: u.origin + u.pathname });
    }
  }
  return hits;
}

export const describe = h => `${h.kind} ${h.where}: ${h.label}` + (h.host ? ` -> ${h.method} ${h.host}${h.path}` : '') + (h.url ? ` (${h.url})` : '');

/* ---------- static site server ---------- */

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.woff': 'font/woff', '.txt': 'text/plain' };

// Stand-in for /_vercel/insights/script.js, which only exists on Vercel. It is a hand-written copy, not
// Vercel's script: it imitates what the real script is expected to do on page load, POST the full
// location.href (query AND fragment) to /_vercel/insights/view, and honour va('beforeSend') so a page
// can strip the fragment. A pass here shows the page behaves with this stand-in. It does not prove
// what Vercel's real script sends; Vercel can change that script without notice.
const ANALYTICS_DOUBLE = `(() => {
  let before = null;
  const q = window.vaq || [];
  window.va = (name, arg) => { if (name === 'beforeSend') before = arg; };
  q.forEach(a => window.va(a[0], a[1]));
  let ev = { type: 'pageview', url: location.href };
  if (before) ev = before(ev);
  if (ev) fetch('/_vercel/insights/view', { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ o: ev.url, r: document.referrer }) }).catch(() => {});
})();`;

// Serves the repo root the way vercel.json does (clean URLs, Referrer-Policy and friends).
// The Content-Security-Policy is deliberately NOT sent: with it on, the browser silently drops a
// request to a disallowed host, and a leak attempt would go unseen. tests/csp.test.mjs covers the CSP.
export async function startSite(root = REPO_ROOT) {
  const cfg = JSON.parse(await readFile(join(root, 'vercel.json'), 'utf8'));
  const headers = Object.fromEntries(cfg.headers.flatMap(h => h.headers).filter(h => h.key !== 'Content-Security-Policy').map(h => [h.key, h.value]));
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    if (url.pathname === '/_vercel/insights/script.js') { res.writeHead(200, { ...headers, 'content-type': TYPES['.js'] }); return res.end(ANALYTICS_DOUBLE); }
    if (url.pathname === '/_vercel/insights/view') { req.resume(); res.writeHead(200, headers); return res.end('{}'); }
    let rel = normalize(decodeURIComponent(url.pathname)).replace(/^[/\\]+/, '');
    if (rel.split(sep).includes('..') || rel.startsWith('.git')) { res.writeHead(403); return res.end(); }
    const tries = rel === '' || rel.endsWith('/') ? [rel + 'index.html'] : extname(rel) ? [rel] : [rel + '.html', join(rel, 'index.html')];
    for (const t of tries) {
      try {
        const body = await readFile(join(root, t));
        res.writeHead(200, { ...headers, 'content-type': TYPES[extname(t)] || 'application/octet-stream' });
        return res.end(body);
      } catch {}
    }
    res.writeHead(404, headers); res.end('not found');
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const origin = `http://127.0.0.1:${server.address().port}`;
  return { origin, close: () => new Promise(r => { server.closeAllConnections?.(); server.close(r); }) };
}

/* ---------- mocked outside world: nothing leaves the box ---------- */

const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
const ESPLORA_STATS = { chain_stats: { funded_txo_sum: 5e8, spent_txo_sum: 2e8, spent_txo_count: 3, tx_count: 7 }, mempool_stats: { funded_txo_sum: 0, spent_txo_sum: 0, spent_txo_count: 0, tx_count: 0 } };
export async function mockOutsideWorld(context, siteOrigin) {
  await context.route(() => true, route => {
    const req = route.request();
    const u = new URL(req.url());
    if (u.origin === siteOrigin) return route.continue();
    if (/(^|\.)(mempool\.space|blockstream\.info)$/.test(u.hostname)) return json(route, /\/txs/.test(u.pathname) ? [] : ESPLORA_STATS);
    if (u.hostname === 'api.coingecko.com') return json(route, { bitcoin: { usd: 100000, usd_24h_change: 1 }, ethereum: { usd: 4000, usd_24h_change: -1 }, solana: { usd: 200, usd_24h_change: 2 } });
    if (u.hostname === 'api.coinbase.com') return json(route, { data: { amount: '100000' } });
    if (u.hostname === 'api.github.com') return json(route, { stargazers_count: 1, forks_count: 0 });
    if (u.hostname === 'eth.blockscout.com') return json(route, { result: [] });
    if (req.method() === 'POST') {
      let b = {}; try { b = JSON.parse(req.postData() || '{}'); } catch {}
      const result = { eth_getBalance: '0x0', eth_getTransactionCount: '0x1', eth_getCode: '0x', getBalance: { context: { slot: 1 }, value: 0 }, getSignaturesForAddress: [] }[b.method];
      return json(route, { jsonrpc: '2.0', id: 1, result });
    }
    if (/\.css$|fonts\./.test(u.href)) return route.fulfill({ status: 200, contentType: 'text/css', body: '' });
    return json(route, {});
  });
}

/* ---------- browser glue ---------- */

// Watches every request the context makes (pages, popups, workers; fetch, XHR, beacons, images, navigations,
// everything), every WebSocket message, and every URL the page passes through (pushState, replaceState, hash).
export async function attachMonitor(context, policy) {
  const findings = [], requests = [], pending = [];
  const note = req => { const h = inspectRequest(req, policy); requests.push({ method: req.method, url: req.url, type: req.resourceType, hit: h.length > 0 }); findings.push(...h); };
  context.on('request', r => {
    pending.push((async () => {
      let headers;
      try { headers = await r.allHeaders(); } catch { headers = r.headers(); }
      note({ url: r.url(), method: r.method(), headers, body: r.postDataBuffer(), resourceType: r.resourceType() });
    })());
  });
  // WebSockets are mocked so they never leave the box, and every message is inspected.
  await context.routeWebSocket(() => true, ws => {
    note({ url: ws.url(), method: 'WS', headers: {}, body: null, resourceType: 'websocket' });
    ws.onMessage(m => note({ url: ws.url(), method: 'WS', headers: {}, body: Buffer.from(typeof m === 'string' ? m : m), resourceType: 'websocket' }));
  });
  await context.addInitScript(() => {
    const log = window.__pqxUrls = [location.href];
    for (const m of ['pushState', 'replaceState']) { const o = history[m]; history[m] = function (...a) { const r = o.apply(this, a); log.push(location.href); return r; }; }
    addEventListener('hashchange', () => log.push(location.href));
    addEventListener('popstate', () => log.push(location.href));
  });
  return {
    requests, findings,
    // Call after the page settled: URLs visited (all frames), and links and forms in the DOM.
    async checkPage(page, siteOrigin) {
      for (const f of page.frames()) {
        const urls = [f.url(), ...(await f.evaluate(() => window.__pqxUrls || []).catch(() => []))];
        for (const href of urls) findings.push(...inspectPageUrl(href, policy.secrets));
        const links = await f.evaluate(() => [...document.querySelectorAll('a[href], form[action], iframe[src], area[href]')].map(e => ({ href: e.href || e.action || e.src }))).catch(() => []);
        findings.push(...inspectLinks(links, siteOrigin, policy.secrets, policy.mode === 'lookup' ? [...policy.lookupHosts, ...(policy.linkHosts || [])] : []));
      }
    },
    async done() { await Promise.all(pending); return findings; },
    async report() { await Promise.all(pending); return findings.map(describe); },
  };
}
