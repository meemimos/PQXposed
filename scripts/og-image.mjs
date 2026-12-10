// Social card (og-image.png, 1200x630) with the live P2PK stat from data/xposure/p2pk-stats.json.
// Renders an HTML card with headless Chrome (preinstalled on GitHub's ubuntu runners). No dependencies.
// Usage: node scripts/og-image.mjs [--root .] [--chrome /path/to/chrome] [--out og-image.png]
// Run after scripts/p2pk-timeline.mjs whenever the dataset is refreshed.
import { readFileSync, writeFileSync, mkdtempSync, rmSync, existsSync, copyFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const CODE = join(dirname(fileURLToPath(import.meta.url)), '..'); // logo and fonts
const argv = (f, d) => { const i = process.argv.indexOf(f); return i > 0 ? process.argv[i + 1] : d; };
const ROOT = resolve(argv('--root', CODE)); // stats in, og-image.png out (the checkout being refreshed)
const num = n => n.toLocaleString('en-US');

export function card(st) {
  const u = f => pathToFileURL(join(CODE, f)).href;
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
@font-face{font-family:Overpass;src:url(${u('fonts/overpass-latin.woff2')}) format("woff2");font-weight:100 900}
@font-face{font-family:"Overpass Mono";src:url(${u('fonts/overpass-mono-latin.woff2')}) format("woff2");font-weight:300 700}
*{margin:0;box-sizing:border-box}
body{width:1200px;height:630px;background:#fff;font-family:Overpass,sans-serif;color:#1B1F5E;position:relative;overflow:hidden}
.in{padding:96px 90px 0}
img{height:166px;display:block;margin-left:-8px}
h1{font-size:54px;font-weight:800;line-height:1.1;margin-top:40px;letter-spacing:-.01em}
h1 span{color:#E5137E}
.stat{font:500 27px/1.3 "Overpass Mono",monospace;color:#5A6072;margin-top:30px}
.stat b{color:#E5137E;font-weight:700}.stat i{font-style:normal;color:#E5137E;opacity:.7}
.bar{position:absolute;left:0;right:0;bottom:0;height:18px;background:#E5137E}
</style></head><body><div class="in">
<img src="${u('logo.png')}" alt="">
<h1>Is your crypto already exposed to<br><span>quantum computers?</span></h1>
<p class="stat"><b>&gt;</b> ${num(st.keys)} BTC keys exposed via P2PK <i>//</i> since ${st.firstMonth.slice(0, 4)}</p>
</div><div class="bar"></div></body></html>`;
}

const CHROMES = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', '/opt/pw-browsers/chromium/chrome-linux/chrome'];
const findChrome = () => CHROMES.find(c => { try { execFileSync(c.includes('/') ? 'test' : 'which', c.includes('/') ? ['-x', c] : [c], { stdio: 'ignore' }); return true; } catch { return false; } });

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const arg = (f, d) => { const i = process.argv.indexOf(f); return i > 0 ? process.argv[i + 1] : d; };
  const chrome = arg('--chrome', process.env.CHROME || findChrome());
  if (!chrome) { console.error('No Chrome found. Pass --chrome /path/to/chrome.'); process.exit(1); }
  const st = JSON.parse(readFileSync(join(ROOT, 'data/xposure/p2pk-stats.json'), 'utf8'));
  const dir = mkdtempSync(join(tmpdir(), 'og-')), html = join(dir, 'card.html'), png = join(dir, 'card.png');
  writeFileSync(html, card(st));
  try {
    execFileSync(chrome, ['--headless', '--no-sandbox', '--disable-gpu', '--hide-scrollbars', '--allow-file-access-from-files',
      '--force-device-scale-factor=1', '--window-size=1200,630', '--virtual-time-budget=3000', `--screenshot=${png}`, pathToFileURL(html).href], { stdio: 'ignore' });
    if (!existsSync(png)) throw new Error('Chrome wrote no screenshot');
    const out = resolve(ROOT, arg('--out', 'og-image.png'));
    copyFileSync(png, out);
    console.error(`Wrote ${out}: ${num(st.keys)} keys at block ${num(st.height)}.`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
