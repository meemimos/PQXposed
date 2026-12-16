import { classify, parseShareHash, shareHash } from './core.js';
import { verdictCopy, verdictSub, buildSummary } from './verdict.js';
import * as api from './api.js';
import { assess } from './assess.js';
import { satoshiEra } from './p2pk.js';
import { shareLabel, ringFill } from './portfolio.js';
import { SNAPSHOT_PRICES, STATS, WHALES, QDAY_MARKS, PLAYBOOK, adviceFor } from './data.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Advice that fits this address is shown first and in bold, then the chain's general steps.
const adviceStepsHtml = res => { const a = adviceFor(res); return a.steps.map((s, i) => `<li>${i < a.tailored ? `<b>${esc(s)}</b>` : esc(s)}</li>`).join(''); };
const num = (n, d = 0) => n.toLocaleString('en-US', { maximumFractionDigits: d });
const money = n => n >= 1e9 ? `$${num(n / 1e9, 1)}B` : n >= 1e6 ? `$${num(n / 1e6, 1)}M` : `$${num(n, n < 100 ? 2 : 0)}`;
const short = a => a.length > 14 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a;
const days = t => Math.max(0, Math.floor((Date.now() - t) / 864e5));
const sleep = ms => new Promise(r => setTimeout(r, ms));
// Short polite announcement for screen readers (copy confirmations and similar).
const announce = m => { const s = $('srStatus'); s.textContent = ''; setTimeout(() => { s.textContent = m; }, 50); };
const EXPLORER = { SOL: a => `https://solscan.io/account/${a}`, BTC: a => `https://mempool.space/address/${a}`, ETH: a => `https://etherscan.io/address/${a}` };

let price = { ...SNAPSHOT_PRICES };
let whaleRows = [];
let current = null;

// "> p2pk // block 9,512 · Feb 2009 // satoshi-era": when the key first showed up in a P2PK output.
const mon = t => new Date(t).toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
const pkLine = p => `p2pk<i>//</i>block ${num(p.h)} · ${mon(p.t)}${satoshiEra(p.t) ? '<i>//</i><span class="hotc">satoshi-era</span>' : ''}`;
const usdOf = res => (res.bal || 0) * price[res.chain];
function tier(res) {
  if (res.exposed === false) return ['Quantum Ready', 'okc'];
  if (res.exposed == null) return ['Unknown', 'unkc'];
  const u = usdOf(res);
  return u >= 1e7 ? ['Satoshi-tier', 'hotc'] : u >= 1e5 ? ['Sitting Duck', 'hotc'] : ['Xposed', 'hotc'];
}
async function exposedSince(res) {
  if (!res.exposed || !res.live) return null;
  if (res.chain === 'SOL') return api.solFirstSeen(res.a);
  // P2PK hit: the key went public with the earliest output paid to it (from the dataset),
  // unless an address spend reveals it earlier.
  if (res.p2pk && !res.keyIn) {
    let h = null;
    try { h = await api.btcExposedSince(res.a, false, res.txs); } catch {}
    return { t: Math.min(res.p2pk.t, h && h.t ? h.t : Infinity), atLeast: false };
  }
  if (res.chain === 'BTC') return api.btcExposedSince(res.a, res.keyIn, res.txs);
  return api.ethFirstSend(res.a);
}

