// Daily check for a newer Glassnode reading of Bitcoin supply behind exposed public keys.
// Glassnode's API is paid, so this reads free feeds: Glassnode's own research blog, then news reports of it.
// A new row is added to data/xposure/btc-glassnode.json only when every check passes; otherwise nothing changes.
//   node scripts/btc-exposure.mjs            check feeds, append a row if a newer reading is confirmed
//   node scripts/btc-exposure.mjs --dry-run  print what it would add
import { readFile, writeFile } from 'node:fs/promises';

const ROOT = new URL('../', import.meta.url);
const FILE = new URL('data/xposure/btc-glassnode.json', ROOT);
const Q = 'glassnode bitcoin exposed public keys';
export const FEEDS = [
  { name: 'glassnode-research', url: 'https://research.glassnode.com/rss/', own: true },
  { name: 'glassnode-insights', url: 'https://insights.glassnode.com/rss/', own: true },
  { name: 'google-news', url: `https://news.google.com/rss/search?q=${encodeURIComponent(Q)}&hl=en-US&gl=US&ceid=US:en` },
  { name: 'bing-news', url: `https://www.bing.com/news/search?q=${encodeURIComponent(Q)}&format=rss` },
];
const UA = 'pqxposed-btc-exposure (+https://github.com/meemimos/pqxposed)';
const SUPPLY = 21e6 * 0.951; // ~issued supply late 2026 (19.97M), only for a loose sanity check of pct vs BTC

const ent = s => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
const tag = (x, t) => { const m = x.match(new RegExp(`<${t}(?:\\s[^>]*)?>([\\s\\S]*?)</${t}>`, 'i')); return m ? ent(m[1]) : ''; };
const text = h => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const day = s => { const t = Date.parse(s); return Number.isFinite(t) ? new Date(t).toISOString().slice(0, 10) : null; };

// Real article URL: Bing wraps it in ?url=, Google News hides it (use the outlet's <source url>).
export function articleUrl(link, sourceUrl) {
  try {
    const u = new URL(link);
    if (/bing\.com$/.test(u.hostname) && u.searchParams.get('url')) return new URL(u.searchParams.get('url')).href;
    if (/news\.google\.com$/.test(u.hostname)) return sourceUrl ? new URL(sourceUrl).href : null;
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null;
  } catch { return null; }
}

export function parseFeed(xml) {
  return [...xml.matchAll(/<item[\s>][\s\S]*?<\/item>/gi)].map(([x]) => {
    const src = x.match(/<source[^>]*url="([^"]+)"/i);
    return {
      title: text(tag(x, 'title')), link: tag(x, 'link').trim(), d: day(tag(x, 'pubDate')),
      body: text(tag(x, 'description') + ' ' + tag(x, 'content:encoded')), sourceUrl: src ? ent(src[1]) : null,
    };
  });
}

// One reading from an item: total exposed BTC and its % of supply. Returns null when unsure.
export function reading(item) {
  const t = `${item.title}. ${item.body}`;
  if (!/glassnode/i.test(t) || !/(public key|quantum|exposed)/i.test(t)) return null;
  const btcs = [...t.matchAll(/(\d{1,2}(?:\.\d{1,3})?)\s*(?:million|mln|M)\s*(?:BTC|bitcoin)/gi)].map(m => Math.round(parseFloat(m[1]) * 1e6));
  const pcts = [...t.matchAll(/(\d{1,2}(?:\.\d)?)\s*%/g)].map(m => parseFloat(m[1]));
  // The total is the figure whose % of supply is also stated (sub-figures like reuse or Taproot are smaller and rarely paired).
  for (const btc of btcs) {
    if (btc < 4e6 || btc > 12e6) continue;
    const pct = pcts.find(p => Math.abs(p - 100 * btc / SUPPLY) <= 1.5);
    if (pct) return { btc, pct };
  }
  return null;
}

