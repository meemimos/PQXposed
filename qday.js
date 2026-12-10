// Blockchain Xposure: Q-day progress. Qubit estimates to break a 256-bit EC key vs the largest chips built.
// Reads same-origin static JSON only (data/xposure/qday.json, curated by hand with a source per point).
const $ = id => document.getElementById(id);
const C = { est: '#FF2D8A', alt: '#8B7CFF', chip: '#22D3A6' };
const num = v => v.toLocaleString('en');
const short = v => v >= 1e6 ? `${+(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `${+(v / 1e3).toFixed(v >= 1e4 ? 0 : 1)}K` : `${v}`;
const fmtD = d => new Date(d + 'T00:00:00Z').toLocaleDateString('en', { month: 'short', year: 'numeric', timeZone: 'UTC' });
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const q = await fetch('/data/xposure/qday.json').then(r => r.ok ? r.json() : null).catch(() => null);
if (!q?.estimates?.length) { $('qday').hidden = true; throw new Error('no Q-day data'); }

const need = q.estimates.at(-1), chip = q.chips.reduce((a, b) => b.q > a.q ? b : a), key = q.keys.at(-1);
$('qdUpd').textContent = fmtD(q.updated);
$('qdNeed').textContent = `<${short(need.q)}`; $('qdNeedS').textContent = `${need.by}, ${fmtD(need.d)}`;
$('qdChip').textContent = num(chip.q); $('qdChipS').textContent = `${chip.by}, ${fmtD(chip.d)}`;
const gap = need.q / chip.q, mag = 10 ** Math.max(0, Math.floor(Math.log10(gap)) - 1);
$('qdGap').textContent = `~${num(Math.round(gap / mag) * mag)}×`; // two significant figures: the estimate is an upper bound
$('qdBits').textContent = key.bits;
$('qdBar').innerHTML = `<div style="width:${key.bits / q.target * 100}%;background:${C.est}"></div>`;
$('qdBy').innerHTML = `${esc(key.by)}, ${fmtD(key.d)}. <a href="${esc(key.src)}" target="_blank" rel="noopener">Source</a>.`;
const srcs = [...q.estimates, ...q.alt].map(e => `<a href="${esc(e.src)}" target="_blank" rel="noopener">${esc(e.by)}</a>`);
$('qdSrc').innerHTML = `Sources: ${srcs.join(', ')}, <a href="${esc(q.chipsSrc)}" target="_blank" rel="noopener">chip sizes</a>.`;

const pts = [
  ...q.estimates.map(p => ({ ...p, k: 'est' })),
  ...q.alt.map(p => ({ ...p, k: 'alt' })),
  ...q.chips.map(p => ({ ...p, k: 'chip' }))
];
const t = d => Date.parse(d + 'T00:00:00Z');
let rw = 0;
function draw() {
  const el = $('qdChart'), W = Math.round(Math.max(300, Math.min(1180, el.clientWidth || 1180))), H = W < 600 ? 240 : 300, L = 52, R = 20;
  el.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const y0 = 2019, y1 = 2027, t0 = t(`${y0}-01-01`), t1 = t(`${y1}-01-01`), lo = 1, hi = 8; // 10 to 100M qubits
  const X = d => L + (t(d) - t0) / (t1 - t0) * (W - L - R), Y = v => H - 30 - (Math.log10(v) - lo) / (hi - lo) * (H - 50);
  let s = '';
  for (let e = lo; e <= hi; e++) { const y = Y(10 ** e); s += `<line x1="${L}" x2="${W - R}" y1="${y}" y2="${y}" stroke="var(--line)"/><text x="0" y="${y + 4}" fill="var(--mute)" font-size="12">${short(10 ** e)}</text>`; }
  for (let y = y0; y <= y1; y += W < 600 ? 2 : 1) s += `<text x="${X(`${y}-01-01`)}" y="${H - 8}" fill="var(--mute)" font-size="12" text-anchor="middle">${y}</text>`;
  const e = q.estimates;
  s += `<path d="${e.map((p, i) => `${i ? 'L' : 'M'}${X(p.d).toFixed(1)} ${Y(p.q).toFixed(1)}`).join('')}" fill="none" stroke="${C.est}" stroke-width="3" stroke-dasharray="6 5"/>`;
  s += pts.map((p, i) => `<circle data-i="${i}" cx="${X(p.d).toFixed(1)}" cy="${Y(p.q).toFixed(1)}" r="${p.k === 'chip' ? 6 : 8}" fill="${p.k === 'alt' ? 'var(--card)' : C[p.k]}" stroke="${C[p.k]}" stroke-width="3"/>`).join('');
  el.innerHTML = s;
  el.setAttribute('aria-label', `Estimated qubits to break a 256-bit key fell from ${short(e[0].q)} (${e[0].by}, ${fmtD(e[0].d)}) to under ${short(need.q)} (${need.by}, ${fmtD(need.d)}). The largest chip built has ${num(chip.q)} qubits (${chip.by}).`);
  el.onmousemove = ev => {
    const r = el.getBoundingClientRect(), x = (ev.clientX - r.left) / r.width * W, y = (ev.clientY - r.top) / r.height * H;
    let best = null, bd = 40;
    pts.forEach(p => { const d = Math.hypot(X(p.d) - x, Y(p.q) - y); if (d < bd) { bd = d; best = p; } });
    const tip = $('qdTip');
    if (!best) { tip.style.display = 'none'; return; }
    tip.innerHTML = `<b>${esc(best.by)}</b> <span class="sm">${fmtD(best.d)}</span><br><span style="color:${C[best.k]}">${num(best.q)} qubits</span>${best.note ? ` <span class="sm">${esc(best.note)}</span>` : ' <span class="sm">chip built</span>'}`;
    tip.style.display = 'block';
    tip.style.left = Math.min(ev.clientX - r.left + 20, r.width - 260) + 'px'; tip.style.top = (ev.clientY - r.top + 30) + 'px';
  };
  el.onmouseleave = () => { $('qdTip').style.display = 'none'; };
}
draw();
addEventListener('resize', () => { const w = $('qdChart').clientWidth; if (Math.abs(w - rw) > 40) { rw = w; draw(); } });