/* ---------- verdict banner and share block (one-line answer first) ---------- */
const svg = d => `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICON = {
  bad: svg('<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4"/><path d="M12 17h.01"/>'),
  ok: svg('<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="m9 12 2 2 4-4"/>'),
  nokey: svg('<circle cx="7.5" cy="15.5" r="4.5"/><path d="m10.7 12.3 9.3-9.3"/><path d="m16 7 3 3"/><path d="M3 3l18 18"/>'),
  na: svg('<circle cx="12" cy="12" r="10"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>'),
  busy: svg('<path d="M21 12a9 9 0 1 1-6.2-8.6"/>'),
  eye: svg('<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>'),
  copy: svg('<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>'),
  link: svg('<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>'),
  check: svg('<path d="M20 6 9 17l-5-5"/>'),
};
const BAR = { bad: ['', 'bad'], ok: ['vbar--ok', 'ok'], nokey: ['vbar--ok', 'nokey'], na: ['vbar--na', 'na'] };
function vsubHtml(res) {
  const usd = usdOf(res), t = esc(verdictSub(res, { usd, since: res.since, mon, money }));
  const m = esc(money(usd));
  return res.exposed === true && usd > 0 ? t.split(m).join(`<b>${m}</b>`) : t;
}
function verdictBar(res) {
  const v = verdictCopy(res), [mod, icon] = BAR[v.tone];
  return `<div class="${mod ? 'vbar ' + mod : 'vbar'}" role="group" aria-label="Verdict">${ICON[icon]}<p class="vline"><span class="vlead">${esc(v.lead)}</span> ${esc(v.rest)}</p><p class="vsub" id="vsub">${vsubHtml(res)}</p></div>`;
}
let shareMsg = null; // { kind: 'sum' | 'link' | 'fail', text } until it times out
let shareT;
function shareBlock(res) {
  const m = shareMsg, done = k => m && m.kind === k;
  const btn = (id, ic, label, k, cls) => `<button type="button" id="${id}" class="${(cls + (done(k) ? ' done' : '')).trim()}">${done(k) ? ICON.check + 'Copied' : ic + label}</button>`;
  return `<div class="vshare" role="group" aria-labelledby="vsh"><p class="eyebrow" id="vsh">Share this result</p>
  <p class="vwarn">${ICON.eye}<span>Anyone with this link can see this address.</span></p>
  <div class="share-actions">${btn('copySum', ICON.copy, 'Copy summary', 'sum', '')}${btn('copyLink', ICON.link, 'Copy link', 'link', 'ghost')}</div>
  ${m && m.kind !== 'fail' ? `<p class="vstatus">${ICON.check}<span>${esc(m.text)}</span></p>` : ''}
  ${m && m.kind === 'fail' ? `<p class="vstatus vstatus--warn">${ICON.bad}<span>${esc(m.text)}</span></p><label class="sr" for="vfall">Summary to copy</label><textarea id="vfall" class="vfall" readonly rows="6">${esc(m.copy)}</textarea>` : ''}</div>`;
}
const shareLink = res => location.origin + location.pathname + shareHash(res.chain, res.a);
const summaryOfCurrent = () => buildSummary(current, shareLink(current), { usd: usdOf(current), since: current.since, mon, money });
// Clipboard API first (needs a secure context), then the old execCommand route, then a visible text box.
async function copyText(text) {
  if (navigator.clipboard?.writeText && isSecureContext) { try { await navigator.clipboard.writeText(text); return true; } catch {} }
  const prev = document.activeElement, t = document.createElement('textarea');
  t.value = text; t.readOnly = true; t.className = 'sr'; document.body.append(t); t.select();
  let ok = false; try { ok = document.execCommand('copy'); } catch {}
  t.remove(); prev?.focus?.();
  return ok;
}
function setShareMsg(msg) {
  shareMsg = msg; clearTimeout(shareT);
  renderResult();
  if (msg.kind === 'fail') { $('vfall')?.select(); return; }
  announce(msg.text);
  shareT = setTimeout(() => { shareMsg = null; if (current) renderResult(); }, 3000);
}
$('out').addEventListener('click', async e => {
  const b = e.target.closest('#copySum, #copyLink'); if (!b || !current) return;
  const sum = b.id === 'copySum', text = sum ? summaryOfCurrent() : shareLink(current);
  if (await copyText(text)) setShareMsg({ kind: sum ? 'sum' : 'link', text: sum ? 'Summary copied. Paste it anywhere.' : 'Link copied. Paste it anywhere.' });
  else setShareMsg({ kind: 'fail', text: "Couldn't copy automatically. The text is selected below: press Ctrl+C (Cmd+C on Mac).", copy: text });
});

/* ---------- main result ---------- */
async function check(a, fromLink = false) {
  a = a.trim();
  if (!a) return;
  $('go').disabled = true;
  shareMsg = null;
  $('out').setAttribute('aria-busy', 'true');
  $('out').innerHTML = `<div class="vbar vbar--na vbar--busy" role="status">${ICON.busy}<p class="vline"><span class="vlead">Checking:</span> reading the chain…</p><p class="vsub">${fromLink ? 'Opened from a shared link. ' : ''}Looking up ${esc(short(a))}.</p></div>`;
  let res = await assess(a);
  if (res.exposed == null && res.fail) { await sleep(1500); res = await assess(a); } // one automatic retry
  $('go').disabled = false;
  $('out').removeAttribute('aria-busy');
  if (res.err) { $('out').innerHTML = `<div class="verdict midc" style="font-size:30px">${res.testnet ? 'Testnet address' : "Can't read that"}</div><p>${esc(res.err)}</p>`; $('tools').hidden = true; return; }
  // An unknown result is never stored, so the price and leaderboard refreshes can't redraw it as a normal (safe-looking) result.
  if (res.exposed == null) { current = null; renderUnknown(res); $('retry').onclick = () => check(a); $('tools').hidden = true; return; }
  current = res;
  renderResult();
  if ($('retry')) $('retry').onclick = () => check(a);
  $('tools').hidden = false;
  // On a narrow screen the form sits above the result, so bring the verdict into view.
  if (matchMedia('(max-width:900px)').matches) $('out').scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  renderClock(); renderBip(); renderBadge();
  res.since = 'loading'; renderTimer();
  try { res.since = await exposedSince(res); } catch { res.since = 'fail'; }
  if (current === res) { renderTimer(); renderBadge(); }
}
const STAMP = new Image(); STAMP.src = 'xposed-stamp.png';
const LOGO = new Image(); LOGO.src = 'logo.png';
// "Xposed" is always shown as the stamp, built from the official logo.
const lbl = (v, size = 'm') => v === 'Xposed' ? `<img class="stamp stamp-${size}" src="xposed-stamp.png" alt="Xposed">` : esc(v);
function verdictOf(res) {
  if (res.exposed === true) return ['Xposed', 'hotc', 'Your public key is on chain.'];
  if (res.exposed === false) return res.r.st === 'safe' || res.contract ? ['No private key', 'okc', 'Nothing here for a quantum computer to crack.'] : ['Hidden for now', 'okc', 'Your key is still behind a hash.'];
  return ['Couldn\'t verify', 'unkc', 'We couldn\'t check this address right now.'];
}
// Third state: a check failed, so we can't say either way. Never shown as Hidden.
function renderUnknown(res) {
  $('out').innerHTML = `<span class="tag unkc">${esc(res.r.chain)} · ${esc(res.r.type)}</span>
  <div class="vbar vbar--na" role="status">${ICON.na}<p class="vline"><span class="vlead">Can't tell yet:</span> block explorers are busy right now.</p><p class="vsub">This isn't a sign anything is wrong. We couldn't reach the data we need, so we can't say either way.</p></div>
  <p><button type="button" class="ghost" id="retry">Try again</button></p>
  <details class="more"><summary>What failed</summary><p>${esc(res.what || res.fail)}</p></details>`;
}
function renderResult() {
  // A lookup is running and #out shows the loading banner: a price refresh must not paint the previous result over it.
  if ($('out').hasAttribute('aria-busy')) return;
  // The page redraws this panel on every price refresh (every 60 s), so keep keyboard focus and open <details> across redraws.
  // Focus is remembered by id, or by position for the id-less "Why" and "How to get safe" summaries.
  const out = $('out'), at = document.activeElement, inOut = out.contains(at);
  const keepId = inOut ? at.id : '', keepSummary = inOut && at.matches('details > summary') ? [...out.querySelectorAll('details > summary')].indexOf(at) : -1;
  const open = [...out.querySelectorAll('details')].map(d => d.open);
  drawResult(); renderTimer();
  out.querySelectorAll('details').forEach((d, i) => { d.open = !!open[i]; });
  if (keepId) $(keepId)?.focus();
  else if (keepSummary >= 0) out.querySelectorAll('details > summary')[keepSummary]?.focus();
}
function drawResult() {
  const res = current, { r } = res, [v, cls, line] = verdictOf(res), u = usdOf(res);
  const hot = res.exposed === true;
  const sat = STATS.satoshi * price.BTC;
  const rank = u > 0 ? whaleRows.filter(w => w.exposed && usdOf(w) > u).length + 2 : null; // +1 for Satoshi row
  const vs = hot && u > 0 ? `Satoshi has ${num(sat / u)}× more at risk.${whaleRows.length ? ` You'd rank #${rank} on our leaderboard.` : ''}`
    : hot && res.bal == null ? `Balance unknown until the explorers answer.` : hot ? `Same risk as Satoshi, just an empty wallet.` : `Unlike Satoshi's coins, your key isn't showing.`;
  $('out').innerHTML = `${verdictBar(res)}${shareBlock(res)}<span class="tag ${cls}">${esc(r.chain)} · ${esc(r.type)}${res.p2pk ? ' · P2PK output' : ''}</span>
  <div class="verdict ${cls}">${lbl(v, 'l')}</div><p>${line}</p>
  ${res.p2pk ? `<p class="prompt still" aria-label="Key first public in a P2PK output at block ${num(res.p2pk.h)}, ${mon(res.p2pk.t)}${satoshiEra(res.p2pk.t) ? ', Satoshi era' : ''}">${pkLine(res.p2pk)}</p>` : ''}
  ${res.note ? `<p><b>${esc(res.note)}</b></p>` : ''}
  ${res.fail ? (res.busy
    ? `<div class="busy"><b>Block explorers are busy right now.</b> We're showing what the address format tells us. <button type="button" class="ghost" id="retry">Retry</button></div>`
    : `<p class="err">Live lookup failed (${esc(res.fail)}). Showing what the address format alone tells us.</p>`) : ''}
  <div class="chain"><div><b>Private key</b>secret</div><div class="${hot ? 'brk' : 'safe'}"><b>${hot ? 'Breakable' : 'Out of reach'}</b>${hot ? "Shor's algorithm" : 'nothing to attack'}</div><div class="${hot ? 'brk' : ''}"><b>Public key</b>${hot ? 'visible on chain' : 'not visible'}</div></div>
  ${res.p2pk ? `<p class="split">P2PK outputs <b>${res.p2pk.bal == null ? 'unknown' : num(res.p2pk.bal, 8) + ' BTC'}</b> · Address (P2PKH) <b>${num(res.p2pk.addrBal, 8)} BTC</b> · Total <b>${num(res.bal, 8)} BTC</b></p>` : ''}
  <div class="figs"><div><b>${res.bal == null ? '–' : num(res.bal, 4) + ' ' + r.chain}</b>balance now</div><div class="${hot ? 'hot' : ''}"><b>${hot ? money(u) : '$0'}</b>at risk on Q-day</div><div class="${hot ? 'hot' : ''}" id="timer"><b>–</b>key exposed for</div></div>
  <p>${esc(vs)}</p>
  <details class="more"><summary>Why</summary><p>${esc(r.why)}</p></details>
  <details class="more"><summary>How to get safe</summary><ol class="steps">${adviceStepsHtml(res)}</ol></details>
  <p class="src">${res.live ? `Live from ${esc(api.SOURCES[r.chain])}` : 'Offline check'} · <a href="${esc(EXPLORER[r.chain](res.a))}" target="_blank" rel="noopener">View in explorer</a></p>`;
}
function renderTimer() {
  const el = $('timer'); if (!el) return;
  const s = current.since, hot = current.exposed === true;
  let big = '–', sub = 'key exposed for';
  if (!hot) { big = 'Never'; sub = 'key not yet exposed'; }
  else if (s === 'loading') big = '…';
  else if (s && s.t) { big = `${s.atLeast ? '' : ''}${num(days(s.t))} days`; sub = `${s.atLeast ? 'at least, ' : ''}since ${new Date(s.t).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })}${current.chain === 'SOL' ? ' (birth)' : ''}`; }
  else if (s && s.atLeast) { big = 'Years'; sub = 'too much history to date it'; }
  else if (current.r.type.startsWith('Raw')) { big = 'Since mined'; sub = 'P2PK puts the key in the output'; }
  el.innerHTML = `<b>${esc(big)}</b>${esc(sub)}`;
  if ($('vsub')) $('vsub').innerHTML = vsubHtml(current);
}

/* ---------- Q-day clock ---------- */
let qYear = 2033;
function renderClock() {
  const res = current, u = res && res.exposed ? usdOf(res) : 0;
  const d = Math.ceil((new Date(qYear, 0, 1) - Date.now()) / 864e5);
  $('clock').innerHTML = `<h3>Q-day clock</h3><label for="qy">If Q-day lands on Jan 1, <span id="qyv">${qYear}</span></label>
  <input type="range" id="qy" min="2028" max="2040" value="${qYear}">
  <div class="big ${u ? 'hotc' : ''}">${num(d)} days</div><p>to move ${u ? `<b>${money(u)}</b>` : 'your funds'} to safety.</p>
  <ul class="marks">${QDAY_MARKS.map(m => `<li${m.y <= qYear ? ' style="color:var(--ink)"' : ''}>${esc(m.t)}</li>`).join('')}</ul>`;
  $('qy').oninput = e => { qYear = +e.target.value; renderClock(); $('qy').focus(); };
}

/* ---------- BIP-361 freeze simulator ---------- */
let bipYear = 2027;
function renderBip() {
  const res = current;
  if (res.chain !== 'BTC') {
    $('bip').innerHTML = `<h3>Freeze deadline</h3><p>${res.chain === 'SOL' ? 'Solana' : 'Ethereum'} has no freeze plan. Exposed funds stay exposed until you move them.</p>`;
    return;
  }
  const a = bipYear + 3, b = bipYear + 5, u = usdOf(res);
  $('bip').innerHTML = `<h3>BIP-361 freeze simulator</h3><label for="by">If BIP-361 activates in</label>
  <select id="by">${[2027, 2028, 2029, 2030, 2031].map(y => `<option${y === bipYear ? ' selected' : ''}>${y}</option>`).join('')}</select>
  <p style="margin-top:12px"><b>${a}:</b> no more sends to vulnerable addresses.</p>
  <p><b class="hotc">${b}:</b> ${u ? `your <b>${money(u)}</b>` : 'coins here'} freeze unless moved to BIP-360.</p>
  <p class="src">BIP-361 is a draft, not adopted.</p>`;
  $('by').onchange = e => { bipYear = +e.target.value; renderBip(); $('by').focus(); };
}

/* ---------- share badge ---------- */
let showAddr = false;
// Public P2PK counts (no addresses), fetched once, only when a badge is drawn.
let pkStats = null;
const loadPkStats = () => pkStats ??= fetch('/data/xposure/p2pk-stats.json').then(r => r.ok ? r.json() : null).catch(() => null);
function drawBadge(cv) {
  const res = current, [t] = tier(res), x = cv.getContext('2d'), W = 1200, H = 630;
  const hot = res.exposed === true, pink = '#FF2D8A', ink = '#0A0B10';
  x.fillStyle = ink; x.fillRect(0, 0, W, H);
  x.strokeStyle = 'rgba(255,45,138,.22)'; x.lineWidth = 2;
  for (let i = 1; i < 16; i++) { x.beginPath(); x.arc(1080, 120, i * 46, 0, Math.PI * 2); x.stroke(); }
  // official logo, as-is, on a white chip
  const lh = 64, lw = lh * LOGO.naturalWidth / (LOGO.naturalHeight || 1);
  x.fillStyle = '#fff'; x.beginPath(); x.roundRect(56, 44, lw + 28, lh + 20, 14); x.fill();
  if (LOGO.complete && LOGO.naturalWidth) x.drawImage(LOGO, 70, 54, lw, lh);
  x.font = '600 30px Overpass, sans-serif'; x.fillStyle = '#8A8FA8';
  x.fillText(`My ${res.chain} wallet${showAddr ? ' ' + short(res.a) : ''} is`, 70, 230);
  if (t === 'Xposed' && STAMP.complete && STAMP.naturalWidth) x.drawImage(STAMP, 58, 248, 150 * STAMP.naturalWidth / STAMP.naturalHeight, 150);
  else { x.fillStyle = hot ? '#FF2D8A' : '#22D3A6'; x.font = '800 120px Overpass, sans-serif'; x.fillText(t, 66, 360); }
  x.fillStyle = '#F5F6FA'; x.font = '600 38px Overpass, sans-serif';
  const s = current.since, d = s && s.t ? `${s.atLeast ? '' : ''}key public for ${num(days(s.t))} days` : hot ? 'public key on chain' : 'public key still hidden';
  x.fillText(hot ? `${money(usdOf(res))} at risk on Q-day · ${d}` : d, 70, 450);
  const st = cv.pkStats;
  if (st?.keys) { x.fillStyle = pink; x.font = '500 26px "Overpass Mono", monospace'; x.fillText(`> ${num(st.keys)} BTC keys exposed via P2PK since ${st.firstMonth.slice(0, 4)}`, 70, 510); }
  x.fillStyle = '#8A8FA8'; x.font = '500 28px Overpass, sans-serif'; x.fillText('Check yours: is your crypto exposed to quantum computers?', 70, 560);
}
function renderBadge() {
  const res = current, [t, cls] = tier(res);
  const text = res.exposed ? `My ${res.chain} wallet is "${t}" on PQXposed: ${money(usdOf(res))} with its public key already on chain, waiting for Q-day. Check yours:` : `My ${res.chain} wallet is "${t}" on PQXposed. Is yours exposed to quantum computers?`;
  $('badge').innerHTML = `<div class="share-head"><h3>Share your tier</h3><span class="share-tier ${cls}">${lbl(t)}</span></div>
  <canvas id="cv" width="1200" height="630" role="img" aria-label="Share badge: my ${esc(res.chain)} wallet is ${esc(t)}"></canvas>
  <label class="switch"><input type="checkbox" role="switch" id="sa" ${showAddr ? 'checked' : ''}><span class="sw" aria-hidden="true"></span>Show short address</label>
  <div class="share-actions"><button type="button" id="dl" class="cta">Download PNG</button><a class="btn share-x" target="_blank" rel="noopener" href="https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(location.origin + location.pathname)}">Post on 𝕏</a></div>
  <p class="share-note">Your address stays hidden unless you switch it on.</p>`;
  const cv = $('cv');
  Promise.all([document.fonts.ready, LOGO.decode().catch(() => {}), STAMP.decode().catch(() => {}), loadPkStats()]).then(([, , , st]) => { cv.pkStats = st; drawBadge(cv); });
  $('sa').onchange = e => { showAddr = e.target.checked; drawBadge(cv); };
  $('dl').onclick = () => { const l = document.createElement('a'); l.download = `pqxposed-${t.toLowerCase().replace(/\W+/g, '-')}.png`; l.href = cv.toDataURL('image/png'); l.click(); };
}

/* ---------- shared bits ---------- */
const GLYPH = { BTC: '₿', ETH: 'Ξ', SOL: '◎' };
const cg = c => GLYPH[c] ? `<img class="cg" src="chains/${c.toLowerCase()}.svg" alt="${c}" title="${c}" width="26" height="26">` : '';
function pill(res) {
  if (res.err) return '<span class="status u">Lookup failed</span>';
  const [v, cls] = verdictOf(res);
  const k = cls === 'hotc' ? 'x' : cls === 'okc' ? 's' : 'u';
  return `<span class="status ${k}">${v === 'Xposed' ? '<img src="xposed-stamp.png" alt="Xposed">' : esc(v)}</span>`;
}

/* ---------- live format detection while typing ---------- */
const KP = { hot: ['visible on chain', 'in the address'], cond: ['hidden until first spend', 'hash'], safe: ['none exists', 'no key'] };
let detT;
async function detect(v) {
  const kp = $('keypath'), d = $('detect');
  kp.className = 'keypath';
  if (!v.trim()) { d.innerHTML = '<span class="det-chip idle">Waiting for an address</span>'; $('kpPub').textContent = '?'; $('kpHash').textContent = 'hash'; return; }
  const r = await classify(v);
  if (!r || r.err) { d.innerHTML = `<span class="det-chip bad">${esc(r ? r.err : '')}</span>`; return; }
  kp.classList.add(r.st);
  $('kpPub').textContent = KP[r.st][0]; $('kpHash').textContent = KP[r.st][1];
  const msg = r.kind === 'taproot' ? 'Taproot: key is in the address' : r.st === 'hot' ? 'key exposed by format alone' : r.st === 'safe' ? 'no private key' : 'needs a live check';
  d.innerHTML = `<span class="det-chip">${cg(r.chain)} ${esc(r.type)} · <span class="${r.st === 'hot' ? 'hotc' : r.st === 'safe' ? 'okc' : 'midc'}">${msg}</span></span>`;
}
$('addr').addEventListener('input', e => { clearTimeout(detT); detT = setTimeout(() => detect(e.target.value), 120); });

/* ---------- portfolio scan ---------- */
let pfRows = [], pfTab = 'all';
let pfAddrs = [];
const split = v => v.split(/[\s,]+/).map(x => x.trim()).filter(Boolean);
const pfList = () => [...new Set([...pfAddrs, ...split($('multi').value)])];
async function drawChips() {
  const list = pfAddrs;
  $('pfCount').textContent = `${Math.min(list.length, 20)} / 20${list.length > 20 ? ' (extra ignored)' : ''}`;
  const cls = await Promise.all(list.slice(0, 20).map(classify));
  $('chips').innerHTML = list.slice(0, 20).map((a, i) => { const r = cls[i];
    return r && !r.err ? `<span class="chip">${cg(r.chain)}${esc(short(a))}<button type="button" data-a="${esc(a)}" aria-label="Remove ${esc(a)}">×</button></span>`
      : `<span class="chip bad" title="${esc(r ? r.err : '')}"><span aria-hidden="true">⚠</span> <span class="sr">Not a valid address:</span> ${esc(short(a))}<button type="button" data-a="${esc(a)}" aria-label="Remove ${esc(a)}">×</button></span>`; }).join('');
  $('multi').placeholder = list.length ? 'Add another address' : 'Paste addresses separated by new lines, spaces or commas';
}
// Turn finished tokens into chips as you type or paste; keep the last unfinished one in the box.
function takeTokens(all) {
  const v = $('multi').value, parts = split(v);
  const done = all || /[\s,]$/.test(v) ? parts : parts.slice(0, -1);
  if (!done.length) return;
  pfAddrs = [...new Set([...pfAddrs, ...done])];
  $('multi').value = all || /[\s,]$/.test(v) ? '' : parts[parts.length - 1];
  drawChips();
}
$('multi').addEventListener('input', () => takeTokens(false));
$('multi').addEventListener('blur', () => takeTokens(true));
$('multi').addEventListener('keydown', e => { if (e.key === 'Backspace' && !$('multi').value && pfAddrs.length) { pfAddrs.pop(); drawChips(); } });
$('chipbox').onclick = e => { if (e.target === $('chipbox') || e.target === $('chips')) $('multi').focus(); };
$('chips').onclick = e => { const b = e.target.closest('button'); if (!b) return; pfAddrs = pfAddrs.filter(a => a !== b.dataset.a); drawChips(); };
$('pfSample').onclick = () => { pfAddrs = ['bc1p5cyxnuxmeuwuvkwfem96lqzszd02n6xdcjrs20cac6yqjjwudpxqkedrcr', '34xp4vRoCGJym3xR7yCVPFHoCNxv4Twseo', '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045', '0x00000000219ab540356cBB839Cbe05303d7705Fa', 'GvGJW9XEV9eAtQEXNdxYsRhudXptNpScjU2QuFdZE4r5']; $('multi').value = ''; drawChips(); };
$('pfClear').onclick = () => { $('multi').value = ''; pfAddrs = []; pfRows = []; drawChips(); $('scanOut').innerHTML = '<div class="pf-empty"><div class="score-ring" style="--p:0"><span>–</span></div><p><b>Your exposure score appears here.</b></p></div>'; };
async function scan() {
  takeTokens(true);
  const list = pfList().slice(0, 20);
  if (!list.length) { $('multi').focus(); return; }
  $('scan').disabled = true; $('prog').hidden = false; pfRows = []; pfTab = 'all';
  for (let i = 0; i < list.length; i++) {
    $('scanMsg').textContent = `Checking ${i + 1} of ${list.length}…`;
    $('progBar').style.width = `${(i / list.length) * 100}%`;
    pfRows.push(await assess(list[i]));
    drawScan();
    await sleep(250);
  }
  $('progBar').style.width = '100%';
  $('scanMsg').textContent = `Done. ${list.length} address${list.length > 1 ? 'es' : ''} checked in your browser.`;
  $('scan').disabled = false;
}
function drawScan() {
  const ok = pfRows.filter(r => !r.err);
  const exp = ok.filter(r => r.exposed).reduce((s, r) => s + usdOf(r), 0);
  const safe = ok.filter(r => r.exposed === false).reduce((s, r) => s + usdOf(r), 0);
  const total = exp + safe, anyX = ok.some(r => r.exposed);
  const pct = total ? shareLabel(exp, total) : anyX ? '100%' : '0%', fill = total ? ringFill(exp, safe) : anyX ? 100 : 0;
  const by = ['BTC', 'ETH', 'SOL'].map(c => { const rs = ok.filter(r => r.chain === c); return { c, x: rs.filter(r => r.exposed).reduce((s, r) => s + usdOf(r), 0), s: rs.filter(r => r.exposed === false).reduce((s, r) => s + usdOf(r), 0), n: rs.length, known: rs.some(r => r.bal != null) }; }).filter(b => b.n);
  const max = Math.max(1, ...by.map(b => b.x + b.s));
  const n = { all: pfRows.length, x: ok.filter(r => r.exposed).length, s: ok.filter(r => r.exposed === false).length, e: pfRows.filter(r => r.err || r.exposed == null).length };
  const shown = pfRows.filter(r => pfTab === 'all' || (pfTab === 'x' ? !r.err && r.exposed : pfTab === 's' ? !r.err && r.exposed === false : r.err || r.exposed == null));
  $('scanOut').innerHTML = `<div class="pf-top"><div class="score-ring${pct.length > 4 ? ' long' : ''}" style="--p:${fill}" role="img" aria-label="${pct} of value exposed"><span>${pct}</span></div>
    <div class="kpis"><div class="hot"><b>${money(exp)}</b>Xposed${total ? ` (${shareLabel(exp, total)})` : ''}</div><div><b>${money(safe)}</b>hidden or keyless${total ? ` (${shareLabel(safe, total)})` : ''}</div><div><b>${money(total)}</b>total scanned</div></div></div>
  ${by.length ? `<div class="bychain">${by.map(b => `<div class="bc-row"><span>${cg(b.c)} ${b.n} addr</span>${b.x + b.s ? `<div class="bc-track" style="width:${Math.max(4, (b.x + b.s) / max * 100)}%"><div class="bc-x" style="flex:${b.x}${b.x ? ';min-width:4px' : ''}"></div><div class="bc-s" style="flex:${b.s}"></div></div>` : `<small class="bc-none">${b.known ? 'no balance' : 'balance unknown'}</small>`}<span class="r"><b class="${b.x ? 'hotc' : ''}">${money(b.x)}</b>${b.s ? `<small>of ${money(b.x + b.s)}</small>` : ''}</span></div>`).join('')}
    <div class="legend-dots"><span><i style="background:var(--hot)"></i>Xposed value</span><span><i style="background:var(--ok)"></i>Hidden or keyless</span></div></div>` : ''}
  <div class="tabs"><div class="seg" id="pfTabs" role="group" aria-label="Filter results">${[['all', 'All'], ['x', 'Xposed'], ['s', 'Safe'], ['e', 'Unknown']].map(([k, t]) => `<button type="button" data-v="${k}" class="${pfTab === k ? 'on' : ''}" aria-pressed="${pfTab === k}">${t} ${n[k]}</button>`).join('')}</div>
    <button type="button" class="ghost" id="pfCsv">Export CSV</button>${pfRows.some(r => r.busy || (!r.err && r.exposed == null)) ? '<button type="button" class="ghost" id="pfRetry">Retry failed lookups</button>' : ''}</div>
  <div class="res-list">${shown.map(r => r.err
    ? `<div class="res"><span aria-hidden="true">⚠</span><div><span class="mono">${esc(short(r.a))}</span><small class="err">${esc(r.err)}</small></div></div>`
    : `<div class="res">${cg(r.chain)}<div><a class="mono" href="${esc(EXPLORER[r.chain](r.a))}" target="_blank" rel="noopener">${esc(short(r.a))}</a><small>${esc(r.r.type)}</small></div>${pill(r)}<div class="amt ${r.exposed ? 'hotc' : ''}">${r.exposed ? (r.bal == null ? '–' : money(usdOf(r))) : '$0'}<small>${r.bal == null ? '–' : num(r.bal, 4) + ' ' + r.chain}</small></div></div>`).join('')}</div>`;
  if ($('pfRetry')) $('pfRetry').onclick = async () => {
    $('pfRetry').disabled = true;
    for (let i = 0; i < pfRows.length; i++) if (pfRows[i].busy || (!pfRows[i].err && pfRows[i].exposed == null)) { pfRows[i] = await assess(pfRows[i].a); await sleep(400); }
    drawScan();
  };
  $('pfTabs').onclick = e => { const b = e.target.closest('button'); if (b) { pfTab = b.dataset.v; drawScan(); $('pfTabs').querySelector('.on')?.focus(); } };
  $('pfCsv').onclick = () => {
    const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csv = [['address', 'chain', 'type', 'status', 'balance', 'usd_at_risk'], ...pfRows.map(r => r.err ? [r.a, '', '', r.err, '', ''] : [r.a, r.chain, r.r.type, verdictOf(r)[0], r.bal ?? '', r.exposed ? usdOf(r).toFixed(2) : 0])].map(l => l.map(q).join(',')).join('\n');
    const l = document.createElement('a'); l.download = 'pqxposed-portfolio.csv'; l.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); l.click(); URL.revokeObjectURL(l.href);
  };
}

/* ---------- live whale leaderboard ---------- */
const lb = { q: '', chain: 'ALL', status: 'ALL', sort: 'risk', dir: -1 };
let lbAt = null;
const SAT = { name: 'Satoshi (est., early P2PK)', chain: 'BTC', bal: STATS.satoshi, exposed: true, static: true, r: { st: 'hot', type: 'P2PK' } };
function drawWhales() {
  const all = [SAT, ...whaleRows];
  const xs = all.filter(w => !w.err && w.exposed);
  const xUsd = xs.reduce((s, w) => s + usdOf(w), 0), top = Math.max(1, ...xs.map(usdOf));
  $('lbSum').innerHTML = `<div class="hot"><b>${money(xUsd)}</b>Xposed on this board</div><div><b>${xs.length} / ${all.length}</b>wallets Xposed</div><div><b>${all.filter(w => !w.err && w.exposed === false).length}</b>still hidden or keyless</div><div><b>${whaleRows.length < WHALES.length ? 'Loading…' : lbAt ? lbAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '–'}</b>last updated <button type="button" class="lb-refresh" id="lbRefresh" ${whaleRows.length < WHALES.length ? 'disabled' : ''}>↻ Refresh</button></div>`;
  $('lbRefresh').onclick = loadWhales;
  const key = { risk: w => w.exposed && !w.err ? usdOf(w) : -1, bal: w => usdOf(w), name: w => w.name.toLowerCase() }[lb.sort];
  const q = lb.q.toLowerCase();
  const rows = all.slice().sort((p, o) => (key(p) > key(o) ? 1 : key(p) < key(o) ? -1 : 0) * lb.dir)
    .filter(w => (lb.chain === 'ALL' || w.chain === lb.chain) && (lb.status === 'ALL' || (lb.status === 'X' ? w.exposed && !w.err : w.exposed === false)) && (!q || w.name.toLowerCase().includes(q) || (w.a || '').toLowerCase().includes(q)));
  $('wb').innerHTML = rows.map((w, i) => `<tr><td><span class="rank ${lb.sort === 'risk' && lb.dir < 0 && lb.chain === 'ALL' && lb.status !== 'S' && !q ? 'r' + (i + 1) : ''}">${i + 1}</span></td>
    <td><div class="who">${cg(w.chain)}<div><b>${esc(w.name)}</b>${w.a ? `<a class="mono" href="${esc(EXPLORER[w.chain](w.a))}" target="_blank" rel="noopener">${esc(short(w.a))}</a><button class="copy-a" data-a="${esc(w.a)}" aria-label="Copy address of ${esc(w.name)}">copy</button>` : '<span class="src">~22,000 outputs</span>'}${w.pk ? `<span class="prompt still lb-pk">${pkLine(w.pk)}</span>` : ''}</div></div></td>
    <td>${esc(w.chain)}</td><td>${pill(w)}</td><td class="r">${w.bal == null ? '–' : num(w.bal, 0) + ' ' + w.chain}</td>
    <td class="r ${w.exposed && !w.err ? 'hotc' : ''}"><b>${w.exposed && !w.err ? money(usdOf(w)) : '$0'}</b>${w.exposed && !w.err ? `<div class="share"><i style="width:${Math.max(2, usdOf(w) / top * 100)}%"></i></div>` : ''}</td></tr>`).join('')
    + (!rows.length ? '<tr><td colspan="6" class="src">No wallets match these filters.</td></tr>' : '')
    + (whaleRows.length < WHALES.length ? `<tr><td colspan="6" class="src">Loading ${WHALES.length - whaleRows.length} more from the chain…</td></tr>` : '');
}
$('lbQ').oninput = e => { lb.q = e.target.value; drawWhales(); };
for (const [id, k] of [['lbChain', 'chain'], ['lbStatus', 'status']]) $(id).onclick = e => { const b = e.target.closest('button'); if (!b) return; lb[k] = b.dataset.v; $(id).querySelectorAll('button').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); }); drawWhales(); };
document.querySelectorAll('.sort').forEach(b => b.onclick = () => {
  lb.dir = lb.sort === b.dataset.s ? -lb.dir : (b.dataset.s === 'name' ? 1 : -1); lb.sort = b.dataset.s;
  document.querySelectorAll('.sort').forEach(x => {
    const on = x === b, label = x.textContent.replace(/ [↑↓]$/, '');
    x.classList.toggle('on', on);
    x.innerHTML = esc(label) + (on ? ` <span aria-hidden="true">${lb.dir < 0 ? '↓' : '↑'}</span>` : '');
    x.closest('th').setAttribute('aria-sort', on ? (lb.dir < 0 ? 'descending' : 'ascending') : 'none');
  });
  drawWhales();
});
$('wb').onclick = e => { const b = e.target.closest('.copy-a'); if (!b) return; navigator.clipboard?.writeText(b.dataset.a).then(() => { b.textContent = 'copied'; announce('Address copied'); setTimeout(() => b.textContent = 'copy', 1200); }); };
async function loadWhales() {
  whaleRows = []; lbAt = null;
  drawWhales();
  let src = 'live';
  try {
    const r = await fetch('/api/leaderboard');
    if (!r.ok) throw new Error(r.status);
    const j = await r.json();
    whaleRows = j.rows; lbAt = new Date(j.updated); src = 'cache';
  } catch {
    for (let i = 0; i < WHALES.length; i += 3) {
      const got = await Promise.all(WHALES.slice(i, i + 3).map(async w => {
        const r = await assess(w.addr, { knownKeys: false }); // no dataset fetch at page load
        return { ...r, name: w.name, a: w.addr, err: r.err || (r.live ? null : r.fail) };
      }));
      whaleRows.push(...got); drawWhales();
    }
    lbAt = new Date();
  }
  $('lbSrc').firstChild.textContent = `Balances read from ${[...new Set(WHALES.map(w => api.SOURCES[w.chain]))].join(', ')}${src === 'cache' ? ', refreshed at most every 15 minutes for everyone' : ' by your browser'}. Updated ${lbAt.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}. Labels from public explorer tags. Satoshi's row is an estimate. Missing a wallet? `;
  drawWhales();
  if (current) renderResult(), renderTimer();
}

