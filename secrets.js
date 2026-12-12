// Refuse secrets. Recovery words and private keys must never be pasted into this site.
// Pure text checks with no decoding, so a secret is caught before any parsing or derivation.
// Loaded with the page so the paste guard can act before the text lands in a field.
import { wordlist } from './vendor/bip39-english.js';

export const SECRET_WARNING = 'Never paste your recovery words or private key. Only an xpub, ypub or zpub is safe here.';

const WORDS = new Set(wordlist);

// Bech32 and bech32m (BIP-173, BIP-350) checksum. A native SegWit or Taproot address is lowercase letters and
// digits that include 0 and l, which are not base58, so the key tokeniser below would cut a long bc1p address
// into pieces and, about 1 time in 1,700, one piece looks like a WIF key. A token that is a valid address is
// blanked out before that scan, and only when its checksum holds, so a secret cannot hide behind a bc1 prefix.
const B32 = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';
const GEN = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
function bech32Polymod(values) {
  let chk = 1;
  for (const v of values) {
    const top = chk >>> 25;
    chk = ((chk & 0x1ffffff) << 5) ^ v;
    for (let i = 0; i < 5; i++) if ((top >>> i) & 1) chk ^= GEN[i];
  }
  return chk >>> 0;
}
export function isBech32Address(token) {
  if (token.length < 14 || token.length > 90 || (token !== token.toLowerCase() && token !== token.toUpperCase())) return false;
  const t = token.toLowerCase(), m = /^(bc|tb|bcrt)1([023456789acdefghjklmnpqrstuvwxyz]{8,})$/.exec(t);
  if (!m) return false;
  const hrp = [...m[1]].map(c => c.charCodeAt(0));
  const sum = bech32Polymod([...hrp.map(c => c >> 5), 0, ...hrp.map(c => c & 31), ...[...m[2]].map(c => B32.indexOf(c))]);
  return sum === 1 || sum === 0x2bc830a3; // bech32, bech32m
}
const B58 = '[1-9A-HJ-NP-Za-km-z]';
const XPRV = new RegExp(`^[xyztuvYZ]prv${B58}{4,}$`); // xprv, yprv, zprv, tprv, uprv, vprv, Yprv, Zprv, even half typed
const XPUB = /^[xyztuvYZ]pub/; // public, and never a Solana secret even while half typed
const WIF = new RegExp(`^[5KL9c]${B58}{50,51}$`); // mainnet and testnet WIF
const BIP38 = new RegExp(`^6P${B58}{56}$`);
const MINI = new RegExp(`^S${B58}{21,29}$`); // Casascius mini keys
const HEX32 = /^(0x)?[0-9a-fA-F]{64}$/; // raw secp256k1 or Ethereum private key
const NON_B58 = /[^1-9A-HJ-NP-Za-km-z]+/;
const SOL_SECRET = new RegExp(`^${B58}{86,90}$`); // 64-byte Solana keypair in base58
const BYTES64 = /^\[\s*(\d{1,3}\s*,\s*){63}\d{1,3}\s*\]$/; // 64-byte keypair as a JSON array

// Returns what kind of secret the text holds, or null. The text is tokenised, so a secret is found
// however it is wrapped: descriptors (wpkh(xprv.../0/*)), origin prefixes ([fp/84h/0h/0h]zprv...),
// key=value, JSON, quotes, brackets and trailing punctuation all just separate tokens.
// - Keys: a token is a maximal run of base58 characters (no 0, O, I, l, so every separator in the
//   wrapper ends it). A txid is also 64 hex characters, so bare hex counts only when it is the only
//   thing pasted or is 0x-prefixed; inside a longer list it is taken to be a transaction id.
// - Valid bech32 and bech32m addresses (bc1q..., bc1p...) are removed first; see isBech32Address.
// - Recovery phrase: 12 or more words, at least two thirds from the BIP-39 English list (12, 15, 18, 21
//   and 24 are the standard lengths; extra words such as a passphrase still count). Words are runs of
//   letters, so punctuation, numbering and quotes around them do not matter.
export function secretKind(text) {
  const s = String(text ?? '').trim();
  if (!s) return null;
  if (BYTES64.test(s)) return 'secret key bytes';
  const words = s.toLowerCase().split(/[^a-z]+/).filter(Boolean);
  if (words.length >= 12 && words.filter(w => WORDS.has(w)).length >= Math.ceil(words.length * 2 / 3)) return 'recovery phrase';
  const keys = s.replace(/[0-9A-Za-z]+/g, t => isBech32Address(t) ? ' ' : t); // addresses are not keys
  for (const t of keys.split(NON_B58)) {
    if (XPRV.test(t)) return 'extended private key';
    if (WIF.test(t)) return 'WIF private key';
    if (BIP38.test(t)) return 'encrypted private key';
    if (MINI.test(t)) return 'mini private key';
    if (SOL_SECRET.test(t) && !XPUB.test(t)) return 'Solana secret key';
  }
  const alnum = s.split(/[^0-9A-Za-z]+/).filter(Boolean);
  const hex = alnum.filter(t => HEX32.test(t));
  if (hex.some(t => t.startsWith('0x')) || (alnum.length === 1 && hex.length === 1)) return 'raw private key';
  return null;
}
