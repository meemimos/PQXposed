// Shared helpers for the P2PK known-keys dataset (generator and tests). Node only.
import { createHash } from 'node:crypto';

const P = 2n ** 256n - 2n ** 32n - 977n; // secp256k1 field prime
const pow = (b, e) => { let r = 1n; b %= P; while (e > 0n) { if (e & 1n) r = r * b % P; b = b * b % P; e >>= 1n; } return r; };
const hex2big = h => BigInt('0x' + h);
const big2hex = n => n.toString(16).padStart(64, '0');

export const sha256 = buf => createHash('sha256').update(buf).digest();
export const hash160 = hex => createHash('ripemd160').update(sha256(Buffer.from(hex, 'hex'))).digest('hex');

// Normalise a public key as it appears in a P2PK script to its curve point.
// Returns { x, y } (hex) or { skip: reason }.
// - 33 bytes, 02/03: compressed. Decompressed; must be on the curve.
// - 65 bytes, 04: uncompressed. Must be on the curve.
// - 65 bytes, 06/07: "hybrid" encoding. Still a full point, so the key is just as exposed:
//   we keep it, check the parity byte matches y, and index it like any other key.
// Anything else (bad length or prefix, off curve) is skipped and counted in the manifest.
export function normalise(k) {
  if (!/^[0-9a-f]+$/.test(k)) return { skip: 'badHex' };
  const pre = k.slice(0, 2);
  if (k.length === 66 && (pre === '02' || pre === '03')) {
    const x = hex2big(k.slice(2));
    if (x >= P) return { skip: 'offCurve' };
    const rhs = (pow(x, 3n) + 7n) % P;
    let y = pow(rhs, (P + 1n) / 4n);
    if (y * y % P !== rhs) return { skip: 'offCurve' };
    if ((y & 1n) !== (pre === '03' ? 1n : 0n)) y = P - y;
    return { x: big2hex(x), y: big2hex(y) };
  }
  if (k.length === 130 && (pre === '04' || pre === '06' || pre === '07')) {
    const x = hex2big(k.slice(2, 66)), y = hex2big(k.slice(66));
    if (x >= P || y >= P || (y * y - pow(x, 3n) - 7n) % P !== 0n) return { skip: 'offCurve' };
    if (pre !== '04' && (y & 1n) !== (pre === '07' ? 1n : 0n)) return { skip: 'badHybridParity' };
    return { x: big2hex(x), y: big2hex(y) };
  }
  return { skip: 'badLength' };
}
export const compressed = ({ x, y }) => ((hex2big(y) & 1n) ? '03' : '02') + x;
export const uncompressed = ({ x, y }) => '04' + x + y;
// The two standard addresses of a point: hash160 of its compressed and uncompressed forms.
export const hashesOf = pt => [hash160(compressed(pt)), hash160(uncompressed(pt))];
// P2PK output script for a key as it appears on chain: <push len> <key> OP_CHECKSIG.
export const p2pkScript = k => (k.length / 2).toString(16).padStart(2, '0') + k + 'ac';
// Issued supply in sats up to and including block h (50 BTC, halving every 210,000 blocks).
export function issued(h) {
  let s = 0n;
  for (let era = 0, from = 0; from <= h && era < 64; era++, from += 210000) s += BigInt(Math.min(h, from + 209999) - from + 1) * (5_000_000_000n >> BigInt(era));
  return s;
}