/* ---------- per-chain playbooks ---------- */
const CHAINS = [
  { k: 'BTC', cls: 'btc', n: 'Bitcoin', model: 'Hidden until you spend. Taproot shows it always.', urg: 2, ex: '34xp4vRoCGJym3xR7yCVPFHoCNxv4Twseo' },
  { k: 'ETH', cls: 'eth', n: 'Ethereum', model: 'Hidden until your first send.', urg: 2, ex: '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045' },
  { k: 'SOL', cls: 'sol', n: 'Solana', model: 'Address = public key. Exposed from day one.', urg: 3, ex: 'GvGJW9XEV9eAtQEXNdxYsRhudXptNpScjU2QuFdZE4r5' },
];
$('playbook').innerHTML = CHAINS.map(c => `<article class="sc ${c.cls}"><div class="sc-head"><div class="sc-glyph"><img src="chains/${c.cls}.svg" alt="" width="40" height="40"></div><h3>${c.n}</h3><p>${esc(c.model)}</p>
  <div class="urg">Urgency ${[1, 2, 3].map(i => `<i class="${i <= c.urg ? 'on' : ''}"></i>`).join('')} ${['', 'low', 'medium', 'high'][c.urg]}</div></div>
  <div class="sc-body"><div class="sc-prog" data-c="${c.k}" aria-live="polite">0 of ${PLAYBOOK[c.k].length} done</div>
  <ul class="todo">${PLAYBOOK[c.k].map(s => `<li><label><input type="checkbox" data-c="${c.k}"><span>${esc(s)}</span></label></li>`).join('')}</ul>
  <a class="btn cta-ghost" href="#check" data-try="${c.ex}">Check ${c.k} address</a></div></article>`).join('');
