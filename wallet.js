// Whole-wallet preview: paste an xpub, ypub or zpub and see the addresses it derives, all in this page.
// No lookups yet, nothing stored, nothing logged. Recovery words and private keys are refused on paste
// and on input, before anything parses them, and the field is cleared.
import { secretKind, SECRET_WARNING } from './secrets.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const field = $('xpub'), out = $('xpubOut'), msg = $('xpubMsg'), warn = $('xpubWarn'), depthWarn = $('xpubDepth'), typeSel = $('xpubType');

function refuse(el) {
  el.value = '';
  clearOut();
  warn.textContent = SECRET_WARNING; warn.hidden = false;
  if (el !== field) warn.scrollIntoView({ block: 'nearest' });
}
const clearWarn = () => { warn.hidden = true; warn.textContent = ''; };

// Paste guard on the xpub field and the portfolio box, in the capture phase so it runs first.
const GUARDED = ['xpub', 'multi'];
document.addEventListener('paste', e => {
  if (!GUARDED.includes(e.target?.id)) return;
  const text = e.clipboardData?.getData('text') || '';
  if (secretKind(text)) { e.preventDefault(); e.stopImmediatePropagation(); refuse(e.target); }
}, true);
// Typed or dropped text: same check on every change of either field.
document.addEventListener('input', e => {
  if (!GUARDED.includes(e.target?.id)) return;
  if (secretKind(e.target.value)) { e.stopImmediatePropagation(); refuse(e.target); }
  else if (e.target === field) clearWarn();
}, true);

const clearOut = () => { out.hidden = true; out.innerHTML = ''; depthWarn.hidden = true; depthWarn.textContent = ''; };

async function show() {
  const v = field.value.trim();
  if (!v) { field.focus(); return; }
  if (secretKind(v)) { refuse(field); return; } // checked again before any parsing
  clearWarn();
  try {
    const x = await import('./xpub.js');
    const choice = typeSel.value; // '' = from the key prefix, a script type, or 'all'
    const w = x.parseExtendedKey(v, choice);
    const rows = w.scriptTypes.flatMap(t => x.previewAddresses(x.forType(w, t)).map(a =>
      `<li><span class="xw-tag">${esc(x.SCRIPT_TYPES[t].short)}</span> <span class="xw-path">${a.chain ? 'Change' : 'Receiving'} ${esc(a.path)}</span> <span class="mono">${esc(a.address)}</span></li>`));
    out.innerHTML = rows.join('');
    out.hidden = false;
    const many = w.scriptTypes.length > 1;
    const typeLine = many
      ? `Showing ${['', 'one', 'two', 'three', 'all four'][w.scriptTypes.length]} single-signature address types${w.assumed ? ', because an xpub does not say which one your wallet uses' : ''}. Only the set that matches your wallet is yours.`
      : `${w.type} wallet (${w.assumed ? `assumed from the ${w.kind} prefix, change it above if your wallet differs` : 'chosen by you'}).`;
    const { depth, warning } = x.describeDepth(w);
    const ps = w.scriptTypes.map(t => [x.SCRIPT_TYPES[t].short, x.describeDepth(w, t).path]);
    const path = new Set(ps.map(p => p[1])).size === 1 ? ps[0][1] : ps.map(([n, p]) => `${n} ${p}`).join(', ');
    const pathLine = ps[0][1] ? `Key depth ${depth}, assumed path ${path}.` : `Key depth ${depth}, path unknown.`;
    msg.textContent = `${typeLine} ${pathLine} First ${rows.length / w.scriptTypes.length} addresses per type (receiving and change) derived in your browser. Checking them on chain comes in a later update.`;
    depthWarn.textContent = warning || ''; depthWarn.hidden = !warning;
  } catch (err) {
    if (err.secret) { refuse(field); return; }
    clearOut();
    msg.textContent = err.message;
  }
}
typeSel.addEventListener('change', () => { if (field.value.trim()) show(); });
$('xpubGo').onclick = show;
field.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); show(); } });
