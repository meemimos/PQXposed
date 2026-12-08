import { classify } from './core.js';
import * as api from './api.js';
import { SNAPSHOT_PRICES, STATS, WHALES, QDAY_MARKS, SOURCES, PLAYBOOK } from './data.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (n, d = 0) => n.toLocaleString('en-US', { maximumFractionDigits: d });
const money = n => n >= 1e9 ? `$${num(n / 1e9, 1)}B` : n >= 1e6 ? `$${num(n / 1e6, 1)}M` : `$${num(n, n < 100 ? 2 : 0)}`;
const short = a => a.length > 14 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a;
const days = t => Math.max(0, Math.floor((Date.now() - t) / 864e5));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const EXPLORER = { SOL: a => `https://solscan.io/account/${a}`, BTC: a => `https://mempool.space/address/${a}`, ETH: a => `https://etherscan.io/address/${a}` };

let price = { ...SNAPSHOT_PRICES };
let whaleRows = [];
let current = null;

/* ---------- assess one address: offline class + live chain data ---------- */
async function assess(a) {
  const r = await classify(a);
  if (!r || r.err) return { a, err: r ? r.err : 'Empty' };
  const res = { a, r, chain: r.chain, bal: null, exposed: null, keyIn: r.st === 'hot', live: false, note: '' };
  try {
    if (r.chain === 'SOL') {
      res.exposed = r.st !== 'safe';
      res.bal = (await api.sol(a)).bal;
    } else if (r.chain === 'BTC') {
      if (/^[0-9a-f]+$/i.test(a)) { res.exposed = true; res.note = 'Raw public keys are not looked up; balance unknown.'; return res; }
      const d = await api.btc(a);
      res.bal = d.bal; res.txs = d.txs; res.spent = d.spent;
      res.exposed = res.keyIn || d.spent;
      if (!d.used) res.note = 'This address has never been used on chain.';
    } else {
      const d = await api.eth(a);
      res.bal = d.bal; res.contract = d.contract;
      res.exposed = d.contract ? false : d.nonce > 0;
      if (d.contract) res.note = 'This is a smart contract. It has no private key to steal.';
    }
    res.live = true;
  } catch (e) {
    res.fail = e.name === 'AbortError' ? 'The lookup timed out' : e.message;
    res.exposed = r.st === 'hot' ? true : r.st === 'safe' ? false : null;
  }
  return res;
}
const usdOf = res => (res.bal || 0) * price[res.chain];
function tier(res) {
  if (res.exposed === false) return ['Quantum Ready', 'okc'];
  if (res.exposed == null) return ['Unknown', 'midc'];
  const u = usdOf(res);
  return u >= 1e7 ? ['Satoshi-tier', 'hotc'] : u >= 1e5 ? ['Sitting Duck', 'hotc'] : ['Xposed', 'hotc'];
}
async function exposedSince(res) {
  if (!res.exposed || !res.live) return null;
  if (res.chain === 'SOL') return api.solFirstSeen(res.a);
  if (res.chain === 'BTC') return api.btcExposedSince(res.a, res.keyIn, res.txs);
  return api.ethFirstSend(res.a);
}

