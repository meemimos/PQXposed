// Blockchain Xposure: P2PK keys over time. Reads same-origin static JSON only
// (data/xposure/p2pk-timeline.json, built from data/p2pk by scripts/p2pk-timeline.mjs).
const $ = id => document.getElementById(id);
const PINK = '#FF2D8A';
const num = v => v.toLocaleString('en');
const short = v => v >= 1e3 ? `${+(v / 1e3).toFixed(v >= 1e4 ? 0 : 1)}K` : `${v}`;
const fmtM = m => new Date(m + '-01T00:00:00Z').toLocaleDateString('en', { month: 'short', year: 'numeric', timeZone: 'UTC' });

const [tl, gn] = await Promise.all(['p2pk-timeline', 'btc-glassnode'].map(f => fetch(`/data/xposure/${f}.json`).then(r => r.ok ? r.json() : null).catch(() => null)));
if (!tl?.points?.length) { $('p2pk').hidden = true; throw new Error('no P2PK timeline'); }

const P = tl.points, last = P.at(-1);
$('pkNow').textContent = `${num(tl.keys)} keys at block ${num(tl.height)}`;
// BTC value is Glassnode's figure (their structural count covers P2PK and Taproot together).
const g = gn?.points?.filter(p => p.structural).at(-1);
if (g) $('pkVal').innerHTML = `Glassnode puts <b class="hotc">${(g.structural / 1e6).toFixed(2)}M BTC</b> in P2PK and Taproot outputs (<a href="${g.src}" target="_blank" rel="noopener">${new Date(g.d + 'T00:00:00Z').toLocaleDateString('en', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}</a>).`;

let view = 'total', rw = 0;
function draw() {
  const el = $('pkChart'), W = Math.round(Math.max(300, Math.min(1180, el.clientWidth || 1180))), H = W < 600 ? 220 : 300, L = 56, R = 16;
  el.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const ymax = Math.max(...P.map(p => p[view])) * 1.08, bw = (W - L - R) / P.length;
  const X = i => L + (i + .5) * bw, Y = v => H - 30 - v / ymax * (H - 50);
  let s = '';
  for (let i = 0; i <= 4; i++) { const v = ymax * i / 4, y = Y(v); s += `<line x1="${L}" x2="${W - R}" y1="${y}" y2="${y}" stroke="var(--line)"/><text x="0" y="${y + 4}" fill="var(--mute)" font-size="12">${short(Math.round(v))}</text>`; }
  const step = W < 600 ? 4 : 2;
  P.forEach((p, i) => { const y = +p.m.slice(0, 4); if (p.m.endsWith('-01') && y % step === 1) s += `<text x="${X(i)}" y="${H - 8}" fill="var(--mute)" font-size="12" text-anchor="middle">${y}</text>`; });
  if (view === 'total') {
    const line = P.map((p, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(p.total).toFixed(1)}`).join('');
    s += `<path d="${line}L${X(P.length - 1).toFixed(1)} ${Y(0)}L${X(0).toFixed(1)} ${Y(0)}Z" fill="${PINK}" opacity=".12"/>`;
    s += `<path d="${line}" fill="none" stroke="${PINK}" stroke-width="3"/>`;
  } else {
    s += P.map((p, i) => `<rect x="${(X(i) - bw * .4).toFixed(1)}" y="${Y(p.n).toFixed(1)}" width="${Math.max(1, bw * .8).toFixed(1)}" height="${(Y(0) - Y(p.n)).toFixed(1)}" fill="${PINK}"/>`).join('');
  }
  s += `<line id="pkCur" x1="0" x2="0" y1="20" y2="${H - 30}" stroke="var(--mute)" stroke-dasharray="3 3" visibility="hidden"/>`;
  el.innerHTML = s;
  // Hover is mouse only, so the accessible name carries the headline values.
  const peak = P.reduce((a, b) => b.n > a.n ? b : a);
  el.setAttribute('aria-label', `P2PK keys on chain by month, ${fmtM(P[0].m)} to ${fmtM(last.m)}. ${num(tl.keys)} keys at block ${num(tl.height)}. Most new keys in ${fmtM(peak.m)}: ${num(peak.n)}.`);
  el.onmousemove = e => {
    const r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * W;
    const i = Math.max(0, Math.min(P.length - 1, Math.floor((x - L) / bw))), p = P[i];
    const cur = $('pkCur'); cur.setAttribute('x1', X(i)); cur.setAttribute('x2', X(i)); cur.setAttribute('visibility', 'visible');
    const tip = $('pkTip');
    tip.innerHTML = `<b>${fmtM(p.m)}</b> <span class="sm">by block ${num(p.h)}</span><br><span style="color:${PINK}">${num(p.total)} keys</span> <span class="sm">+${num(p.n)} new</span>`;
    tip.style.display = 'block';
    tip.style.left = Math.min(e.clientX - r.left + 20, r.width - 200) + 'px'; tip.style.top = (e.clientY - r.top + 30) + 'px';
  };
  el.onmouseleave = () => { $('pkTip').style.display = 'none'; $('pkCur')?.setAttribute('visibility', 'hidden'); };
}
document.querySelectorAll('#pkSeg button').forEach(b => b.onclick = () => {
  document.querySelectorAll('#pkSeg button').forEach(x => x.setAttribute('aria-pressed', x === b));
  view = b.dataset.v; draw();
});
draw();
addEventListener('resize', () => { const w = $('pkChart').clientWidth; if (Math.abs(w - rw) > 40) { rw = w; draw(); } });
