// Blockchain Xposure page. Reads same-origin static JSON only.
const $ = id => document.getElementById(id);

// Shared header: live price bar and GitHub stars (public data, no address involved).
import('./api.js').then(async api => {
  try {
    const p = await api.prices();
    for (const el of document.querySelectorAll('.pb-i')) {
      const c = el.dataset.c, v = p[c], ch = p.chg?.[c];
      el.querySelector('.pb-p').textContent = `$${v.toLocaleString('en', { maximumFractionDigits: v < 1000 ? 2 : 0 })}`;
      const ce = el.querySelector('.pb-c');
      ce.textContent = ch == null ? '' : `${ch >= 0 ? '▲' : '▼'} ${Math.abs(ch).toFixed(2)}%`;
      ce.className = `pb-c ${ch == null ? '' : ch >= 0 ? 'up' : 'down'}`;
    }
    $('pbSrc').textContent = `CoinGecko · ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
  } catch { $('pricebar').classList.add('stale'); }
});
fetch('https://api.github.com/repos/meemimos/pqxposed').then(r => r.ok ? r.json() : null).then(j => {
  if (j) document.querySelectorAll('[data-gh]').forEach(el => el.textContent = (j.stargazers_count ?? 0).toLocaleString('en'));
}).catch(() => {});

const C = { p2pk: '#FF6FB5', btc: '#FF2D8A', eth: '#8B7CFF', sol: '#22D3A6' };
const money = v => v >= 1e12 ? `$${(v / 1e12).toFixed(2)}T` : v >= 1e9 ? `$${(v / 1e9).toFixed(1)}B` : `$${Math.round(v / 1e6)}M`;
const amt = v => v >= 1e6 ? `${(v / 1e6).toFixed(2)}M` : v >= 1e3 ? `${(v / 1e3).toFixed(1)}K` : `${Math.round(v)}`;
const fmtD = d => new Date(d + 'T00:00:00Z').toLocaleDateString('en', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const bar = (el, parts) => { el.innerHTML = parts.map(([w, c, o]) => `<div style="width:${w}%;background:${c};opacity:${o || 1}"></div>`).join(''); };

const [hist, gn] = await Promise.all(['history', 'btc-glassnode'].map(f => fetch(`/data/xposure/${f}.json`).then(r => r.json())));
// BTC in P2PK outputs from our own node, one point per monthly dataset run (none until the first run).
const pv = await fetch('/data/xposure/p2pk-value.json').then(r => r.ok ? r.json() : null).catch(() => null);
if (pv?.points?.length) $('lgP2pk').hidden = false;
const L = hist.at(-1);
if (!L) { $('usd').textContent = 'Soon'; throw new Error('no data yet'); }

$('upd').textContent = fmtD(L.d);
$('usd').textContent = money(L.usd);
const prev = hist.find(h => h.d >= new Date(Date.parse(L.d) - 30 * 864e5).toISOString().slice(0, 10));
if (prev && prev !== L) { const d = (L.usd - prev.usd) / prev.usd * 100; $('chg').innerHTML = `<b class="hotc">${d >= 0 ? '▲' : '▼'} ${Math.abs(d).toFixed(1)}% in 30 days</b>`; }
$('kBtc').textContent = `${amt(L.btc.exp)} BTC`; $('kBtcS').textContent = `${L.btc.pct}% of supply · Glassnode`;
$('kEth').textContent = `${amt(L.eth.exp)} ETH`; $('kEthS').textContent = `${L.eth.pct}% of wallet ETH, top ${L.eth.n}${L.eth.stale ? ' · not refreshed today' : ''}`;
if (L.sol) { $('kSol').textContent = `${amt(L.sol.exp)} SOL`; $('kSolS').textContent = `${L.sol.pct}% of top ${L.sol.n}${L.sol.stale ? ' · not refreshed today' : ''}`; } else { $('kSol').textContent = '~100%'; $('kSolS').textContent = 'by design · measurement coming soon'; }

const g = gn.points.filter(p => p.d <= L.d).at(-1);
if (g.structural) { const s = g.structural / g.btc * g.pct; bar($('bBtc'), [[s, C.btc], [g.pct - s, C.btc, .5]]); $('dBtc').innerHTML = `<b style="color:${C.btc}">${amt(g.structural)} by design</b> (P2PK, Taproot) · ${amt(g.reuse)} from reuse. As of ${fmtD(g.d)}.`; }
else { bar($('bBtc'), [[L.btc.pct, C.btc]]); $('dBtc').innerHTML = `<b style="color:${C.btc}">${amt(L.btc.exp)} BTC</b>, ${L.btc.pct}% of supply. Glassnode, ${fmtD(L.btc.asOf)}.`; }
bar($('bEth'), [[L.eth.pct, C.eth]]);
$('dEth').innerHTML = `<b style="color:${C.eth}">${amt(L.eth.exp)} ETH exposed</b> of ${amt(L.eth.tot - L.eth.contracts)} held by wallets in the top ${L.eth.n} accounts. ${amt(L.eth.contracts)} more sits in contracts, which have no key.`;
if (L.sol) { bar($('bSol'), [[L.sol.pct, C.sol]]); $('dSol').innerHTML = `<b style="color:${C.sol}">${amt(L.sol.exp)} SOL on-curve</b> of ${amt(L.sol.tot)} in the ${L.sol.n} largest accounts.`; }
else $('dSol').textContent = 'Every Solana wallet address is its public key. Daily measurement coming soon.';
$('mBtc').innerHTML = `Latest: <a href="${g.src}" target="_blank" rel="noopener">${fmtD(g.d)}</a>.`;
$('mEthN').textContent = L.eth.n;

const share = `${money(L.usd)} in BTC, ETH and SOL sits behind public keys already on chain. Is yours part of it?`;
$('ogN').textContent = money(L.usd); $('ogD').textContent = fmtD(L.d);
$('shareX').href = `https://x.com/intent/post?text=${encodeURIComponent(share)}&url=${encodeURIComponent('https://pqxposed.vercel.app/xposure')}`;
$('copy').onclick = async () => { await navigator.clipboard.writeText('https://pqxposed.vercel.app/xposure'); $('copy').textContent = 'Copied'; $('srStatus').textContent = 'Link copied'; };

// Chart
const series = unit => {
  const btcPts = [...gn.points.filter(p => p.d < hist[0].d).map(p => ({ d: p.d, pct: p.pct, usd: null })), ...hist.map(h => ({ d: h.d, pct: h.btc.pct, usd: h.btc.exp * h.px.BTC }))];
  return [
    ['btc', 'BTC', btcPts],
    ['eth', 'ETH', hist.filter(h => h.eth && !h.eth.stale).map(h => ({ d: h.d, pct: h.eth.pct, usd: h.eth.exp * h.px.ETH }))],
    ['p2pk', 'BTC P2PK', (pv?.points || []).map(p => ({ d: p.d, pct: p.pct, usd: (hist.find(h => h.d === p.d) || L).px.BTC * p.btc }))],
    ['sol', 'SOL', hist.filter(h => h.sol && !h.sol.stale).map(h => ({ d: h.d, pct: h.sol.pct, usd: h.sol.exp * h.px.SOL }))],
  ].map(([k, n, pts]) => [k, n, pts.filter(p => p[unit] != null)]);
};
let unitNow = 'pct', rw = 0;
function draw(unit) {
  unitNow = unit;
  const el = $('chart'), W = Math.round(Math.max(300, Math.min(1180, el.clientWidth || 1180))), H = W < 600 ? 220 : 320, P = 48;
  el.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const S = series(unit), all = S.flatMap(s => s[2]);
  const t = all.map(p => Date.parse(p.d)), t0 = Math.min(...t), t1 = Math.max(...t, t0 + 864e5);
  const ymax = unit === 'pct' ? 100 : Math.max(...all.map(p => p.usd)) * 1.15;
  const X = d => P + (Date.parse(d) - t0) / (t1 - t0) * (W - P - 20), Y = v => H - 30 - v / ymax * (H - 60);
  let s = '';
  for (let i = 0; i <= 4; i++) { const v = ymax * i / 4, y = Y(v); s += `<line x1="${P}" x2="${W}" y1="${y}" y2="${y}" stroke="var(--line)"/><text x="0" y="${y + 4}" fill="var(--mute)" font-size="12">${unit === 'pct' ? v + '%' : money(v)}</text>`; }
  (W < 600 ? [t0, t1] : [t0, (t0 + t1) / 2, t1]).forEach(v => { const d = new Date(v).toISOString().slice(0, 10); s += `<text x="${X(d)}" y="${H - 8}" fill="var(--mute)" font-size="12" text-anchor="${v === t0 ? 'start' : v === t1 ? 'end' : 'middle'}">${fmtD(d)}</text>`; });
  for (const [k, , pts] of S) {
    if (!pts.length) continue;
    s += `<path d="${pts.map((p, i) => (i ? 'L' : 'M') + X(p.d) + ' ' + Y(p[unit])).join('')}" fill="none" stroke="${C[k]}" stroke-width="3"${k === 'p2pk' ? ' stroke-dasharray="6 5"' : ''}/>`;
    s += pts.map(p => `<circle cx="${X(p.d)}" cy="${Y(p[unit])}" r="${pts.length < 40 ? 4 : 0}" fill="${C[k]}"/>`).join('');
  }
  const svg = el; svg.innerHTML = s;
  // The hover tooltip is mouse only, so the chart's accessible name carries the latest values.
  const latest = S.filter(([, , pts]) => pts.length).map(([, n, pts]) => `${n} ${unit === 'pct' ? pts.at(-1).pct + '%' : money(pts.at(-1).usd)}`);
  svg.setAttribute('aria-label', `Exposed ${unit === 'pct' ? 'share' : 'value'} per chain over time. Latest: ${latest.join(', ')}.`);
  svg.onmousemove = e => {
    const r = svg.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * W;
    const lines = S.map(([k, n, pts]) => { const p = pts.reduce((a, b) => Math.abs(X(b.d) - x) < Math.abs(X(a.d) - x) ? b : a, pts[0]); return p && `<span style="color:${C[k]}">${n} ${unit === 'pct' ? p.pct + '%' : money(p.usd)}</span> <span class="sm">${fmtD(p.d)}</span>`; }).filter(Boolean);
    const tip = $('tip'); tip.innerHTML = lines.join('<br>'); tip.style.display = 'block';
    tip.style.left = Math.min(e.clientX - r.left + 30, r.width - 180) + 'px'; tip.style.top = (e.clientY - r.top + 40) + 'px';
  };
  svg.onmouseleave = () => { $('tip').style.display = 'none'; };
}
document.querySelectorAll('#unitSeg button').forEach(b => b.onclick = () => {
  document.querySelectorAll('#unitSeg button').forEach(x => x.setAttribute('aria-pressed', x === b));
  draw(b.dataset.u);
});
draw('pct');
addEventListener('resize', () => { const w = $('chart').clientWidth; if (Math.abs(w - rw) > 40) { rw = w; draw(unitNow); } });