/* ---------- main result ---------- */
async function check(a) {
  a = a.trim();
  if (!a) return;
  $('go').disabled = true;
  $('out').innerHTML = '<div class="empty">Reading the chain…</div>';
  const res = await assess(a);
  $('go').disabled = false;
  if (res.err) { $('out').innerHTML = `<div class="verdict midc" style="font-size:30px">Can't read that</div><p>${esc(res.err)}</p>`; $('tools').hidden = true; return; }
  current = res;
  renderResult();
  $('tools').hidden = false;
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
  return ['Couldn\'t confirm', 'midc', 'We couldn\'t reach the chain, so we can\'t tell whether this address has spent.'];
}
function renderResult() {
  const res = current, { r } = res, [v, cls, line] = verdictOf(res), u = usdOf(res);
  const hot = res.exposed === true;
  const sat = STATS.satoshi * price.BTC;
  const rank = u > 0 ? whaleRows.filter(w => w.exposed && usdOf(w) > u).length + 2 : null; // +1 for Satoshi row
  const vs = hot && u > 0 ? `Satoshi's ~1.1M BTC (${money(sat)}) is ${num(sat / u)}× your exposure.${whaleRows.length ? ` You'd sit at #${rank} on our exposed-whale leaderboard.` : ''}`
    : hot ? `You share the risk with Satoshi's ~1.1M BTC (${money(sat)}), just with an empty wallet.` : `Unlike Satoshi's ~1.1M BTC (${money(sat)}), your key isn't on display.`;
  $('out').innerHTML = `<span class="tag ${cls}">${esc(r.chain)} · ${esc(r.type)}</span>
  <div class="verdict ${cls}">${lbl(v, 'l')}</div><p>${line} ${esc(r.why)}</p>
  ${res.note ? `<p><b>${esc(res.note)}</b></p>` : ''}
  ${res.fail ? `<p class="err">Live lookup failed (${esc(res.fail)}). Showing what the address format alone tells us.</p>` : ''}
  <div class="chain"><div><b>Private key</b>secret</div><div class="${hot ? 'brk' : 'safe'}"><b>${hot ? 'Breakable' : 'Out of reach'}</b>${hot ? "Shor's algorithm" : 'nothing to attack'}</div><div class="${hot ? 'brk' : ''}"><b>Public key</b>${hot ? 'visible on chain' : 'not visible'}</div></div>
  <div class="figs"><div><b>${res.bal == null ? '–' : num(res.bal, 4) + ' ' + r.chain}</b>balance now</div><div class="${hot ? 'hot' : ''}"><b>${hot ? money(u) : '$0'}</b>at risk on Q-day</div><div class="${hot ? 'hot' : ''}" id="timer"><b>–</b>key exposed for</div></div>
  <p>${esc(vs)}</p>
  <h3>Get safe</h3><ol class="steps">${PLAYBOOK[r.chain].map(s => `<li>${esc(s)}</li>`).join('')}</ol>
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
}

/* ---------- Q-day clock ---------- */
let qYear = 2033;
function renderClock() {
  const res = current, u = res && res.exposed ? usdOf(res) : 0;
  const d = Math.ceil((new Date(qYear, 0, 1) - Date.now()) / 864e5);
  $('clock').innerHTML = `<h3>Q-day clock</h3><label for="qy">If Q-day lands on Jan 1, <span id="qyv">${qYear}</span></label>
  <input type="range" id="qy" min="2028" max="2040" value="${qYear}">
  <div class="big ${u ? 'hotc' : ''}">${num(d)} days</div><p>left to move ${u ? `<b>${money(u)}</b> out of reach` : 'anything you hold to a safe address'}.</p>
  <ul class="marks">${QDAY_MARKS.map(m => `<li${m.y <= qYear ? ' style="color:var(--ink)"' : ''}>${esc(m.t)}</li>`).join('')}</ul>`;
  $('qy').oninput = e => { qYear = +e.target.value; renderClock(); $('qy').focus(); };
}

/* ---------- BIP-361 freeze simulator ---------- */
let bipYear = 2027;
function renderBip() {
  const res = current;
  if (res.chain !== 'BTC') {
    $('bip').innerHTML = `<h3>Freeze deadline</h3><p>Bitcoin's BIP-361 draft would freeze old-style coins on a schedule. ${res.chain === 'SOL' ? 'Solana' : 'Ethereum'} has no freeze plan, which also means no forced deadline: exposed funds simply stay exposed until you move them.</p>`;
    return;
  }
  const a = bipYear + 3, b = bipYear + 5, u = usdOf(res);
  $('bip').innerHTML = `<h3>BIP-361 freeze simulator</h3><label for="by">If BIP-361 activates in</label>
  <select id="by">${[2027, 2028, 2029, 2030, 2031].map(y => `<option${y === bipYear ? ' selected' : ''}>${y}</option>`).join('')}</select>
  <p style="margin-top:12px"><b>${a}:</b> sending to quantum-vulnerable addresses stops.</p>
  <p><b class="hotc">${b}:</b> old signatures stop working. ${u ? `Your <b>${money(u)}</b>` : 'Coins here'} would be frozen unless moved to a quantum-resistant (BIP-360) address first. A later zero-knowledge recovery path is proposed.</p>
  <p class="src">BIP-361 is a draft (Apr 2026), not adopted. Phases are about 3 and 5 years after activation.</p>`;
  $('by').onchange = e => { bipYear = +e.target.value; renderBip(); };
}

