// PQ readiness scoreboard. Reads same-origin static JSON only (data/readiness/readiness.json).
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

const ORDER = ['live', 'partial', 'building', 'plan', 'none'];
const KIND = { chain: 'chain', custody: 'custody', wallet: 'wallet', infra: 'infra' };
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fmtD = d => new Date(d + 'T00:00:00Z').toLocaleDateString('en', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const link = s => { const ext = /^https:\/\//.test(s.url); return `<a href="${esc(s.url)}"${ext ? ' target="_blank" rel="noopener"' : ''}>${esc(s.t)}</a>`; };

const data = await fetch('/data/readiness/readiness.json').then(r => r.ok ? r.json() : null).catch(() => null);
if (!data?.entries?.length) { $('list').innerHTML = '<p class="sm">Could not load the scoreboard. Try again, or open the <a href="/data/readiness/readiness.json">raw JSON</a>.</p>'; throw new Error('no readiness data'); }
const rows = [...data.entries].sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || a.name.localeCompare(b.name));

$('upd').textContent = fmtD(data.updated);
$('sum').innerHTML = ORDER.map(s => `<span class="rd-${s}"><b>${rows.filter(r => r.status === s).length}</b> ${s}</span>`).join('<i>//</i>');
$('key').innerHTML = ORDER.map(s => `<li><span class="rd-st rd-${s}">[${s}]</span> ${esc(data.statuses[s])}</li>`).join('');

let kind = 'all';
function render(announce) {
  const list = rows.filter(r => kind === 'all' || r.kind === kind);
  $('list').innerHTML = list.map(r => `<article class="rd-row panel" id="${esc(r.id)}">
    <span class="rd-st rd-${r.status}">[${r.status}]</span>
    <div>
      <h3>${esc(r.name)} <span class="rd-kind">// ${KIND[r.kind]}</span></h3>
      <p>${esc(r.what)}</p>
      <p class="rd-gap"><span>gap:</span> ${esc(r.gap)}</p>
      <p class="rd-src">${r.src.map(link).join(' · ')} <span>· checked ${fmtD(r.checked)}</span></p>
    </div>
  </article>`).join('');
  if (announce) $('srStatus').textContent = `${list.length} entries shown`;
}
document.querySelectorAll('#kindSeg button').forEach(b => b.onclick = () => {
  document.querySelectorAll('#kindSeg button').forEach(x => x.setAttribute('aria-pressed', x === b));
  kind = b.dataset.k; render(true);
});
render();
