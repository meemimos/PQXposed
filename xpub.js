// Whole-wallet support: derive a wallet's addresses from an extended public key (xpub, ypub, zpub).
// Runs locally with the vendored libraries in /vendor. Nothing is stored, logged or sent.
// Private keys and recovery words are refused before any parsing happens (see secretKind).
import { HDKey, sha256, ripemd160, schnorr, bech32, bech32m, createBase58check } from './vendor/hd.js';
import { secretKind, SECRET_WARNING } from './secrets.js';

export { secretKind, SECRET_WARNING };
export const GAP_LIMIT = 20; // BIP-44 standard gap limit
export const MAX_ADDRESSES = 20; // same cap as the portfolio scan

const b58c = createBase58check(sha256);

// Address (script) types for single-signature wallets. An extended public key's version bytes only say
// "mainnet public key"; they do not prove which of these a wallet uses, so the type is always explicit.
export const SCRIPT_TYPES = {
  'p2pkh': { label: 'Legacy (P2PKH)', short: 'P2PKH', purpose: 44 },
  'p2sh-p2wpkh': { label: 'Wrapped SegWit (P2SH-P2WPKH)', short: 'P2SH-P2WPKH', purpose: 49 },
  'p2wpkh': { label: 'Native SegWit (P2WPKH)', short: 'P2WPKH', purpose: 84 },
  'p2tr': { label: 'Taproot (P2TR, BIP-86)', short: 'P2TR', purpose: 86 },
};
const TYPE_IDS = Object.keys(SCRIPT_TYPES);

// Mainnet public versions (BIP-32, SLIP-132) and the script type the prefix conventionally means.
// Only a default: some wallets export segwit accounts with the xpub version.
export const KINDS = {
  xpub: { version: 0x0488b21e, scriptType: 'p2pkh' },
  ypub: { version: 0x049d7cb2, scriptType: 'p2sh-p2wpkh' },
  zpub: { version: 0x04b24746, scriptType: 'p2wpkh' },
};

const HARDENED = 0x80000000;
export const MAX_RANGE = 100; // most addresses deriveRange will return in one call

// Parse an extended public key. Throws on secrets, testnet, multisig and bad input.
// scriptType: one of SCRIPT_TYPES, 'all' for every type, or empty to default from the prefix.
// An xpub with no choice previews every type (including Taproot), because it does not say which one the wallet uses.
export function parseExtendedKey(text, scriptType = '') {
  const s = String(text ?? '').trim();
  if (secretKind(s)) throw Object.assign(new Error(SECRET_WARNING), { secret: true });
  const prefix = s.slice(0, 4);
  if (/^[tuv]pub$/.test(prefix)) throw new Error('This is a testnet key. PQXposed only checks mainnet wallets.');
  if (/^[YZ]pub$/.test(prefix)) throw new Error('Multisig extended keys (Ypub, Zpub) are not supported yet.');
  const kind = Object.hasOwn(KINDS, prefix) ? prefix : null;
  if (!kind || !/^[1-9A-HJ-NP-Za-km-z]{100,120}$/.test(s)) throw new Error('Not an xpub, ypub or zpub.');
  if (scriptType && scriptType !== 'all' && !Object.hasOwn(SCRIPT_TYPES, scriptType)) throw new Error('Unknown address type.');
  let key;
  try { key = HDKey.fromExtendedKey(s, { private: 0, public: KINDS[kind].version }); }
  catch { throw new Error(`That ${kind} is not valid. Check it was copied in full.`); }
  if (key.privateKey) throw Object.assign(new Error(SECRET_WARNING), { secret: true });
  const assumed = !scriptType; // the type is only a guess from the prefix
  const chosen = scriptType && scriptType !== 'all' ? scriptType : KINDS[kind].scriptType;
  const scriptTypes = scriptType === 'all' || (assumed && kind === 'xpub') ? [...TYPE_IDS] : [chosen];
  return { kind, scriptType: chosen, type: SCRIPT_TYPES[chosen].label, scriptTypes, assumed, depth: key.depth, index: key.index, key };
}

// The same key viewed as one explicit script type.
export const forType = (wallet, scriptType) => {
  if (!Object.hasOwn(SCRIPT_TYPES, scriptType)) throw new Error('Unknown address type.');
  return { ...wallet, scriptType, type: SCRIPT_TYPES[scriptType].label, scriptTypes: [scriptType], assumed: false };
};