/* ---------- share badge ---------- */
let showAddr = false;
function drawBadge(cv) {
  const res = current, [t] = tier(res), x = cv.getContext('2d'), W = 1200, H = 630;
  const hot = res.exposed === true, pink = '#d6127e', ink = '#13242e';
  x.fillStyle = ink; x.fillRect(0, 0, W, H);
  x.strokeStyle = 'rgba(214,138,79,.35)'; x.lineWidth = 2;
  for (let i = 1; i < 16; i++) { x.beginPath(); x.arc(1080, 120, i * 46, 0, Math.PI * 2); x.stroke(); }
  // official logo, as-is, on a white chip
  const lh = 64, lw = lh * LOGO.naturalWidth / (LOGO.naturalHeight || 1);
  x.fillStyle = '#fff'; x.beginPath(); x.roundRect(56, 44, lw + 28, lh + 20, 14); x.fill();
  if (LOGO.complete && LOGO.naturalWidth) x.drawImage(LOGO, 70, 54, lw, lh);
  x.font = '600 30px Overpass, sans-serif'; x.fillStyle = '#9fb3ba';
  x.fillText(`My ${res.chain} wallet${showAddr ? ' ' + short(res.a) : ''} is`, 70, 230);
  if (t === 'Xposed' && STAMP.complete && STAMP.naturalWidth) x.drawImage(STAMP, 58, 248, 150 * STAMP.naturalWidth / STAMP.naturalHeight, 150);
  else { x.fillStyle = hot ? '#ff4fa8' : '#5fd39a'; x.font = '800 120px Overpass, sans-serif'; x.fillText(t, 66, 360); }
  x.fillStyle = '#e6efe9'; x.font = '600 38px Overpass, sans-serif';
  const s = current.since, d = s && s.t ? `${s.atLeast ? '' : ''}key public for ${num(days(s.t))} days` : hot ? 'public key on chain' : 'public key still hidden';
  x.fillText(hot ? `${money(usdOf(res))} at risk on Q-day · ${d}` : d, 70, 450);
  x.fillStyle = '#9fb3ba'; x.font = '500 28px Overpass, sans-serif'; x.fillText('Check yours: is your crypto exposed to quantum computers?', 70, 560);
}
function renderBadge() {
  const res = current, [t, cls] = tier(res);
  const text = res.exposed ? `My ${res.chain} wallet is "${t}" on PQXposed: ${money(usdOf(res))} with its public key already on chain, waiting for Q-day. Check yours:` : `My ${res.chain} wallet is "${t}" on PQXposed. Is yours exposed to quantum computers?`;
  $('badge').innerHTML = `<h3>Share your tier: <span class="${cls}">${lbl(t)}</span></h3><canvas id="cv" width="1200" height="630" aria-label="Share badge"></canvas>
  <label style="display:flex;gap:8px;align-items:center;font-weight:400"><input type="checkbox" id="sa" ${showAddr ? 'checked' : ''} style="width:20px;height:20px"> Show a shortened address on the badge</label>
  <div class="row"><button id="dl">Download PNG</button><a class="btn ghost" target="_blank" rel="noopener" href="https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(location.origin + location.pathname)}">Post on X</a></div>
  <p class="src">Attach the PNG to your post. Your address is hidden unless you tick the box.</p>`;
  const cv = $('cv');
  Promise.all([document.fonts.ready, LOGO.decode().catch(() => {}), STAMP.decode().catch(() => {})]).then(() => drawBadge(cv));
  $('sa').onchange = e => { showAddr = e.target.checked; drawBadge(cv); };
  $('dl').onclick = () => { const l = document.createElement('a'); l.download = `pqxposed-${t.toLowerCase().replace(/\W+/g, '-')}.png`; l.href = cv.toDataURL('image/png'); l.click(); };
}

