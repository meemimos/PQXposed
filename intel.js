// PQIntel pages. Cards are rendered at build time; this adds filters and the shared header.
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

// Chain and tag filters, kept in the URL (?chain=BTC&tag=protocol) so views can be shared.
const filters = $('filters');
if (filters) {
  const q = new URLSearchParams(location.search);
  const valid = (k, v) => [...filters.querySelectorAll(`[data-${k}]`)].some(b => b.dataset[k] === v);
  const state = { chain: valid('chain', q.get('chain')) ? q.get('chain') : '', tag: valid('tag', q.get('tag')) ? q.get('tag') : '' };
  const apply = () => {
    for (const k of ['chain', 'tag']) for (const b of filters.querySelectorAll(`[data-${k}]`)) b.setAttribute('aria-pressed', String(b.dataset[k] === state[k]));
    let shown = 0;
    for (const sec of ['essential', 'feed']) {
      let n = 0;
      for (const c of document.querySelectorAll(`#${sec} .icard`)) {
        const ch = c.dataset.chains.split(' '), tg = c.dataset.tags.split(' ');
        const ok = (!state.chain || ch.includes(state.chain) || ch.includes('ALL')) && (!state.tag || tg.includes(state.tag));
        c.hidden = !ok; if (ok) n++;
      }
      $(sec).hidden = !n; shown += n;
    }
    $('none').hidden = shown > 0;
    if (!shown) $('feed').hidden = false;
    const p = new URLSearchParams();
    if (state.chain) p.set('chain', state.chain);
    if (state.tag) p.set('tag', state.tag);
    history.replaceState(null, '', p.size ? `?${p}` : location.pathname);
  };
  filters.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const k = 'chain' in b.dataset ? 'chain' : 'tag';
    state[k] = b.dataset[k]; apply();
  });
  apply();
}
