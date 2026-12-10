// PQIntel: curated post-quantum news feed. data/intel/intel.json is the single source of truth.
//
//   node scripts/pqintel.mjs build           regenerate /intel pages, /intel/feed.xml and data/intel/latest.json
//   node scripts/pqintel.mjs build --check   exit 1 if the generated files are out of date
//   node scripts/pqintel.mjs collect         add candidate items (take "TODO") from the feed allowlist, then build
//   node scripts/pqintel.mjs drafts OLD.json print ready-to-post X drafts for items not in OLD.json
//   node scripts/pqintel.mjs cross [--from F] refresh data/intel/cyberxposed.json from the cyberXposed RSS
//   node scripts/pqintel.mjs stat             print the monthly "new exposed keys" X draft (data/xposure/p2pk-stats.json)
//
// No dependencies. The site has no build step, so the generated files are committed.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, unlinkSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const SITE = 'https://pqxposed.vercel.app';
export const CHAINS = ['BTC', 'ETH', 'SOL', 'ALL'];
export const TAGS = ['research', 'standards', 'protocol', 'hardware', 'industry', 'policy'];
export const TAKE_MAX = 200;
export const STALE_DAYS = 30;
const JSON_PATH = join(ROOT, 'data/intel/intel.json');

export const load = () => JSON.parse(readFileSync(JSON_PATH, 'utf8'));

/* ---------- cross-posts with cyberXposed (sister site) ----------
   Same concept as cyberXposed's scripts/crosspost.py: a committed snapshot of the sister feed, scored with the
   shared tag vocabulary data/intel/tags.json (a copy of cyberXposed's data/tags.json; keep the two in sync).
   The build never calls the network. Sister items are shown, never added to intel.json or our feed.xml. */
export const CX_FEED = 'https://cyberxposed.vercel.app/feed.xml';
const CX_HOST = 'cyberxposed.vercel.app', CX_PATH = join(ROOT, 'data/intel/cyberxposed.json'), CX_MAX = 100;
// Only incidents with one of these shared tags are relevant here: quantum, crypto assets, keys.
export const CX_TOPICS = ['post-quantum', 'crypto-assets', 'encryption'];
export const cxUrl = u => { try { const x = new URL(u); return x.protocol === 'https:' && x.hostname === CX_HOST && !x.username && !x.password && !x.port ? x.href : null; } catch { return null; } };

export function vocab(v = JSON.parse(readFileSync(join(ROOT, 'data/intel/tags.json'), 'utf8'))) {
  return { ...v, re: Object.fromEntries(Object.entries(v.tags).map(([t, d]) => [t, new RegExp(d.keywords.join('|'), 'i')])) };
}
const textTags = (s, v) => Object.keys(v.re).filter(t => v.re[t].test(s));
// A PQIntel item: text tags plus its chains and tags mapped through pqintel_categories.
export const itemTags = (it, v) => [...new Set([...textTags(`${it.title} ${it.take}`, v), ...[...it.chains, ...it.tags].flatMap(c => v.pqintel_categories[c] || [])])].sort();
// A cyberXposed incident: its RSS categories (already shared tag ids) plus text tags.
export const cxTags = (p, v) => [...new Set([...p.categories.filter(c => c in v.tags), ...textTags(`${p.title} ${p.summary}`, v)])].sort();
const weight = (a, b, v) => a.filter(t => b.includes(t)).reduce((n, t) => n + v.tags[t].weight, 0);

// Up to max_related incidents with the most shared tag weight, favouring ones close in time. [] if none clears min_score.
export function cxRelated(it, posts, v) {
  const mine = itemTags(it, v), ref = Date.parse(it.date);
  return posts.map(p => [weight(mine, p.tags, v), p]).filter(([s]) => s >= v.min_score)
    .map(([s, p]) => [s / (1 + Math.abs(Date.parse(p.date) - ref) / 864e5 / 365), p])
    .sort((a, b) => b[0] - a[0] || b[1].date.localeCompare(a[1].date) || a[1].id.localeCompare(b[1].id)).slice(0, v.max_related).map(([, p]) => p);
}

// Snapshot incidents, newest first, relevant ones only, each with `tags`.
export function loadCross(v = vocab()) {
  if (!existsSync(CX_PATH)) return [];
  return JSON.parse(readFileSync(CX_PATH, 'utf8')).items.filter(p => cxUrl(p.url)).map(p => ({ ...p, tags: cxTags(p, v) }))
    .filter(p => p.tags.some(t => CX_TOPICS.includes(t))).sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
}

export function crossSnapshot(xmlText, old = [], v = vocab()) {
  const fresh = parseFeed(xmlText).filter(e => cxUrl(e.link) && e.title).map(e => ({
    id: new URL(e.link).pathname.replace(/\/+$/, '').split('/').pop(), title: e.title.slice(0, 200), url: cxUrl(e.link),
    date: e.date && !isNaN(e.date) ? e.date.toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10),
    summary: e.summary.slice(0, 400), categories: e.categories,
  })).filter(p => cxTags(p, v).some(t => CX_TOPICS.includes(t)));
  // Keep older incidents that dropped out of the RSS window, so related links stay stable.
  const seen = new Set(fresh.map(p => p.id));
  return { source: CX_FEED, items: [...fresh, ...old.filter(p => !seen.has(p.id))].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id)).slice(0, CX_MAX) };
}