/* ---------- portfolio scan ---------- */
async function scan() {
  const list = [...new Set($('multi').value.split(/[\s,]+/).map(s => s.trim()).filter(Boolean))].slice(0, 20);
  if (!list.length) return;
  $('scan').disabled = true;
  const rows = [];
  for (let i = 0; i < list.length; i++) {
    $('scanMsg').textContent = `Checking ${i + 1} of ${list.length}…`;
    rows.push(await assess(list[i]));
    drawScan(rows);
    await sleep(250);
  }
  $('scanMsg').textContent = list.length === 20 ? 'Done. Only the first 20 addresses were scanned.' : 'Done.';
  $('scan').disabled = false;
}
function drawScan(rows) {
  const ok = rows.filter(r => !r.err);
  const exp = ok.filter(r => r.exposed).reduce((s, r) => s + usdOf(r), 0);
  const safe = ok.filter(r => r.exposed === false).reduce((s, r) => s + usdOf(r), 0);
  const total = exp + safe;
  $('scanOut').innerHTML = `<div class="figs"><div class="hot"><b>${money(exp)}</b>exposed</div><div><b>${money(safe)}</b>hidden or keyless</div><div><b>${total ? num(exp / total * 100) : 0}%</b>of scanned value exposed</div></div>
  <div class="scroll"><table><thead><tr><th>Address</th><th>Type</th><th>Status</th><th class="r">Balance</th><th class="r">At risk</th></tr></thead><tbody>${rows.map(r => r.err
    ? `<tr><td class="mono">${esc(short(r.a))}</td><td colspan="4" class="err">${esc(r.err)}</td></tr>`
    : `<tr><td class="mono">${esc(short(r.a))}</td><td>${esc(r.chain)} ${esc(r.r.type)}</td><td class="${verdictOf(r)[1]}">${lbl(verdictOf(r)[0], 's')}</td><td class="r">${r.bal == null ? '–' : num(r.bal, 4)}</td><td class="r">${r.exposed ? money(usdOf(r)) : '$0'}</td></tr>`).join('')}</tbody></table></div>`;
}

/* ---------- live whale leaderboard ---------- */
async function loadWhales() {
  const sat = { name: 'Satoshi (est., early P2PK)', chain: 'BTC', bal: STATS.satoshi, exposed: true, static: true };
  whaleRows = [];
  const draw = () => {
    const rows = [sat, ...whaleRows].sort((p, q) => (q.exposed ? usdOf(q) : -1) - (p.exposed ? usdOf(p) : -1));
    $('wb').innerHTML = rows.map((w, i) => `<tr><td>${i + 1}</td><td><b>${esc(w.name)}</b>${w.a ? `<br><a class="mono" href="${esc(EXPLORER[w.chain](w.a))}" target="_blank" rel="noopener">${esc(short(w.a))}</a>` : ''}</td><td>${esc(w.chain)}</td>
      <td class="${w.err ? 'midc' : verdictOf(w)[1]}">${w.err ? 'Lookup failed' : lbl(verdictOf(w)[0], 's')}</td><td class="r">${w.bal == null ? '–' : num(w.bal, 0) + ' ' + w.chain}</td><td class="r ${w.exposed ? 'hotc' : ''}">${w.exposed ? money(usdOf(w)) : '$0'}</td></tr>`).join('')
      + (whaleRows.length < WHALES.length ? `<tr><td colspan="6" class="src">Loading ${WHALES.length - whaleRows.length} more from the chain…</td></tr>` : '');
  };
  draw();
  for (let i = 0; i < WHALES.length; i += 3) {
    const got = await Promise.all(WHALES.slice(i, i + 3).map(async w => {
      const r = await assess(w.addr);
      return { ...r, name: w.name, a: w.addr, err: r.err || (r.live ? null : r.fail) };
    }));
    whaleRows.push(...got); draw();
  }
  if (current) renderResult(), renderTimer();
}