$('playbook').addEventListener('change', e => { const c = e.target.dataset.c; if (!c) return; const all = $('playbook').querySelectorAll(`input[data-c="${c}"]`); $('playbook').querySelector(`.sc-prog[data-c="${c}"]`).textContent = `${[...all].filter(x => x.checked).length} of ${all.length} done`; });
$('playbook').addEventListener('click', e => { const a = e.target.closest('[data-try]'); if (!a) return; $('addr').value = ''; $('addr').placeholder = `e.g. ${a.dataset.try}`; detect(''); setTimeout(() => $('addr').focus(), 400); });

/* ---------- GitHub stats (public API, no address involved) ---------- */
fetch('https://api.github.com/repos/meemimos/pqxposed').then(r => r.ok ? r.json() : null).then(j => {
  if (!j) return;
  const v = { stars: j.stargazers_count, forks: j.forks_count, issues: j.open_issues_count };
  document.querySelectorAll('[data-gh]').forEach(el => el.textContent = num(v[el.dataset.gh] ?? 0));
}).catch(() => {});
$('copyRun').onclick = () => navigator.clipboard?.writeText($('runCmd').textContent).then(() => { $('copyRun').textContent = 'Copied'; announce('Command copied'); setTimeout(() => $('copyRun').textContent = 'Copy', 1400); });


