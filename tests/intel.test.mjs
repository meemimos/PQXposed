// PQIntel schema and generated-file checks. Run with: node tests/intel.test.mjs
import { load, validate, build, parseFeed, drafts, xLength, normUrl, renderAll, related } from '../scripts/pqintel.mjs';

let fail = 0;
const ok = (cond, msg) => { if (!cond) { fail++; console.error(`FAIL ${msg}`); } else console.log(`ok   ${msg}`); };

const items = load();
const errs = validate(items);
for (const e of errs) console.error(`  ${e}`);
ok(errs.length === 0, `intel.json schema (${items.length} items, no TODO takes)`);
ok(items.some(i => i.pinned) && items.some(i => !i.pinned), 'has pinned essential reads and feed items');

const stale = build({ check: true, allowTodo: true });
ok(stale.length === 0, `generated files are up to date${stale.length ? `: ${stale.join(', ')} (run node scripts/pqintel.mjs build)` : ''}`);

// The schema rejects bad items.
const base = { id: 'x-1', title: 'T', url: 'https://example.com/a', source: 'S', date: '2026-01-01', added: '2026-01-02', chains: ['BTC'], tags: ['research'], take: 'Fine.', tldr: ['One.', 'Two.', 'Three.'], pinned: false };
ok(validate([base]).length === 0, 'schema accepts a valid item');
ok(validate([{ ...base, take: 'TODO' }]).length === 1, 'schema rejects a TODO take');
ok(validate([{ ...base, take: 'TODO' }], { allowTodo: true }).length === 0, 'collector may build TODO drafts');
ok(validate([{ ...base, take: 'x'.repeat(201) }]).length === 1, 'schema rejects a take over 200 chars');
ok(validate([{ ...base, take: 'Time to buy.' }]).length === 1, 'schema rejects buy/sell language');
ok(validate([{ ...base, chains: ['DOGE'] }]).length === 1, 'schema rejects unknown chains');
ok(validate([{ ...base, tags: ['memes'] }]).length === 1, 'schema rejects unknown tags');
ok(validate([{ ...base, url: 'http://example.com' }]).length === 1, 'schema rejects non-https urls');
ok(validate([{ ...base, url: 'https://user:pass@example.com/a' }]).length === 1, 'schema rejects urls with credentials');
ok(validate([{ ...base, url: 'https://' }]).length >= 1, 'schema rejects a bare https://');
ok(validate([{ ...base, date: '2026-02-30' }]).length === 1, 'schema rejects impossible dates');
ok(validate([base, { ...base, id: 'x-2', url: 'https://www.example.com/a/' }]).length === 1, 'schema rejects duplicate urls');
ok(validate([{ ...base, tldr: ['One.', 'Two.'] }]).length === 1, 'schema requires exactly 3 TL;DR bullets');
ok(validate([{ ...base, tldr: ['One.', 'TODO', 'Three.'] }]).length === 1, 'schema rejects TODO TL;DR bullets');
ok(validate([{ ...base, tldr: ['x'.repeat(141), 'Two.', 'Three.'] }]).length === 1, 'schema rejects TL;DR bullets over 140 chars');
const { added, ...noAdded } = base;
ok(validate([noAdded]).some(e => e.includes('missing "added"')), 'schema requires "added"');