/* ---------- static sections, prices ---------- */
function renderTicker() {
  $('tickUsd').textContent = money(STATS.btcExposedP11 * price.BTC);
  $('tickBtc').textContent = `${num(STATS.btcExposedP11 / 1e6, 1)}M BTC`;
}
async function loadPrices() {
  try {
    price = { ...price, ...(await api.prices()) };
    $('priceNote').textContent = `Live prices from CoinGecko: BTC $${num(price.BTC)}, ETH $${num(price.ETH)}, SOL $${num(price.SOL, 2)}.`;
  } catch {
    $('priceNote').textContent = `Live prices unavailable; using ${price.asOf} closes (BTC $${num(price.BTC)}).`;
  }
  renderTicker();
  if (current) { renderResult(); renderTimer(); renderClock(); renderBip(); renderBadge(); }
}
const RULES = [['Solana wallet', 'Base58, on the Ed25519 curve', 'Always', 'The address is the public key.'], ['Solana PDA', 'Base58, off the curve', 'No key', 'No private key exists; risk sits with the program authority.'], ['Bitcoin P2PK', 'Raw public key (early coinbase)', 'Always', 'Coins are locked straight to the key.'], ['Bitcoin Taproot', 'bc1p…', 'Always', 'The output key is in the address.'], ['Bitcoin P2PKH / P2WPKH', '1… / bc1q… (short)', 'After first spend', 'A hash hides the key until a signature reveals it.'], ['Bitcoin P2SH / P2WSH', '3… / bc1q… (long)', 'After first spend', 'Spending reveals the script and its keys.'], ['Ethereum account', '0x…', 'After first send', 'The key can be recovered from any signed transaction.'], ['Ethereum contract', '0x… with code', 'No key', 'Contracts have no private key.']];
$('rules').innerHTML = RULES.map(r => `<tr>${r.map((c, i) => `<td${i === 2 ? ` class="${c === 'Always' ? 'hotc' : c === 'No key' ? 'okc' : 'midc'}" style="font-weight:600"` : ''}>${esc(c)}</td>`).join('')}</tr>`).join('');
for (const c of document.querySelectorAll('.stack td')) { let i = 0, p = c; while ((p = p.previousElementSibling)) i++; c.dataset.l = c.closest('table').rows[0].cells[i].textContent; }
$('playbook').innerHTML = Object.entries({ Solana: 'SOL', Bitcoin: 'BTC', Ethereum: 'ETH' }).map(([n, k]) => `<div><h3>${n}</h3><ol class="steps">${PLAYBOOK[k].map(s => `<li>${esc(s)}</li>`).join('')}</ol></div>`).join('');
$('sources').innerHTML = SOURCES.map(([t, u]) => `<li><a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a></li>`).join('');
$('srcs').textContent = [...new Set(Object.values(api.SOURCES).join(' + ').split(' + '))].join(', ');

const EX = [['Solana wallet', 'GvGJW9XEV9eAtQEXNdxYsRhudXptNpScjU2QuFdZE4r5'], ['Solana PDA', '6Xichf7e3g1Qe7DUh5bV6SNgnz3GHj4vqqrVBSq2phoy'], ['Taproot', 'bc1p5cyxnuxmeuwuvkwfem96lqzszd02n6xdcjrs20cac6yqjjwudpxqkedrcr'], ['Binance cold', '34xp4vRoCGJym3xR7yCVPFHoCNxv4Twseo'], ['vitalik.eth', '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045']];
$('ex').innerHTML = EX.map((e, i) => `<button type="button" class="ghost" data-i="${i}">${esc(e[0])}</button>`).join('');
$('ex').onclick = e => { const b = e.target.closest('button'); if (!b) return; $('addr').value = EX[b.dataset.i][1]; check($('addr').value); };
$('f').onsubmit = e => { e.preventDefault(); check($('addr').value); };
$('addr').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); check($('addr').value); } });
$('scan').onclick = scan;

renderTicker();
loadPrices();
loadWhales();