/* ---------- static sections, prices ---------- */
// Headline BTC figure: live from the Xposure index (Glassnode); baked-in fallback with its date.
const fmtDay = d => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
// Name who we read the figure from: Glassnode directly, or "Glassnode, via <site>" for a report about it.
const srcLabel = url => { try { const h = new URL(url).hostname.replace(/^www\./, '').split('.').slice(-2, -1)[0]; return /glassnode/i.test(h) ? 'Glassnode' : `Glassnode, via ${h[0].toUpperCase()}${h.slice(1)}`; } catch { return 'Glassnode'; } };
const isDay = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '') && !isNaN(new Date(d + 'T00:00:00Z'));
let btcExp = { ...STATS.btcExposed, live: false };
fetch('/data/xposure/latest.json').then(r => r.ok ? r.json() : null).then(j => {
  const b = j && j.btc;
  if (b && b.exp > 0) { btcExp = { v: b.exp, src: srcLabel(b.src), asOf: isDay(b.asOf) ? b.asOf : STATS.btcExposed.asOf, live: true }; renderTicker(); }
}).catch(() => {});
function renderTicker() {
  $('tickUsd').textContent = money(btcExp.v * price.BTC);
  $('tickBtc').textContent = `${num(btcExp.v / 1e6, 2)}M BTC`;
  $('tickSrc').textContent = `at risk (${btcExp.src}, as of ${fmtDay(btcExp.asOf)})`;
  const st = STATS.btcStructural;
  $('tickStruct').textContent = `${num(st.v / 1e6, 2)}M BTC`;
  $('tickStructSrc').textContent = `exposed by design, incl. Satoshi (${st.src}, as of ${fmtDay(st.asOf)})`;
}
function renderPricebar(live) {
  for (const el of document.querySelectorAll('.pb-i')) {
    const c = el.dataset.c, p = price[c], ch = price.chg?.[c];
    el.querySelector('.pb-p').textContent = `$${num(p, p < 1000 ? 2 : 0)}`;
    const ce = el.querySelector('.pb-c');
    ce.textContent = ch == null ? '' : `${ch >= 0 ? '▲' : '▼'} ${Math.abs(ch).toFixed(2)}%`;
    ce.className = `pb-c ${ch == null ? '' : ch >= 0 ? 'up' : 'down'}`;
  }
  $('pricebar').classList.toggle('stale', !live);
  $('pbSrc').textContent = live ? `CoinGecko · ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : `Snapshot ${price.asOf}`;
}
async function loadPrices() {
  let live = false;
  try {
    price = { ...price, ...(await api.prices()) }; live = true;
    $('priceNote').textContent = `Valued at live CoinGecko prices. BTC $${num(price.BTC)}.`;
  } catch {
    $('priceNote').textContent = `Live prices unavailable; using ${price.asOf} closes (BTC $${num(price.BTC)}).`;
  }
  renderPricebar(live);
  renderTicker();
  if (current) { renderResult(); renderTimer(); renderClock(); renderBip(); renderBadge(); }
  if (whaleRows.length) drawWhales();
  if (pfRows.length) drawScan();
}
setInterval(() => { if (!document.hidden) loadPrices(); }, 60000);
const RULES = [['Solana wallet', 'Base58, on the Ed25519 curve', 'Always', 'The address is the public key.'], ['Solana PDA', 'Base58, off the curve', 'No key', 'No private key exists; risk sits with the program authority.'], ['Bitcoin P2PK', 'Raw public key (early coinbase)', 'Always', 'Coins are locked straight to the key.'], ['Bitcoin Taproot', 'bc1p…', 'Always', 'The output key is in the address.'], ['Bitcoin P2PKH / P2WPKH', '1… / bc1q… (short)', 'After first spend', 'A hash hides the key until a signature reveals it.'], ['Bitcoin P2SH / P2WSH', '3… / bc1q… (long)', 'After first spend', 'Spending reveals the script and its keys.'], ['Ethereum account', '0x…', 'After first send', 'The key can be recovered from any signed transaction.'], ['Ethereum contract', '0x… with code', 'No key', 'Contracts have no private key.']];
$('rules').innerHTML = RULES.map(r => `<tr>${r.map((c, i) => `<td${i === 2 ? ` class="${c === 'Always' ? 'hotc' : c === 'No key' ? 'okc' : 'midc'}" style="font-weight:600"` : ''}>${esc(c)}</td>`).join('')}</tr>`).join('');
for (const c of document.querySelectorAll('.stack td')) { let i = 0, p = c; while ((p = p.previousElementSibling)) i++; c.dataset.l = c.closest('table').rows[0].cells[i].textContent; }
const HOSTS = [...new Set(Object.values(api.SOURCES).join(' + ').split(' + '))];
$('srcs').textContent = HOSTS.join(', ');
$('flHosts').textContent = HOSTS.filter(h => h !== 'api.coingecko.com').join(', ');

const EX = [['Solana wallet', 'GvGJW9XEV9eAtQEXNdxYsRhudXptNpScjU2QuFdZE4r5'], ['Solana PDA', '6Xichf7e3g1Qe7DUh5bV6SNgnz3GHj4vqqrVBSq2phoy'], ['Taproot', 'bc1p5cyxnuxmeuwuvkwfem96lqzszd02n6xdcjrs20cac6yqjjwudpxqkedrcr'], ['Binance cold', '34xp4vRoCGJym3xR7yCVPFHoCNxv4Twseo'], ['vitalik.eth', '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045']];
$('ex').innerHTML = EX.map((e, i) => `<button type="button" class="ghost" data-i="${i}">${esc(e[0])}</button>`).join('');
$('ex').onclick = e => { const b = e.target.closest('button'); if (!b) return; $('addr').value = EX[b.dataset.i][1]; detect($('addr').value); check($('addr').value); };
$('f').onsubmit = e => { e.preventDefault(); check($('addr').value); };
$('addr').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); check($('addr').value); } });
$('scan').onclick = scan;
$('hf').onsubmit = e => {
  e.preventDefault();
  const v = $('haddr').value.trim();
  $('check').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  if (!v) { $('addr').focus(); return; }
  $('addr').value = v; detect(v); check(v);
};

renderTicker();
loadPrices();
loadWhales();

/* ---------- latest from PQIntel (one small same-origin JSON; hidden when stale) ---------- */
fetch('/data/intel/latest.json').then(r => r.ok ? r.json() : null).then(j => {
  const items = j?.items || [];
  if (!items.length || Date.now() - Date.parse(items[0].date) > (j.staleDays || 30) * 864e5) return;
  const day = d => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  $('intelList').innerHTML = items.map(i => `<article class="panel intel-card"><p class="intel-meta"><b>${esc(i.source)}</b> · ${day(i.date)} · ${i.chains.map(esc).join(', ')}</p>
    <h3><a href="${esc(i.url)}" target="_blank" rel="noopener noreferrer">${esc(i.title)}</a></h3><p>${esc(i.take)}</p><a class="intel-more" href="/intel/${encodeURIComponent(i.id)}">Read more <svg class="ic" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg></a></article>`).join('');
  $('intel').hidden = false;
}).catch(() => {});

/* ---------- sources modal (footer link) ---------- */
const srcModal = $('srcModal');
const openSources = e => { e?.preventDefault(); srcModal.showModal(); };
$('srcOpen').onclick = openSources;
$('srcClose').onclick = () => srcModal.close();
srcModal.onclick = e => { if (e.target === srcModal) srcModal.close(); };
if (location.hash === '#sources') openSources();

/* ---------- share links: #btc:<address> ---------- */
async function openFromHash() {
  const p = await parseShareHash(location.hash);
  if (p.kind === 'none') return;
  if (p.kind === 'ok') { $('addr').value = p.a; detect(p.a); check(p.a, true); return; }
  current = null; $('tools').hidden = true;
  history.replaceState(null, '', location.pathname + location.search); // drop the fragment from the address bar and history entry
  $('addr').value = ''; detect('');
  $('check').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  $('out').innerHTML = p.kind === 'secret'
    ? `<div class="vbar vbar--warn" role="alert">${ICON.bad}<p class="vline"><span class="vlead">Not run:</span> this link looks like a private key or seed phrase.</p><p class="vsub">We didn't check it and we cleared it from the address bar. Never paste a private key or seed phrase into a website. PQXposed only needs a public address.</p></div><p><button type="button" id="enter">Enter a public address</button></p>`
    : `<div class="vbar vbar--na" role="alert">${ICON.na}<p class="vline"><span class="vlead">Not run:</span> that link's address isn't valid.</p><p class="vsub">${p.reason === 'testnet' ? 'It is a Bitcoin testnet address. PQXposed only checks mainnet addresses.' : p.reason === 'chain' ? "The chain in the link doesn't match the address." : 'The address in the link is not a valid Bitcoin, Ethereum or Solana address.'} Paste the address yourself to check it.</p></div><p><button type="button" id="enter">Enter a public address</button></p>`;
  $('enter').onclick = () => $('addr').focus();
}
openFromHash(); addEventListener('hashchange', openFromHash);

/* open the collapsed "How each chain leaks a key" when linked to */
const openHow = () => { if (location.hash === '#how') { const d = document.querySelector('#how details'); if (d) d.open = true; } };
addEventListener('hashchange', openHow); openHow();