// Pick a newer reading. Glassnode's own post counts alone; a news figure needs two different outlets.
export function pick(items, points) {
  const last = points.at(-1), seen = new Set(points.map(p => p.btc));
  const host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return null; } };
  const by = new Map();
  for (const it of items) {
    const r = it.d && it.d > last.d && reading(it);
    if (!r || seen.has(r.btc) || r.btc < last.btc * 0.85 || r.btc > last.btc * 1.3) continue;
    const src = it.own ? it.link : articleUrl(it.link, it.sourceUrl), h = host(src);
    if (!src || !h) continue;
    const k = `${r.btc}|${r.pct}`, e = by.get(k) || { ...r, own: false, hosts: new Set(), first: it.d, srcs: [] };
    e.hosts.add(h); e.own ||= !!it.own && /glassnode\.com$/.test(h);
    if (it.d < e.first) e.first = it.d;
    e.srcs.push({ src, own: !!it.own, deep: new URL(src).pathname.length > 1 });
    by.set(k, e);
  }
  const ok = [...by.values()].filter(e => e.own || e.hosts.size >= 2);
  if (!ok.length) return null;
  ok.sort((a, b) => (b.own - a.own) || (b.hosts.size - a.hosts.size) || b.first.localeCompare(a.first));
  const e = ok[0];
  const s = e.srcs.find(x => x.own) || e.srcs.find(x => x.deep) || e.srcs[0];
  return { d: e.first, btc: e.btc, pct: e.pct, src: s.src };
}

const label = src => { const h = new URL(src).hostname.replace(/^www\./, '').split('.').slice(-2, -1)[0]; return /glassnode/i.test(h) ? 'Glassnode' : `Glassnode, via ${h[0].toUpperCase()}${h.slice(1)}`; };
const fmtDay = d => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

// Keep the offline fallbacks (data.js, static ticker in index.html) in step with the new row.
export function syncFallbacks(js, html, row) {
  const lbl = label(row.src);
  const js2 = js.replace(/btcExposed: \{[^}]*\},[^\n]*/, `btcExposed: { v: ${row.btc / 1e6}e6, src: '${lbl}', asOf: '${row.d}' }, // synced by scripts/btc-exposure.mjs`);
  const html2 = html.replace(/(<b id="tickBtc">)[^<]*(<\/b><span id="tickSrc">)[^<]*(<\/span>)/, `$1${(row.btc / 1e6).toFixed(2)}M BTC$2at risk (${lbl}, as of ${fmtDay(row.d)})$3`);
  return { js: js2, html: html2 };
}

// Same layout as the hand-written file: one point per line.
export const serialize = data => `{\n  "note": ${JSON.stringify(data.note)},\n  "points": [\n${data.points.map(p => `    { ${Object.entries(p).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(', ')} }`).join(',\n')}\n  ]\n}\n`;

export async function refresh({ fetcher = fetch, dry = false, log = console } = {}) {
  const data = JSON.parse(await readFile(FILE, 'utf8'));
  const items = [];
  for (const f of FEEDS) {
    try {
      const r = await fetcher(f.url, { headers: { 'user-agent': UA, accept: 'application/rss+xml, application/xml, text/xml' }, signal: AbortSignal.timeout(20000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      items.push(...parseFeed(await r.text()).map(i => ({ ...i, own: !!f.own })));
    } catch (e) { log.warn(`btc-exposure: skip ${f.name}: ${e.message}`); }
  }
  const row = pick(items, data.points);
  if (!row) { log.log('btc-exposure: no newer confirmed Glassnode reading.'); return null; }
  log.log(`btc-exposure: new reading ${JSON.stringify(row)}`);
  if (dry) return row;
  data.points.push(row);
  await writeFile(FILE, serialize(data));
  const jsU = new URL('data.js', ROOT), htmlU = new URL('index.html', ROOT);
  const out = syncFallbacks(await readFile(jsU, 'utf8'), await readFile(htmlU, 'utf8'), row);
  await writeFile(jsU, out.js); await writeFile(htmlU, out.html);
  return row;
}

if (import.meta.url === `file://${process.argv[1]}`) await refresh({ dry: process.argv.includes('--dry-run') });
