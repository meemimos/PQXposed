import assert from 'node:assert/strict';
import { test as t } from 'node:test';
import { parseFeed, reading, pick, articleUrl, syncFallbacks } from '../scripts/btc-exposure.mjs';

const POINTS = [{ d: '2026-11-10', btc: 7120000, pct: 35.4, src: 'https://cryptobriefing.com/x/' }];
const rss = items => `<?xml version="1.0"?><rss><channel>${items.map(i => `<item><title><![CDATA[${i.title}]]></title><link>${i.link}</link><pubDate>${i.date}</pubDate><description>${i.desc || ''}</description>${i.src ? `<source url="${i.src}">x</source>` : ''}</item>`).join('')}</channel></rss>`;
const items = (xml, own = false) => parseFeed(xml).map(i => ({ ...i, own }));

t('reads the total, not the sub-figures', () => {
  assert.deepEqual(reading({ title: 'Glassnode: 7.45 million BTC (37.3%) now have exposed public keys', body: 'Reuse covers 4.4 million BTC; 1.92 million BTC (9.6%) is structural.' }), { btc: 7450000, pct: 37.3 });
  assert.equal(reading({ title: 'Glassnode says 1.92M BTC structurally exposed (9.6%)', body: '' }), null);
  assert.equal(reading({ title: 'Bitcoin hits 7.5 million BTC on exchanges, 37.5%', body: 'no source named' }), null);
  assert.equal(reading({ title: 'Glassnode: 7.45 million BTC exposed', body: 'no percent' }), null);
});

t('a news figure needs two outlets', () => {
  const one = items(rss([{ title: 'Glassnode: 7.45M BTC with exposed public keys, 37.3% of supply', link: 'https://news.google.com/rss/articles/abc', date: 'Mon, 07 Dec 2026 10:00:00 GMT', src: 'https://www.coindesk.com' }]));
  assert.equal(pick(one, POINTS), null);
  const two = one.concat(items(rss([{ title: 'Quantum: Glassnode flags 7.45 million BTC exposed (37.3%)', link: 'https://www.bing.com/news/apiclick.aspx?url=https%3A%2F%2Fwww.theblock.co%2Fpost%2F1%2Fglassnode-quantum&c=1', date: 'Tue, 08 Dec 2026 10:00:00 GMT' }])));
  assert.deepEqual(pick(two, POINTS), { d: '2026-12-07', btc: 7450000, pct: 37.3, src: 'https://www.theblock.co/post/1/glassnode-quantum' });
});

t("Glassnode's own post counts alone and wins", () => {
  const own = items(rss([{ title: 'Quantum exposed supply update', link: 'https://research.glassnode.com/quantum-update/', date: 'Wed, 09 Dec 2026 10:00:00 GMT', desc: '&lt;p&gt;Glassnode data: 7.4 million BTC, or 37.0% of supply, has exposed public keys.&lt;/p&gt;' }]), true);
  assert.deepEqual(pick(own, POINTS), { d: '2026-12-09', btc: 7400000, pct: 37, src: 'https://research.glassnode.com/quantum-update/' });
});

t('ignores old, repeated or implausible figures', () => {
  const mk = (title, date) => items(rss([{ title, link: 'https://a.com/1', date }, { title, link: 'https://b.com/2', date }]));
  assert.equal(pick(mk('Glassnode: 7.12M BTC exposed public keys, 35.4%', 'Mon, 07 Dec 2026 10:00:00 GMT'), POINTS), null); // same as last row
  assert.equal(pick(mk('Glassnode: 6.04M BTC exposed public keys, 30.2%', 'Mon, 07 Dec 2026 10:00:00 GMT'), POINTS), null); // big drop: an old figure re-reported
  assert.equal(pick(mk('Glassnode: 7.45M BTC exposed public keys, 37.3%', 'Mon, 02 Nov 2026 10:00:00 GMT'), POINTS), null); // older than last row
});

t('article urls', () => {
  assert.equal(articleUrl('https://news.google.com/rss/articles/x', null), null);
  assert.equal(articleUrl('javascript:alert(1)'), null);
});

t('fallbacks follow the new row', () => {
  const row = { d: '2026-12-07', btc: 7450000, pct: 37.3, src: 'https://www.theblock.co/post/1' };
  const { js, html } = syncFallbacks(
    "  btcExposed: { v: 7.12e6, src: 'Glassnode, via Cryptobriefing', asOf: '2026-11-10' }, // note\n",
    '<b id="tickBtc">7.12M BTC</b><span id="tickSrc">at risk (Glassnode, via Cryptobriefing, as of 10 Nov 2026)</span>', row);
  assert.equal(js, "  btcExposed: { v: 7.45e6, src: 'Glassnode, via Theblock', asOf: '2026-12-07' }, // synced by scripts/btc-exposure.mjs\n");
  assert.equal(html, '<b id="tickBtc">7.45M BTC</b><span id="tickSrc">at risk (Glassnode, via Theblock, as of 7 Dec 2026)</span>');
});