// Rendering escapes text and every outbound link is noopener noreferrer.
const evil = { ...base, id: 'evil', title: '<script>alert(1)</script>', take: 'a "quoted" <b>take</b>' };
const html = renderAll([evil]).get('intel/evil.html');
ok(!html.includes('<script>alert') && !html.includes('<b>take</b>'), 'rendering escapes titles and takes');
const pages = [...renderAll(items)].filter(([p]) => p.endsWith('.html')).map(([, c]) => c);
const blank = pages.flatMap(c => c.match(/<a [^>]*target="_blank"[^>]*>/g) || []);
ok(blank.length > 0 && blank.every(a => a.includes('rel="noopener noreferrer"')), 'outbound links use rel="noopener noreferrer"');
ok(pages.every(c => !/fonts\.googleapis|fonts\.gstatic|<img [^>]*src="https?:/.test(c)), 'no third-party fonts or images on /intel pages');
const one = renderAll(items).get(`intel/${items[0].id}.html`);
ok(one.includes(`og:url" content="https://pqxposed.vercel.app/intel/${items[0].id}"`) && one.includes('og:description'), 'item pages carry their own OG tags');

const rel = related(items[0], items);
ok(rel.length > 0 && rel.length <= 3 && !rel.some(o => o.id === items[0].id), 'related items exclude the item itself');
ok(one.includes('TL;DR') && one.includes('id="qf"') && one.includes('href="/xposure"'), 'item pages have TL;DR, the checker and an Xposure link');

// RSS 2.0 basics.
const rss = renderAll(items).get('intel/feed.xml');
ok(rss.startsWith('<?xml') && rss.includes('<rss version="2.0"') && (rss.match(/<item>/g) || []).length === items.filter(i => !i.pinned).length, 'feed.xml is RSS 2.0 with one <item> per non-pinned entry');
ok(!/&(?!amp;|lt;|gt;|quot;|apos;)/.test(rss), 'feed.xml has no unescaped ampersands');

// Collector parsing and X drafts.
const rssIn = '<rss><channel><item><title><![CDATA[BIP-360 &amp; quantum]]></title><link>https://ex.com/a?utm=1</link><pubDate>Mon, 07 Dec 2026 10:00:00 GMT</pubDate></item></channel></rss>';
const atomIn = '<feed><entry><title>Post-quantum note</title><link rel="alternate" href="https://ex.com/b"/><updated>2026-12-06T00:00:00Z</updated></entry></feed>';
const [r1] = parseFeed(rssIn), [a1] = parseFeed(atomIn);
ok(r1.title === 'BIP-360 & quantum' && r1.link === 'https://ex.com/a?utm=1' && r1.date.toISOString().startsWith('2026-12-07'), 'parses RSS items');
ok(a1.link === 'https://ex.com/b' && a1.title === 'Post-quantum note', 'parses Atom entries');
ok(normUrl('https://www.ex.com/a/?utm=1#x') === normUrl('https://ex.com/a'), 'dedupes urls ignoring www, query, hash and trailing slash');
const d = drafts(items.slice(1), items);
ok(d.length === 1 && d[0].text.includes(`/intel/${items[0].id}`) && d[0].chars <= 280, 'X draft for a new item fits in 280 chars');
ok(drafts([], [{ ...base, take: 'TODO' }]).length === 0, 'no X drafts for TODO items');
ok(drafts([], [{ ...base, pinned: true }]).length === 0, 'no X drafts for pinned items');
ok(xLength('hi https://example.com/very/long/path') === 26, 'counts links as 23 chars');

// The collector skips bad candidates instead of failing the daily run, and caps ids.
{
  const fs = await import('node:fs'), { collect } = await import('../scripts/pqintel.mjs');
  const orig = fs.readFileSync(new URL('../data/intel/intel.json', import.meta.url), 'utf8');
  const feed = '<rss><item><title>Cryptographically relevant quantum computers threaten implementation vulnerabilities everywhere</title><link>https://ex.com/long</link></item><item><title>quantum bare</title><link>https://</link></item><item><title>quantum attack on bitcoin &#1;ctl</title><link>https://ex.com/ctl</link></item></rss>';
  let add = [];
  try { add = await collect({ today: '2026-12-09', fetcher: async () => ({ ok: true, text: async () => feed }), log: { log() {}, warn() {} } }); }
  finally { fs.writeFileSync(new URL('../data/intel/intel.json', import.meta.url), orig); }
  ok(add.length === 2 && validate(add, { allowTodo: true }).length === 0, 'collector skips invalid candidates and caps long ids');
  ok(add.every(a => !/[\u0000-\u001f]/.test(a.title)), 'collector strips control characters');
}

// Breaking news ranks first, repeats of one story collapse, arXiv links become https, labs need a crypto term.
{
  const fs = await import('node:fs'), { collect, score, sameStory } = await import('../scripts/pqintel.mjs');
  const orig = fs.readFileSync(new URL('../data/intel/intel.json', import.meta.url), 'utf8');
  ok(score('Quantum attacks on elliptic curve cryptography within the block times of most cryptocurrencies') > score('Quantum token lists on exchange'), 'key-breaking research outranks noise');
  ok(score('Coinbase plans to protect all Bitcoin it holds from quantum attacks') >= 6, 'custodian quantum news scores high');
  ok(sameStory('Coinbase plans to protect all Bitcoin it holds from quantum attacks', 'Coinbase to protect all Bitcoin it holds from quantum attacks by 2027'), 'same story from two outlets');
  const rss = '<rss><item><title>Quantum Inc token surges</title><link>https://ex.com/noise</link></item><item><title>Kraken moves custody Bitcoin to fresh keys against quantum attacks</title><link>https://ex.com/cb</link></item><item><title>Kraken moves custody Bitcoin to fresh keys against quantum attacks in 2027</title><link>https://ex.com/cb2</link></item></rss>';
  const atom = '<feed><entry><title>Quantum ECDSA key recovery in block time</title><link href="http://arxiv.org/abs/2612.13694v1" rel="alternate"/></entry><entry><title>Quantum error correction threshold</title><link href="http://arxiv.org/abs/2612.00001v1" rel="alternate"/></entry></feed>';
  let add = [];
  try { add = await collect({ today: '2026-12-10', fetcher: async u => ({ ok: true, text: async () => u.includes('arxiv') ? atom : rss }), log: { log() {}, warn() {} } }); }
  finally { fs.writeFileSync(new URL('../data/intel/intel.json', import.meta.url), orig); }
  ok(add.length === 2, 'drops noise and repeats');
  ok(add[0].url === 'https://arxiv.org/abs/2612.13694v1' && add[0].tags.includes('research'), 'arXiv link upgraded to https and ranked first');
  ok(add.some(a => a.url === 'https://ex.com/cb'), 'keeps the custodian story once');
}

// Cross-posts with cyberXposed: only relevant incidents on its host are kept, and related needs min_score.
{
  const { crossSnapshot, cxRelated, vocab, cxTags } = await import('../scripts/pqintel.mjs');
  const v = vocab();
  const rss = '<rss><channel>'
    + '<item><title>Exchange wallet drained</title><link>https://cyberxposed.vercel.app/incident/ex-2026-12/</link><pubDate>Mon, 07 Dec 2026 10:00:00 GMT</pubDate><description>Hot wallet theft.</description><category>crypto-assets</category><category>supply-chain</category></item>'
    + '<item><title>Hospital ransomware</title><link>https://cyberxposed.vercel.app/incident/hosp-2026-12/</link><description>Patients affected.</description><category>health</category><category>ransomware</category></item>'
    + '<item><title>Bitcoin phish</title><link>https://evil.example/incident/x/</link><category>crypto-assets</category></item>'
    + '</channel></rss>';
  const snap = crossSnapshot(rss, [], v);
  ok(snap.items.length === 1 && snap.items[0].id === 'ex-2026-12', 'cross snapshot keeps only relevant incidents on the cyberXposed host');
  const p = { ...snap.items[0], tags: cxTags(snap.items[0], v) };
  ok(cxRelated({ ...base, title: 'Supply chain attack on wallets', take: 'Fine.', chains: ['BTC'] }, [p], v).length === 1, 'related incident clears min_score');
  ok(cxRelated({ ...base, chains: ['BTC'], take: 'Fine.' }, [p], v).length === 0, 'weak matches are not shown');
  ok(!renderAll(items).get('intel/feed.xml').includes('cyberxposed'), 'sister items never enter our RSS feed');
}

if (fail) { console.error(`\n${fail} failed`); process.exit(1); }
console.log('\nall PQIntel tests passed');
