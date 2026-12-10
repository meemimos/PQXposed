// Abuse guards for the relay (/api/rpc, /api/btc). Best effort by design: no paid services,
// no secrets and no state outside this edge isolate. They stop other sites from hotlinking the
// relay and casual quota draining; they are not authentication (a script can forge Origin).
import { json } from './_util.js';

export const MAX_BODY = 2048; // bytes; the page never sends more than ~200
const WINDOW_MS = 60000;
const MAX_KEYS = 5000;

// Same-origin requests (production, every preview of this project, `vercel dev`) always pass.
// These are allowed too; add more with ALLOWED_ORIGINS="https://a.example,https://*.example.org".
const DEFAULT_ORIGINS = ['https://pqxposed.vercel.app', 'http://localhost:*', 'http://127.0.0.1:*'];
const patterns = () => [...DEFAULT_ORIGINS, ...(globalThis.process?.env?.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean)];
const toRegExp = p => new RegExp(`^${p.split('*').map(s => s.replace(/[.+?^${}()|[\]\\/]/g, '\\$&')).join('[A-Za-z0-9-]+')}$`);

export function requestOrigin(req) {
  const o = req.headers.get('origin');
  if (o && o !== 'null') return o;
  const r = req.headers.get('referer');
  if (r) { try { return new URL(r).origin; } catch {} }
  return null;
}
export function originAllowed(req) {
  const o = requestOrigin(req);
  if (!o) return false;
  if (o === new URL(req.url).origin) return true;
  return patterns().some(p => toRegExp(p).test(o));
}

// Sliding window per client IP, kept only in this isolate's memory for one minute and never
// logged. Each isolate counts on its own, so the real limit is per isolate, not global.
const hits = new Map();
export const clientIp = req => ((req.headers.get('x-forwarded-for') || '').split(',')[0] || req.headers.get('x-real-ip') || 'unknown').trim();
export function rateLimit(key, limit, now = Date.now()) {
  const recent = (hits.get(key) || []).filter(t => t > now - WINDOW_MS);
  hits.delete(key);
  if (recent.length >= limit) { hits.set(key, recent); return { ok: false, retryAfter: Math.max(1, Math.ceil((recent[0] + WINDOW_MS - now) / 1000)) }; }
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > MAX_KEYS) hits.delete(hits.keys().next().value); // least recently seen
  return { ok: true };
}
export const resetRateLimit = () => hits.clear();

// Method, origin and rate checks shared by the relay handlers. Returns a Response to send, or null.
export function guard(req, name, limit) {
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  if (!originAllowed(req)) return json({ error: 'origin not allowed' }, 403);
  const rl = rateLimit(`${name}:${clientIp(req)}`, limit);
  if (!rl.ok) {
    const res = json({ error: 'busy' }, 429);
    res.headers.set('retry-after', String(rl.retryAfter));
    return res;
  }
  return null;
}

// Reads a JSON body, refusing anything over MAX_BODY bytes without buffering it.
export async function readJson(req) {
  if (Number(req.headers.get('content-length') || 0) > MAX_BODY) return { error: 'too large', status: 413 };
  const chunks = [];
  let size = 0;
  if (req.body) {
    const reader = req.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY) { await reader.cancel().catch(() => {}); return { error: 'too large', status: 413 }; }
      chunks.push(value);
    }
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) { bytes.set(c, at); at += c.byteLength; }
  try { return { body: JSON.parse(new TextDecoder().decode(bytes)) }; } catch { return { error: 'bad json', status: 400 }; }
}