export async function cross({ from = CX_FEED, fetcher = fetch } = {}) {
  let text;
  if (/^https:\/\//.test(from)) {
    const r = await fetcher(from, { headers: { 'user-agent': 'pqintel-collector (+https://github.com/meemimos/pqxposed)', accept: 'application/rss+xml, application/xml' }, signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    text = await r.text();
  } else text = readFileSync(from, 'utf8');
  const old = existsSync(CX_PATH) ? JSON.parse(readFileSync(CX_PATH, 'utf8')).items : [];
  const snap = crossSnapshot(text, old);
  writeFileSync(CX_PATH, JSON.stringify(snap, null, 2) + '\n');
  return snap.items.length;
}

/* ---------- schema ---------- */
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const validDay = d => DAY.test(d) && new Date(d + 'T00:00:00Z').toISOString().slice(0, 10) === d;
const KEYS = ['id', 'title', 'url', 'source', 'date', 'added', 'chains', 'tags', 'take', 'tldr', 'pinned'];
export const TLDR_MAX = 140;

// Returns a list of problems. allowTodo lets the collector build pages for draft items.
export function validate(items, { allowTodo = false } = {}) {
  const errs = [], ids = new Set(), urls = new Set();
  if (!Array.isArray(items)) return ['intel.json must be an array'];
  items.forEach((it, i) => {
    const at = `item ${i} (${it?.id ?? '?'})`;
    for (const k of KEYS) if (!(k in it)) errs.push(`${at}: missing "${k}"`);
    for (const k of Object.keys(it)) if (!KEYS.includes(k)) errs.push(`${at}: unknown field "${k}"`);
    if (typeof it.id !== 'string' || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(it.id) || it.id.length > 90) errs.push(`${at}: id must be lowercase-kebab, at most 90 chars`);
    if (ids.has(it.id)) errs.push(`${at}: duplicate id`); ids.add(it.id);
    for (const k of ['title', 'source']) if (typeof it[k] !== 'string' || !it[k].trim()) errs.push(`${at}: "${k}" must be a non-empty string`);
    try {
      const u = new URL(it.url);
      if (u.protocol !== 'https:') errs.push(`${at}: url must be https`);
      if (u.username || u.password) errs.push(`${at}: url must not contain credentials`);
      if (!u.hostname.includes('.')) errs.push(`${at}: url needs a real host`);
    } catch { errs.push(`${at}: bad url`); }
    const nu = normUrl(it.url); if (urls.has(nu)) errs.push(`${at}: duplicate url`); urls.add(nu);
    for (const k of ['date', 'added']) if (!validDay(it[k])) errs.push(`${at}: "${k}" must be YYYY-MM-DD`);
    if (!Array.isArray(it.chains) || !it.chains.length || it.chains.some(c => !CHAINS.includes(c))) errs.push(`${at}: chains must be a non-empty subset of ${CHAINS.join(', ')}`);
    if (it.chains?.includes('ALL') && it.chains.length > 1) errs.push(`${at}: "ALL" cannot be combined with other chains`);
    if (!Array.isArray(it.tags) || !it.tags.length || it.tags.some(t => !TAGS.includes(t))) errs.push(`${at}: tags must be a non-empty subset of ${TAGS.join(', ')}`);
    if (typeof it.pinned !== 'boolean') errs.push(`${at}: pinned must be true or false`);
    if (typeof it.take !== 'string' || !it.take.trim()) errs.push(`${at}: take is required`);
    else {
      if (it.take.trim() === 'TODO') { if (!allowTodo) errs.push(`${at}: take is still "TODO"`); }
      else if (/\bTODO\b/.test(it.take)) errs.push(`${at}: take contains TODO`);
      if ([...it.take].length > TAKE_MAX) errs.push(`${at}: take is ${[...it.take].length} chars (max ${TAKE_MAX})`);
      if (NOT_NEUTRAL.test(it.take)) errs.push(`${at}: take must stay neutral (no buy/sell or price talk)`);
    }
    if (!Array.isArray(it.tldr) || it.tldr.length !== 3 || it.tldr.some(b => typeof b !== 'string' || !b.trim())) errs.push(`${at}: tldr must be 3 non-empty bullets`);
    else it.tldr.forEach((b, k) => {
      if (/\bTODO\b/.test(b) && !(allowTodo && b.trim() === 'TODO')) errs.push(`${at}: tldr ${k + 1} is still TODO`);
      if ([...b].length > TLDR_MAX) errs.push(`${at}: tldr ${k + 1} is ${[...b].length} chars (max ${TLDR_MAX})`);
      if (NOT_NEUTRAL.test(b)) errs.push(`${at}: tldr ${k + 1} must stay neutral`);
    });
  });
  return errs;
}

const NOT_NEUTRAL = /\b(buy|sell|moon|pump|dump|price target|bullish|bearish)\b/i;
export const normUrl = u => { try { const x = new URL(u); x.hash = ''; x.search = ''; return (x.host.replace(/^www\./, '') + x.pathname).replace(/\/+$/, '').toLowerCase(); } catch { return String(u); } };

// Newest first by article date, then by when it was added, then id.
export const sorted = items => [...items].sort((a, b) => b.date.localeCompare(a.date) || b.added.localeCompare(a.added) || a.id.localeCompare(b.id));

/* ---------- rendering ---------- */
export const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtD = d => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const chainChip = c => c === 'ALL' ? '<span class="ichip">ALL</span>' : `<span class="ichip"><img src="/chains/${c.toLowerCase()}.svg" alt="" width="16" height="16">${c}</span>`;
const OUT = 'target="_blank" rel="noopener noreferrer"';

function card(it, { link = true, compact = false } = {}) {
  return `<article class="icard${compact ? ' icompact' : ''}" data-chains="${esc(it.chains.join(' '))}" data-tags="${esc(it.tags.join(' '))}" id="${esc(it.id)}">
  <div class="imeta"><b>${esc(it.source)}</b><time datetime="${esc(it.date)}">${fmtD(it.date)}</time>${compact ? '' : it.chains.map(chainChip).join('') + it.tags.map(t => `<span class="itag">#${esc(t)}</span>`).join('')}</div>
  <${link ? 'h3' : 'h1'}>${link ? `<a href="/intel/${esc(it.id)}">${esc(it.title)}</a>` : `<a href="${esc(it.url)}" ${OUT}>${esc(it.title)}<span class="sr"> (opens ${esc(new URL(it.url).host)} in a new tab)</span></a>`}</${link ? 'h3' : 'h1'}>
  ${compact ? '' : `<p>${esc(it.take)}</p>`}
  ${link ? `<div class="iacts"><a class="iread" href="/intel/${esc(it.id)}">Read more <svg class="ic" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg></a><a class="iout" href="${esc(it.url)}" ${OUT}>${esc(it.source)} <svg class="ic" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 7h10v10"/><path d="M7 17 17 7"/></svg><span class="sr"> (opens in a new tab)</span></a></div>` : ''}
</article>`;
}

// cyberXposed's official logo (its assets/logo-720.png), self-hosted.
const CX_LOGO = '<img class="cx-logo" src="/cyberxposed-logo.png" alt="cyberXposed" width="720" height="141" loading="lazy">';
function cxCard(p) {
  return `<article class="icard icompact cx" aria-label="From cyberXposed, our sister site">
  <div class="imeta">${CX_LOGO}<time datetime="${esc(p.date)}">${fmtD(p.date)}</time></div>
  <h3><a href="${esc(p.url)}" ${OUT}>${esc(p.title)}<span class="sr"> (opens cyberXposed in a new tab)</span></a></h3>
</article>`;
}

const NAV = (cur) => `<a class="skip" href="#main">Skip to content</a>
<nav class="nav" aria-label="Main"><div class="pricebar" role="group" aria-label="Live prices"><div class="wrap pb-row" id="pricebar" tabindex="0">
  <span class="pb-live"><span class="dot"></span>Live</span>
  <span class="pb-i" data-c="BTC"><img class="cg" src="/chains/btc.svg" alt="" width="26" height="26"><b>BTC</b><span class="pb-p">–</span><span class="pb-c">–</span></span>
  <span class="pb-i" data-c="ETH"><img class="cg" src="/chains/eth.svg" alt="" width="26" height="26"><b>ETH</b><span class="pb-p">–</span><span class="pb-c">–</span></span>
  <span class="pb-i" data-c="SOL"><img class="cg" src="/chains/sol.svg" alt="" width="26" height="26"><b>SOL</b><span class="pb-p">–</span><span class="pb-c">–</span></span>
  <span class="pb-src" id="pbSrc">CoinGecko</span>
</div></div><div class="wrap nrow">
  <a class="logo" href="/"><img class="logo-img" src="/logo-white.png" alt="PQXposed" width="720" height="203"></a>
  <div class="links"><a href="/#check">Check</a><a href="/#portfolio">Portfolio</a><a href="/#whales">Leaderboard</a><a href="/xposure">Xposure</a><a href="/readiness">Readiness</a><a href="/intel"${cur ? ' aria-current="page" style="color:#FF6FB5;font-weight:700"' : ''}>PQIntel</a><a href="/#safe">Get safe</a><a href="/#privacy">Privacy</a><a href="/#open">Open source</a></div>
  <a class="gh-btn" href="https://github.com/meemimos/pqxposed" ${OUT}><svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38v-1.34c-2.23.48-2.7-1.07-2.7-1.07-.36-.92-.89-1.17-.89-1.17-.73-.5.06-.49.06-.49.8.06 1.23.83 1.23.83.72 1.22 1.87.87 2.33.66.07-.52.28-.87.5-1.07-1.78-.2-3.65-.89-3.65-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.6 7.6 0 0 1 4 0c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48v2.2c0 .21.15.46.55.38A8 8 0 0 0 16 8c0-4.42-3.58-8-8-8Z"/></svg><span>Star</span><b class="gh-count" data-gh="stars">–</b><span class="sr">PQXposed on GitHub</span></a>
</div></nav>`;

const FOOT = `<footer class="site-foot"><div class="wrap">
  <div class="foot-grid">
    <div class="foot-brand">
      <a href="/" class="foot-logo"><img src="/logo-white.png" alt="PQXposed" width="720" height="203"></a>
      <p>Free, open-source quantum exposure checks for BTC, ETH and SOL.</p>
    </div>
    <nav aria-label="Tools"><h3>Tools</h3><ul>
      <li><a href="/#check">Address check</a></li>
      <li><a href="/#check">Q-day clock and share badge</a></li>
      <li><a href="/#portfolio">Portfolio scan</a></li>
      <li><a href="/#whales">Whale leaderboard</a></li>
      <li><a href="/xposure">Blockchain Xposure index</a></li>
      <li><a href="/readiness">PQ readiness scoreboard</a></li>
      <li><a href="/#safe">Get-safe playbooks</a></li>
    </ul></nav>
    <nav aria-label="Resources"><h3>Resources</h3><ul>
      <li><a href="/intel">PQIntel news and sources</a></li>
      <li><a href="/intel/feed.xml">PQIntel RSS feed</a></li>
      <li><a href="/#how">How it works</a></li>
      <li><a href="/#sources">Methodology</a></li>
      <li><a href="https://github.com/meemimos/pqxposed" ${OUT}>Source code on GitHub</a></li>
      <li><a href="/#open">Contribute</a></li>
    </ul></nav>
    <div><h3>Privacy</h3>
      <p>No accounts, wallets or cookies. Anonymous page-view counts only. Links to articles open the publisher's site directly.</p>
    </div>
  </div>
  <div class="foot-base">
    <span>© 2026 PQXposed. All rights reserved.</span>
    <span>Not financial advice. We link to articles and never copy them. Takes are our own short notes.</span>
  </div>
</div></footer>`;

function page({ title, desc, path, ogTitle, ogType = 'website', extraHead = '', body }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<!-- Generated by scripts/pqintel.mjs from data/intel/intel.json. Do not edit by hand. -->
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${SITE}${path}">
<meta property="og:type" content="${ogType}">
<meta property="og:site_name" content="PQXposed">
<meta property="og:url" content="${SITE}${path}">
<meta property="og:title" content="${esc(ogTitle || title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:image" content="${SITE}/og-image.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(ogTitle || title)}">
<meta name="twitter:description" content="${esc(desc)}">
<meta name="twitter:image" content="${SITE}/og-image.png">
${extraHead}<link rel="alternate" type="application/rss+xml" title="PQIntel" href="/intel/feed.xml">
<!-- Vercel Web Analytics: cookieless, anonymous page views. -->
<script defer src="/analytics.js"></script>
<script defer src="/_vercel/insights/script.js"></script>
<script src="/typing-init.js"></script>
<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="icon" href="/favicon-32.png" type="image/png" sizes="32x32">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<meta name="theme-color" content="#0A0B10">
<link rel="preload" href="/fonts/overpass-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/style.css">
<link rel="stylesheet" href="/intel.css">
</head>
<body>
${body}
<script type="module" src="/intel.js"></script>
<script type="module" src="/type.js"></script>
</body>
</html>
`;
}

function renderIndex(items, cx = []) {
  const s = sorted(items), pinned = s.filter(i => i.pinned), feed = s.filter(i => !i.pinned);
  const btn = (k, v, label) => `<button type="button" data-${k}="${v}" aria-pressed="${v === '' ? 'true' : 'false'}">${label}</button>`;
  const body = `${NAV(true)}

<main id="main" tabindex="-1">
<section class="band"><div class="wrap">
  <p class="prompt">pqintel<i>//</i>post-quantum news for crypto keys</p>
  <p class="prompt still" id="pkStat" hidden></p>
  <h1 style="margin-top:14px">What's new in post-quantum crypto</h1>
  <p class="lead">Curated news and research on quantum risk to BTC, ETH and SOL keys, each with a short take. We link out and never copy articles. <a href="/intel/feed.xml">RSS</a></p>
  <div class="ifilters" id="filters">
    <div class="seg" role="group" aria-label="Chain">${btn('chain', '', 'All')}${['BTC', 'ETH', 'SOL'].map(c => btn('chain', c, c)).join('')}</div>
    <div class="seg" role="group" aria-label="Topic">${btn('tag', '', 'All topics')}${TAGS.map(t => btn('tag', t, t[0].toUpperCase() + t.slice(1))).join('')}</div>
  </div>
</div></section>

<div class="band" style="padding-top:0"><div class="wrap ilayout">
  <section id="feed" class="imain" aria-labelledby="feedH">
    <h2 id="feedH">Latest</h2>
    <div class="ilist">
${feed.map(i => card(i)).join('\n')}
    </div>
    <p class="hint" id="none" hidden>Nothing new matches these filters. <a href="/intel">Clear filters</a></p>
${cx.length ? `
    <section class="icross" aria-labelledby="cxH">
      <h2 id="cxH">From ${CX_LOGO}</h2>
      <p class="hint">Verified incidents on our sister site that touch crypto or keys.</p>
      <div class="ilist">
${cx.slice(0, 3).map(cxCard).join('\n')}
      </div>
    </section>` : ''}
    <p class="hint">Missing something? <a href="https://github.com/meemimos/pqxposed/edit/main/data/intel/intel.json" ${OUT}>Suggest an item</a> on GitHub.</p>
  </section>
  <aside id="essential" class="irail" aria-labelledby="essH">
    <h2 id="essH"><span class="rail-d">Essential reads</span><span class="rail-m">Start here</span></h2>
    <p class="hint rail-d">The background worth knowing. These stay here.</p>
    <div class="ilist">
${pinned.map(i => card(i, { compact: true })).join('\n')}
    </div>
  </aside>
</div></div>
</main>

${FOOT}`;
  return page({
    title: 'PQIntel: post-quantum news for crypto keys | PQXposed',
    ogTitle: 'PQIntel: post-quantum news for crypto keys',
    desc: 'Curated post-quantum news and research for Bitcoin, Ethereum and Solana, each with a short take on what it means for exposed keys.',
    path: '/intel',
    body,
  });
}

// Related items: most shared chains and tags first, then newest.
export function related(it, items, n = 3) {
  const score = o => o.chains.filter(c => it.chains.includes(c) || c === 'ALL' || it.chains.includes('ALL')).length * 2 + o.tags.filter(t => it.tags.includes(t)).length;
  return sorted(items.filter(o => o.id !== it.id && o.take.trim() !== 'TODO')).map(o => [score(o), o]).filter(([k]) => k > 0).sort((a, b) => b[0] - a[0]).slice(0, n).map(([, o]) => o);
}

const CHAIN_NAME = { BTC: 'Bitcoin', ETH: 'Ethereum', SOL: 'Solana' };
function renderItem(it, items, cx = [], v = null) {
  const rel = related(it, items), crel = v ? cxRelated(it, cx, v) : [];
  const chains = it.chains.includes('ALL') ? ['BTC', 'ETH', 'SOL'] : it.chains;
  const body = `${NAV(false)}

<main id="main" tabindex="-1">
<section class="band"><div class="wrap iitem">
  <p><a href="/intel"><svg class="ic" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 19-7-7 7-7"/><path d="M19 12H5"/></svg> All PQIntel</a></p>
${card(it, { link: false })}
  <section class="panel itldr" aria-labelledby="tldrH">
    <h2 id="tldrH">TL;DR</h2>
    <ul>${it.tldr.map(b => `<li>${esc(b)}</li>`).join('')}</ul>
  </section>
  <div class="row">
    <a class="btn cta" href="${esc(it.url)}" ${OUT}>Read at ${esc(it.source)} <svg class="ic" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 7h10v10"/><path d="M7 17 17 7"/></svg></a>
    <a class="btn ghost" href="https://x.com/intent/post?text=${encodeURIComponent(`${it.title}\n\n${SITE}/intel/${it.id}`)}" ${OUT}>Share on X</a>
  </div>

  <section class="panel ixp" id="xp" data-chains="${chains.join(' ')}" aria-labelledby="xpH">
    <div class="ixp-head"><h2 id="xpH">Blockchain Xposure today</h2><a href="/xposure">Full index <svg class="ic" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg></a></div>
    <p class="hint">How much ${chains.map(c => CHAIN_NAME[c]).join(', ').replace(/, ([^,]*)$/, ' and $1')} already sits behind a public key on chain.</p>
    <div class="ixp-grid" id="xpGrid">${chains.map(c => `<div class="ixp-k" data-c="${c}"><span><img src="/chains/${c.toLowerCase()}.svg" alt="" width="18" height="18">${CHAIN_NAME[c]}</span><b>–</b><small>loading</small></div>`).join('')}</div>
  </section>

  <section class="panel icheck" aria-labelledby="chkH">
    <h2 id="chkH">Are you Xposed?</h2>
    <p class="hint">Paste a BTC, ETH or SOL address. It goes only from your browser to public explorers. We store nothing.</p>
    <form class="icheck-f" id="qf" autocomplete="off">
      <label class="sr" for="qaddr">Wallet address</label>
      <input id="qaddr" type="text" spellcheck="false" placeholder="Paste a BTC, ETH or SOL address">
      <button type="submit" class="cta" id="qgo">Check</button>
    </form>
    <div id="qout" aria-live="polite"></div>
  </section>
${rel.length ? `
  <section aria-labelledby="relH">
    <h2 id="relH" style="margin-top:28px">Related on PQIntel</h2>
    <div class="ilist">
${rel.map(o => card(o, { compact: true })).join('\n')}
    </div>
  </section>` : ''}${crel.length ? `
  <section class="icross" aria-labelledby="cxrH">
    <h2 id="cxrH" style="margin-top:28px">Related on ${CX_LOGO}</h2>
    <div class="ilist">
${crel.map(cxCard).join('\n')}
    </div>
  </section>` : ''}
</div></section>
</main>

${FOOT}`;
  return page({
    title: `${it.title} | PQIntel`,
    ogTitle: it.title,
    desc: it.take,
    path: `/intel/${it.id}`,
    ogType: 'article',
    extraHead: `<meta property="article:published_time" content="${esc(it.date)}">\n`,
    body,
  });
}

const rfc822 = d => new Date(d + 'T00:00:00Z').toUTCString();
const xml = s => esc(s).replace(/&#39;/g, '&apos;');

// Pinned essential reads are background, not news, so they stay out of the feed.
function renderFeed(items) {
  const s = sorted(items.filter(i => !i.pinned)).sort((a, b) => b.added.localeCompare(a.added) || b.date.localeCompare(a.date));
  const last = s.reduce((m, i) => i.added > m ? i.added : m, '1970-01-01');
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
<title>PQIntel by PQXposed</title>
<link>${SITE}/intel</link>
<description>Curated post-quantum news and research for Bitcoin, Ethereum and Solana keys.</description>
<language>en</language>
<lastBuildDate>${rfc822(last)}</lastBuildDate>
<atom:link href="${SITE}/intel/feed.xml" rel="self" type="application/rss+xml"/>
${s.map(i => `<item>
<title>${xml(i.title)}</title>
<link>${xml(i.url)}</link>
<guid isPermaLink="true">${SITE}/intel/${i.id}</guid>
<pubDate>${rfc822(i.added)}</pubDate>
<source url="${SITE}/intel/feed.xml">PQIntel</source>
<description>${xml(`${i.take} (${i.source}, ${fmtD(i.date)})`)}</description>
${[...i.chains, ...i.tags].map(c => `<category>${xml(c)}</category>`).join('\n')}
</item>`).join('\n')}
</channel>
</rss>
`;
}

// Homepage block data: the 3 newest non-pinned items. The page hides the block when newest is stale.
function renderLatest(items) {
  const top = sorted(items).filter(i => !i.pinned).slice(0, 3).map(({ id, title, url, source, date, chains, tags, take }) => ({ id, title, url, source, date, chains, tags, take }));
  return JSON.stringify({ staleDays: STALE_DAYS, items: top }) + '\n';
}

export function renderAll(items, { cx = [], v = null } = {}) {
  const files = new Map();
  files.set('intel/index.html', renderIndex(items, cx));
  for (const it of items) files.set(`intel/${it.id}.html`, renderItem(it, items, cx, v));
  files.set('intel/feed.xml', renderFeed(items));
  files.set('data/intel/latest.json', renderLatest(items));
  return files;
}

// Write (or with check=true, compare) generated files. Returns the list of stale paths.
export function build({ check = false, allowTodo = false } = {}) {
  const items = load();
  const errs = validate(items, { allowTodo });
  if (errs.length) throw new Error('intel.json is invalid:\n  ' + errs.join('\n  '));
  const v = vocab(), files = renderAll(items, { cx: loadCross(v), v }), stale = [];
  mkdirSync(join(ROOT, 'intel'), { recursive: true });
  for (const [p, c] of files) {
    const f = join(ROOT, p);
    if (!existsSync(f) || readFileSync(f, 'utf8') !== c) { stale.push(p); if (!check) writeFileSync(f, c); }
  }
  // Remove pages for items that were deleted.
  for (const f of readdirSync(join(ROOT, 'intel'))) {
    const p = `intel/${f}`;
    if (f.endsWith('.html') && !files.has(p)) { stale.push(p); if (!check) unlinkSync(join(ROOT, p)); }
  }
  return stale;
}

/* ---------- collection (daily workflow) ---------- */
// Fixed allowlist. Each source gets default chains and tags; the maintainer fixes them in the PR.
export const FEEDS = [
  { name: 'NIST', url: 'https://www.nist.gov/news-events/news/rss.xml', chains: ['ALL'], tags: ['standards'] },
  { name: 'NIST CSRC', url: 'https://csrc.nist.gov/csrc/media/feeds/metafeeds/all.rss', chains: ['ALL'], tags: ['standards'] },
  { name: 'bitcoin/bips', url: 'https://github.com/bitcoin/bips/commits/master.atom', chains: ['BTC'], tags: ['protocol'] },
  { name: 'Delving Bitcoin', url: 'https://delvingbitcoin.org/latest.rss', chains: ['BTC'], tags: ['protocol'] },
  { name: 'bitcoindev', url: 'https://groups.google.com/g/bitcoindev/feed/atom_v1_0_msgs.xml', chains: ['BTC'], tags: ['protocol'] },
  { name: 'Ethereum Foundation Blog', url: 'https://blog.ethereum.org/feed.xml', chains: ['ETH'], tags: ['protocol'] },
  { name: 'Ethereum Research', url: 'https://ethresear.ch/latest.rss', chains: ['ETH'], tags: ['research'] },
  { name: 'Solana', url: 'https://solana.com/news/rss.xml', chains: ['SOL'], tags: ['protocol'] },
  { name: 'CoinDesk', url: 'https://www.coindesk.com/arc/outboundfeeds/rss/', chains: ['ALL'], tags: ['industry'] },
  { name: 'Cointelegraph', url: 'https://cointelegraph.com/rss', chains: ['ALL'], tags: ['industry'] },
  { name: 'The Block', url: 'https://www.theblock.co/rss.xml', chains: ['ALL'], tags: ['industry'] },
  { name: 'Decrypt', url: 'https://decrypt.co/feed', chains: ['ALL'], tags: ['industry'] },
  { name: 'Bitcoin Magazine', url: 'https://bitcoinmagazine.com/.rss/full/', chains: ['BTC'], tags: ['industry'] },
  { name: 'Watcher Guru', url: 'https://watcher.guru/news/feed', chains: ['ALL'], tags: ['industry'] },
  // Exchanges and custodians: their own announcements on protecting customer keys.
  { name: 'Coinbase', url: 'https://www.coinbase.com/blog/rss.xml', chains: ['ALL'], tags: ['industry'] },
  { name: 'Kraken', url: 'https://blog.kraken.com/feed', chains: ['ALL'], tags: ['industry'] },
  // Quantum labs and preprints, where resource estimates like Google's first appear.
  { name: 'Google Research', url: 'https://research.google/blog/rss/', chains: ['ALL'], tags: ['research'] },
  { name: 'Google Quantum AI', url: 'https://blog.google/technology/research/rss/', chains: ['ALL'], tags: ['research'] },
  { name: 'IBM Quantum', url: 'https://www.ibm.com/quantum/blog/rss.xml', chains: ['ALL'], tags: ['hardware'] },
  { name: 'arXiv', url: 'https://export.arxiv.org/api/query?search_query=%28cat:quant-ph+OR+cat:cs.CR%29+AND+%28abs:bitcoin+OR+abs:cryptocurrency+OR+abs:blockchain+OR+abs:secp256k1+OR+abs:ECDSA+OR+abs:%22elliptic+curve%22%29&sortBy=submittedDate&sortOrder=descending&max_results=50', chains: ['ALL'], tags: ['research'], strict: true },
];
export const KEYWORDS = /\b(quantum|post-quantum|pqc|ml-dsa|slh-dsa|ml-kem|fips[- ]20[345]|bip[- ]?360|bip[- ]?361|p2qrh|p2mr|sphincs|winternitz|cnsa 2\.0|shor'?s)\b/i;
const MAX_NEW = 15, MAX_AGE_DAYS = 14, MIN_SCORE = 2;
// "strict" sources (labs, preprints) publish plenty of quantum work unrelated to keys: they also need a crypto term.
const CRYPTO_CTX = /\b(bitcoin|btc|ethereum|solana|crypto(currenc(y|ies)|graphy)?|blockchain|wallets?|custod(y|ian)|private keys?|public keys?|signatures?|ecdsa|ecc|elliptic[- ]curves?|secp256k1|ed25519|rsa)\b/i;

// Relevance score: ranks candidates so a capped run keeps the news that matters for exposed keys.
const SIGNALS = [
  [/\b(shor'?s|elliptic[- ]curves?|ecdsa|secp256k1|ecdlp|private[- ]keys?|block times?)\b/i, 4],
  [/\b(break|crack|attack|recover|threat|vulnerab\w*|q-?day|cryptographically relevant)\w*/i, 3],
  [/\b(qubits?|logical qubits?|resource estimates?|toffoli|error[- ]correct\w*|fault[- ]tolerant)\b/i, 2],
  [/\b(coinbase|binance|kraken|blackrock|fidelity|bitgo|anchorage|custod(y|ian)|exchange|etf)\b/i, 2],
  [/\b(post-quantum|quantum[- ](safe|resistant|secure|proof)|pqc|bip[- ]?36[01]|p2qrh|p2mr|ml-dsa|slh-dsa|falcon|migrat\w*)\b/i, 2],
  [/\b(google|quantum ai|ibm|ionq|quantinuum|psiquantum|microsoft|nist)\b/i, 1],
  [/\b(bitcoin|ethereum|solana|crypto\w*)\b/i, 1],
];
export const score = text => SIGNALS.reduce((n, [re, w]) => n + (re.test(text) ? w : 0), 0);
// The same story from several outlets: keep the first (best-scored) one.
const words = t => new Set(t.toLowerCase().match(/[a-z0-9]{3,}/g) || []);
export const sameStory = (a, b) => { const A = words(a), B = words(b); const n = [...A].filter(w => B.has(w)).length; return n / Math.min(A.size || 1, B.size || 1) >= 0.7; };

const cp = n => (n >= 0x20 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff)) || n === 9 || n === 10 || n === 13 ? String.fromCodePoint(n) : ' ';
// Decodes entities and strips control characters, which are invalid in feed.xml.
const decode = s => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, ' ')
  .replace(/&#(\d+);/g, (_, n) => cp(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => cp(parseInt(n, 16)))
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
  .replace(/&(amp|lt|gt|quot|apos|nbsp);/g, (_, e) => ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }[e])).replace(/\s+/g, ' ').trim();
const tagText = (b, t) => { const m = b.match(new RegExp(`<${t}\\b[^>]*>([\\s\\S]*?)</${t}>`, 'i')); return m ? decode(m[1]) : ''; };

// Minimal RSS 2.0 / Atom parser: enough for title, link, date and summary.
export function parseFeed(text) {
  const out = [];
  for (const [, b] of text.matchAll(/<(?:item|entry)\b[^>]*>([\s\S]*?)<\/(?:item|entry)>/gi)) {
    const href = b.match(/<link\b[^>]*rel=["']alternate["'][^>]*href=["']([^"']+)/i) || b.match(/<link\b[^>]*href=["']([^"']+)/i);
    const link = href ? decode(href[1]) : tagText(b, 'link');
    const when = tagText(b, 'pubDate') || tagText(b, 'published') || tagText(b, 'updated') || tagText(b, 'dc:date');
    const categories = [...b.matchAll(/<category\b[^>]*>([\s\S]*?)<\/category>/gi)].map(m => decode(m[1])).filter(Boolean);
    out.push({ title: tagText(b, 'title'), link, date: when ? new Date(when) : null, summary: tagText(b, 'description') || tagText(b, 'summary') || tagText(b, 'content'), categories });
  }
  return out;
}

// At most 8 words and 70 chars, so date + slug + suffix stays under the 90-char id limit.
const slug = s => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').split('-').slice(0, 8).join('-').slice(0, 70).replace(/-+$/, '') || 'item';
const guessChains = (text, dflt) => {
  const c = [/\bbitcoin|\bbtc\b|\bbip[- ]?\d/i.test(text) && 'BTC', /\bethereum|\beth\b|\beip[- ]?\d/i.test(text) && 'ETH', /\bsolana|\bsol\b/i.test(text) && 'SOL'].filter(Boolean);
  return c.length ? c : dflt;
};

export async function collect({ today = new Date().toISOString().slice(0, 10), fetcher = fetch, log = console } = {}) {
  const items = load(), seen = new Set(items.map(i => normUrl(i.url))), ids = new Set(items.map(i => i.id));
  const cutoff = Date.parse(today) - MAX_AGE_DAYS * 864e5, found = [];
  for (const f of FEEDS) {
    let entries = [];
    try {
      const r = await fetcher(f.url, { headers: { 'user-agent': 'pqintel-collector (+https://github.com/meemimos/pqxposed)', accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml' }, signal: AbortSignal.timeout(20000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      entries = parseFeed(await r.text());
    } catch (e) { log.warn(`skip ${f.name}: ${e.message}`); continue; }
    let n = 0;
    for (const e of entries) {
      if (/^Merge (pull request|branch)\b/i.test(e.title)) continue;
      if (/^http:\/\/(export\.)?arxiv\.org\//.test(e.link)) e.link = e.link.replace(/^http:\/\/(export\.)?/, 'https://');
      const text = `${e.title} ${e.summary}`;
      if (!e.title || !/^https:\/\//.test(e.link) || !KEYWORDS.test(text) || (f.strict && !CRYPTO_CTX.test(text))) continue;
      if (e.date && !isNaN(e.date) && e.date.getTime() < cutoff) continue;
      const nu = normUrl(e.link); if (seen.has(nu)) continue; seen.add(nu);
      const date = e.date && !isNaN(e.date) ? e.date.toISOString().slice(0, 10) : today;
      let id = `${date}-${slug(e.title)}`; for (let k = 2; ids.has(id); k++) id = `${date}-${slug(e.title)}-${k}`; ids.add(id);
      const cand = { id, title: e.title.slice(0, 160), url: e.link, source: f.name, date, added: today, chains: guessChains(`${e.title} ${e.summary}`, f.chains), tags: f.tags, take: 'TODO', tldr: ['TODO', 'TODO', 'TODO'], pinned: false };
      // One bad candidate must not fail the whole daily run: skip it with a warning.
      const bad = validate([cand], { allowTodo: true });
      if (bad.length) { log.warn(`skip candidate from ${f.name}: ${bad.join('; ')}`); continue; }
      const sc = score(text);
      if (sc < MIN_SCORE) continue; // "quantum" alone: token names, unrelated physics.
      found.push({ cand, score: sc });
      n++;
    }
    log.log(`${f.name}: ${entries.length} entries, ${n} candidates`);
  }
  // Highest score first, then newest. Drop repeats of a story already kept.
  const add = [];
  for (const { cand } of found.sort((a, b) => b.score - a.score || b.cand.date.localeCompare(a.cand.date))) {
    if (add.length >= MAX_NEW) break;
    if (items.some(i => sameStory(i.title, cand.title)) || add.some(a => sameStory(a.title, cand.title))) { log.log(`skip repeat: ${cand.title}`); continue; }
    add.push(cand);
  }
  if (add.length) writeFileSync(JSON_PATH, JSON.stringify([...items, ...add], null, 2) + '\n');
  return add;
}

/* ---------- X drafts (after merge) ---------- */
// X counts every link as 23 characters.
export const xLength = t => [...t.replace(/https?:\/\/\S+/g, 'x'.repeat(23))].length;
export function drafts(oldItems, newItems) {
  const old = new Set(oldItems.map(i => i.id));
  return sorted(newItems.filter(i => !old.has(i.id) && !i.pinned && i.take.trim() !== 'TODO')).map(i => {
    const url = `${SITE}/intel/${i.id}`;
    let text = `${i.title}\n\n${i.take}\n\n${url}`;
    if (xLength(text) > 280) text = `${i.take}\n\n${url}`;
    return { id: i.id, url, text, chars: xLength(text) };
  });
}

// Monthly stat post: new P2PK keys in the last full month, from the public counts.
const MONTH = m => new Date(m + '-01T00:00:00Z').toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
export function statDraft(st) {
  const lm = st.lastMonth, n = v => v.toLocaleString('en-US');
  const text = `New Bitcoin keys exposed via P2PK in ${MONTH(lm.m)}: +${n(lm.n)}\n\n${n(st.keys)} keys in plain view on chain since ${st.firstMonth.slice(0, 4)}, ${n(st.satoshiEra.keys)} of them Satoshi-era.\n\nIs yours one?\n${SITE}/xposure`;
  return { text, chars: xLength(text) };
}

/* ---------- CLI ---------- */
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [cmd, arg] = process.argv.slice(2);
  if (cmd === 'build') {
    const check = arg === '--check';
    const stale = build({ check, allowTodo: true });
    if (check && stale.length) { console.error(`Generated PQIntel files are out of date. Run: node scripts/pqintel.mjs build\n  ${stale.join('\n  ')}`); process.exit(1); }
    console.log(stale.length ? `${check ? 'stale' : 'wrote'}: ${stale.join(', ')}` : 'PQIntel files up to date');
  } else if (cmd === 'collect') {
    const add = await collect();
    console.log(`${add.length} new candidate(s)`);
    build({ allowTodo: true });
  } else if (cmd === 'cross') {
    const i = process.argv.indexOf('--from');
    console.log(`cyberXposed: ${await cross(i > 0 ? { from: process.argv[i + 1] } : {})} relevant incident(s) in data/intel/cyberxposed.json`);
    build({ allowTodo: true });
  } else if (cmd === 'drafts') {
    // No old file (first merge) means nothing is new: treat every current item as already posted.
    const oldItems = arg && existsSync(arg) && readFileSync(arg, 'utf8').trim() ? JSON.parse(readFileSync(arg, 'utf8')) : load();
    const d = drafts(oldItems, load());
    if (!d.length) { console.log('No new items to post.'); process.exit(0); }
    console.log(`## X drafts for ${d.length} new PQIntel item(s)\n\nPost these by hand. Each link unfurls with the item's title, take and the PQXposed card.\n`);
    for (const x of d) {
      const fence = '`'.repeat(Math.max(3, ...(x.text.match(/`+/g) || []).map(r => r.length + 1)));
      console.log(`### ${x.id} (${x.chars}/280)\n\n${fence}text\n${x.text}\n${fence}\n`);
    }
  } else if (cmd === 'stat') {
    const d = statDraft(JSON.parse(readFileSync(join(ROOT, 'data/xposure/p2pk-stats.json'), 'utf8')));
    console.log(`## Monthly P2PK stat (${d.chars}/280)\n\n\`\`\`text\n${d.text}\n\`\`\`\n`);
  } else {
    console.error('usage: node scripts/pqintel.mjs build [--check] | collect | cross [--from FILE] | drafts OLD.json | stat');
    process.exit(2);
  }
}
