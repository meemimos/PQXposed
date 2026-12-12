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

// Monthly P2PK stat on the feed page, from the public counts (no addresses).
if ($('pkStat')) fetch('/data/xposure/p2pk-stats.json').then(r => r.ok ? r.json() : null).then(st => {
  if (!st?.lastMonth) return;
  const n = v => v.toLocaleString('en'), m = new Date(st.lastMonth.m + '-01T00:00:00Z').toLocaleDateString('en', { month: 'short', year: 'numeric', timeZone: 'UTC' });
  $('pkStat').innerHTML = `p2pk<i>//</i><a href="/xposure#p2pk">+${n(st.lastMonth.n)} new exposed keys in ${m}</a><i>//</i>${n(st.keys)} since ${st.firstMonth.slice(0, 4)}`;
  $('pkStat').hidden = false;
}).catch(() => {});

// Chain and tag filters, kept in the URL (?chain=BTC&tag=protocol) so views can be shared.
const filters = $('filters');
if (filters) {
  const q = new URLSearchParams(location.search);
  const valid = (k, v) => [...filters.querySelectorAll(`[data-${k}]`)].some(b => b.dataset[k] === v);
  const state = { chain: valid('chain', q.get('chain')) ? q.get('chain') : '', tag: valid('tag', q.get('tag')) ? q.get('tag') : '' };
  const count = sec => {
    let n = 0;
    for (const c of document.querySelectorAll(`#${sec} .icard`)) {
      const ch = c.dataset.chains.split(' '), tg = c.dataset.tags.split(' ');
      const ok = (!state.chain || ch.includes(state.chain) || ch.includes('ALL')) && (!state.tag || tg.includes(state.tag));
      c.hidden = !ok; if (ok) n++;
    }
    return n;
  };
  const apply = () => {
    for (const k of ['chain', 'tag']) for (const b of filters.querySelectorAll(`[data-${k}]`)) b.setAttribute('aria-pressed', String(b.dataset[k] === state[k]));
    $('none').hidden = count('feed') > 0;
    $('essential').hidden = count('essential') === 0;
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

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const amt = v => v >= 1e6 ? `${(v / 1e6).toFixed(2)}M` : v >= 1e3 ? `${(v / 1e3).toFixed(1)}K` : `${Math.round(v)}`;
const money = v => v >= 1e12 ? `$${(v / 1e12).toFixed(2)}T` : v >= 1e9 ? `$${(v / 1e9).toFixed(1)}B` : v >= 1e6 ? `$${(v / 1e6).toFixed(1)}M` : `$${Math.round(v).toLocaleString('en')}`;

// Item pages: today's Blockchain Xposure figures for this item's chains (same-origin JSON).
if ($('xp')) {
  fetch('/data/xposure/latest.json').then(r => r.ok ? r.json() : null).then(L => {
    for (const el of document.querySelectorAll('#xpGrid .ixp-k')) {
      const c = el.dataset.c, d = L?.[c.toLowerCase()], b = el.querySelector('b'), sm = el.querySelector('small');
      if (d) { b.textContent = `${d.pct}%`; sm.textContent = `${amt(d.exp)} ${c}${L.px?.[c] ? ` · ${money(d.exp * L.px[c])}` : ''}${c === 'BTC' ? ' of supply' : ` of top ${d.n} holders`}`; }
      else if (c === 'SOL') { b.textContent = '~100%'; sm.textContent = 'every wallet address is its public key'; }
      else { b.textContent = '–'; sm.textContent = 'not available'; }
    }
  }).catch(() => {});
}

// Item pages: one-line exposure check, the same lookup as the homepage. The address goes from the
// browser to public explorers (or the stateless relay fallback). Nothing is logged or stored.
if ($('qf')) {
  $('qf').addEventListener('submit', async e => {
    e.preventDefault();
    const a = $('qaddr').value.trim(), out = $('qout');
    if (!a) { $('qaddr').focus(); return; }
    $('qgo').disabled = true; out.innerHTML = '<p class="hint">Reading the chain…</p>';
    try {
      const [{ assess }, { adviceFor }] = await Promise.all([import('./assess.js'), import('./data.js')]);
      const res = await assess(a);
      if (res.err) { out.innerHTML = `<p class="err">${esc(res.err)}</p>`; return; }
      const v = res.exposed === true ? ['Xposed', 'hotc', 'Your public key is on chain. A large enough quantum computer could take these coins.']
        : res.exposed === false ? ['Not Xposed', 'okc', res.r.st === 'safe' || res.contract ? 'There is no private key here to crack.' : 'Your key is still hidden behind a hash. Keep it that way.']
        : ["Couldn't confirm", 'midc', "Couldn't reach the chain right now. Try the full check."];
      const bal = res.bal == null ? '' : `<p>Balance: <b>${esc(res.bal.toLocaleString('en', { maximumFractionDigits: 4 }))} ${esc(res.chain)}</b></p>`;
      out.innerHTML = `<div class="icheck-r"><span class="tag ${v[1]}">${esc(res.chain)} · ${esc(res.r.type)}</span>
        <p class="icheck-v ${v[1]}">${v[0] === 'Xposed' ? '<img class="stamp stamp-m" src="/xposed-stamp.png" alt="Xposed">' : esc(v[0])}</p><p>${esc(v[2])}</p>${res.note ? `<p><b>${esc(res.note)}</b></p>` : ''}${bal}
        <h3>${res.exposed === true ? 'What to do next' : 'Stay safe'}</h3><ol class="steps">${(adv => adv.steps.map((s, i) => `<li>${i < adv.tailored ? `<b>${esc(s)}</b>` : esc(s)}</li>`).join(''))(adviceFor(res))}</ol>
        <p class="hint"><a href="/#check" class="hotc"><b>Full report with Q-day clock and share badge <svg class="ic" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg></b></a> · <a href="/#safe">All playbooks</a></p></div>`;
    } catch (err) { out.innerHTML = `<p class="err">Check failed: ${esc(err.message)}</p>`; }
    finally { $('qgo').disabled = false; }
  });
}