// Where the key sits in the tree and what that means for the addresses below it. The path is an
// assumption (a key does not record it): BIP-44/49/84 account keys are m/purpose'/0'/account'.
// Depth 0 (master) and 1 (Electrum m/0') are valid; deeper than 3 is an address-level or change-level key.
export function describeDepth(wallet, scriptType = wallet.scriptType) {
  const { depth, index } = wallet, hard = index >= HARDENED, n = hard ? index - HARDENED : index;
  let path = null, warning = null;
  if (depth === 0) path = 'm';
  else if (depth === 1) path = `m/${n}${hard ? "'" : ''}`;
  else if (depth === 3 && hard) path = `m/${SCRIPT_TYPES[scriptType].purpose}'/0'/${n}'`;
  if (depth >= 4) warning = `This key is at depth ${depth}, an address-level or change-level key. Addresses derived below it belong to no wallet. Use the account key (depth 3) instead.`;
  else if (depth === 2 || (depth === 3 && !hard)) warning = `This key is at depth ${depth}, which is not a standard account key (m/44', m/49' or m/84' / 0' / account'). The addresses shown may not belong to your wallet.`;
  return { depth, path, warning };
}

const hash160 = b => ripemd160(sha256(b));
const toBig = b => BigInt('0x' + Array.from(b, x => x.toString(16).padStart(2, '0')).join(''));
// BIP-86 output key: the x-only account key, tweaked with the tagged hash of itself (BIP-341, no script tree).
function taprootKey(pub) {
  const { Point, utils } = schnorr, x = pub.slice(1);
  const t = toBig(utils.taggedHash('TapTweak', x));
  return utils.pointToBytes(utils.lift_x(toBig(x)).add(Point.BASE.multiply(t)));
}
// Address for a compressed public key in the given script type.
export function addressOf(scriptType, pub) {
  if (scriptType === 'p2tr') return bech32m.encode('bc', [1, ...bech32m.toWords(taprootKey(pub))]);
  const h = hash160(pub);
  if (scriptType === 'p2pkh') return b58c.encode(Uint8Array.of(0x00, ...h));
  if (scriptType === 'p2sh-p2wpkh') return b58c.encode(Uint8Array.of(0x05, ...hash160(Uint8Array.of(0x00, 0x14, ...h))));
  if (scriptType === 'p2wpkh') return bech32.encode('bc', [0, ...bech32.toWords(h)]);
  throw new Error('Unknown address type');
}

const chainNode = (wallet, chain) => {
  if (chain !== 0 && chain !== 1) throw new RangeError('chain must be 0 (receiving) or 1 (change)');
  return wallet.key.deriveChild(chain);
};
const entry = (wallet, c, chain, index) =>
  ({ path: `${chain}/${index}`, chain, index, scriptType: wallet.scriptType, address: addressOf(wallet.scriptType, c.deriveChild(index).publicKey) });

// chain 0 = receiving, 1 = change. Paths are relative to the account key. Uses wallet.scriptType.
export function deriveAddress(wallet, chain, index) { return entry(wallet, chainNode(wallet, chain), chain, index); }
export function deriveRange(wallet, chain, from, count) {
  if (!Number.isInteger(count) || count < 0 || count > MAX_RANGE) throw new RangeError(`count must be 0 to ${MAX_RANGE}`);
  const c = chainNode(wallet, chain), out = [];
  for (let i = from; i < from + count; i++) out.push(entry(wallet, c, chain, i));
  return out;
}

// Gap-limit scan over every script type the wallet may use (wallet.scriptTypes), receiving then change
// chain, asking isUsed(address) for each and stopping a chain after `gap` unused addresses in a row.
// Both chains and all types are always scanned; `cap` only limits how many used addresses are returned
// (lowest index first, so no chain is crowded out) and `capped` says some were dropped. isUsed is
// injected, so the caller decides how (and whether) to look addresses up.
export async function gapScan(wallet, isUsed, { gap = GAP_LIMIT, cap = MAX_ADDRESSES, maxIndex = 1000 } = {}) {
  const found = [];
  let checked = 0;
  for (const t of wallet.scriptTypes) {
    const w = forType(wallet, t);
    for (const chain of [0, 1]) {
      const c = chainNode(w, chain);
      for (let i = 0, miss = 0; miss < gap && i < maxIndex; i++) {
        const a = entry(w, c, chain, i);
        checked++;
        if (await isUsed(a.address)) { miss = 0; found.push(a); } else miss++;
      }
    }
  }
  const byIndex = (a, b) => a.index - b.index || a.chain - b.chain || TYPE_IDS.indexOf(a.scriptType) - TYPE_IDS.indexOf(b.scriptType);
  const used = found.sort(byIndex).slice(0, cap).sort((a, b) => TYPE_IDS.indexOf(a.scriptType) - TYPE_IDS.indexOf(b.scriptType) || a.chain - b.chain || a.index - b.index);
  return { used, checked, capped: found.length > cap };
}

// Offline preview: the first receiving and change addresses, within the 20-address cap.
export function previewAddresses(wallet, cap = MAX_ADDRESSES) {
  const half = Math.floor(cap / 2);
  return [...deriveRange(wallet, 0, 0, cap - half), ...deriveRange(wallet, 1, 0, half)];
}
