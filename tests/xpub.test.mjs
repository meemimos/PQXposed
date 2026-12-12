// Whole-wallet support: BIP-32/44/49/84 vectors, secret refusal, gap-limit scan and vendored file integrity.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { HDKey, bech32, bech32m } from '../vendor/hd.js';
import { wordlist } from '../vendor/bip39-english.js';
import { isBech32Address } from '../secrets.js';
import { parseExtendedKey, forType, describeDepth, deriveAddress, deriveRange, previewAddresses, gapScan, secretKind, SECRET_WARNING, GAP_LIMIT, MAX_ADDRESSES, MAX_RANGE, SCRIPT_TYPES } from '../xpub.js';
import * as api from '../api.js';
import { SOL_WALLET, SOL_PDA, BTC_P2WPKH, BTC_P2SH, ETH_EOA, reply, stats } from './_mock.mjs';

// BIP-32 test vector 1 (seed 000102030405060708090a0b0c0d0e0f).
const V1 = {
  xprv: 'xprv9s21ZrQH143K3QTDL4LXw2F7HEK3wJUD2nW2nRk4stbPy6cq3jPPqjiChkVvvNKmPGJxWUtg6LnF5kejMRNNU3TGtRBeJgk33yuGBxrMPHi',
  m0h: 'xpub68Gmy5EdvgibQVfPdqkBBCHxA5htiqg55crXYuXoQRKfDBFA1WEjWgP6LHhwBZeNK1VTsfTFUHCdrfp1bgwQ9xv5ski8PX9rL2dZXvgGDnw',
  m0h1: 'xpub6ASuArnXKPbfEwhqN6e3mwBcDTgzisQN1wXN9BJcM47sSikHjJf3UFHKkNAWbWMiGj7Wf5uMash7SyYq527Hqck2AxYysAA7xmALppuCkwQ',
  m0h12h2: 'xpub6FHa3pjLCk84BayeJxFW2SP4XRrFd1JYnxeLeU8EqN3vDfZmbqBqaGJAyiLjTAwm6ZLRQUMv1ZACTj37sR62cfN7fe5JnJ7dh8zL4fiyLHV',
  m0h12h2g: 'xpub6H1LXWLaKsWFhvm6RVpEL9P4KfRZSW7abD2ttkWP3SSQvnyA8FSVqNTEcYFgJS2UaFcxupHiYkro49S8yGasTvXEYBVPamhGW6cFJodrTHy',
};
// Account keys for the mnemonic "abandon x11 about" (BIP-84 spec vector; BIP-44 and BIP-49 same seed).
const XPUB = 'xpub6BosfCnifzxcFwrSzQiqu2DBVTshkCXacvNsWGYJVVhhawA7d4R5WSWGFNbi8Aw6ZRc1brxMyWMzG3DSSSSoekkudhUd9yLb6qx39T9nMdj';
const YPUB = 'ypub6Ww3ibxVfGzLrAH1PNcjyAWenMTbbAosGNB6VvmSEgytSER9azLDWCxoJwW7Ke7icmizBMXrzBx9979FfaHxHcrArf3zbeJJJUZPf663zsP';
const ZPUB = 'zpub6rFR7y4Q2AijBEqTUquhVz398htDFrtymD9xYYfG1m4wAcvPhXNfE3EfH1r1ADqtfSdVCToUG868RvUUkgDKf31mGDtKsAYz2oz2AGutZYs';
const YPRV = 'yprvAJRoQnrb37cx7TZsYTb4vkzuQhuGunBdUsi8xmMm5RA5Ein1uKtr4BG3QZiLqcGMQQv5JZCNDcTpoFpjSTJdsXLNg2rterJVq7QrpHUxFQt';
const ZPRV = 'zprvAdG4iTXWBoARxkkzNpNh8r6Qag3irQB8PzEMkAFeTRXxHpbF9z4QgEvBRmfvqWvGp42t42nvgGpNgYSJA9iefm1yYNZKEm7z6qUWCroSQnE';
const TPRV = 'tprv8ZgxMBicQKsPe5YMU9gHen4Ez3ApihUfykaqUorj9t6FDqy3nP6eoXiAo2ssvpAjoLroQxHqr3R5nE3a5dU3DHTjTgJDd7zrbniJr6nrCzd'; // BIP-49 spec
const TPUB = 'tpubDCxX2sYFS5bDkSe5GKKYHjBW7tgyN1R3UchpLJvdbf54ohxeGRtd8MbDUe1cguVHe4vnK68DsuD5MXjxi9EXx16rb9EnNsaF5KT99CinaJz';
const ZPUB_MULTI = 'Zpub739WFCnqb8H6bozqRWNgL4NwrVvUUDaa5UodTovoPXuLnoVJTvkwKA6b5ioUif4ntuhU53ob9LUdZ66F3uNGoX8S6gzjGa1yvYFtkDRknR2';
const SEED12 = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';
const SEED24 = 'legal winner thank year wave sausage worth useful legal winner thank year wave sausage worth useful legal winner thank year wave sausage worth title';

test('BIP-32 vector 1: public child derivation matches the spec', () => {
  assert.equal(HDKey.fromExtendedKey(V1.m0h).deriveChild(1).publicExtendedKey, V1.m0h1);
  assert.equal(HDKey.fromExtendedKey(V1.m0h12h2).deriveChild(1000000000).publicExtendedKey, V1.m0h12h2g);
  assert.equal(HDKey.fromExtendedKey(V1.xprv).derive("m/0'/1").publicExtendedKey, V1.m0h1);
});

test('BIP-84 zpub: first receiving and change addresses match the spec', () => {
  const w = parseExtendedKey(ZPUB);
  assert.equal(w.kind, 'zpub'); assert.equal(w.type, 'Native SegWit (P2WPKH)'); assert.equal(w.depth, 3);
  assert.equal(deriveAddress(w, 0, 0).address, 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu');
  assert.equal(deriveAddress(w, 0, 1).address, 'bc1qnjg0jd8228aq7egyzacy8cys3knf9xvrerkf9g');
  assert.equal(deriveAddress(w, 1, 0).address, 'bc1q8c6fshw2dlwun7ekn9qwf37cu2rn755upcp6el');
});

test('BIP-44 xpub derives legacy P2PKH and BIP-49 ypub derives P2SH-P2WPKH', () => {
  const x = parseExtendedKey(XPUB), y = parseExtendedKey(YPUB);
  assert.equal(x.type, 'Legacy (P2PKH)');
  assert.equal(deriveAddress(x, 0, 0).address, '1LqBGSKuX5yYUonjxT5qGfpUsXKYYWeabA');
  assert.equal(deriveAddress(x, 1, 0).address, '1J3J6EvPrv8q6AC3VCjWV45Uf3nssNMRtH');
  assert.equal(y.type, 'Wrapped SegWit (P2SH-P2WPKH)');
  assert.equal(deriveAddress(y, 0, 0).address, '37VucYSaXLCAsxYyAPfbSi9eh4iEcbShgf');
  assert.equal(deriveAddress(y, 1, 0).address, '34K56kSjgUCUSD8GTtuF7c9Zzwokbs6uZ7');
});

test('derived ranges and the offline preview stay within the 20-address cap', () => {
  const w = parseExtendedKey(ZPUB);
  const r = deriveRange(w, 0, 0, 3);
  assert.deepEqual(r.map(a => a.path), ['0/0', '0/1', '0/2']);
  assert.equal(r[1].address, deriveAddress(w, 0, 1).address);
  const p = previewAddresses(w);
  assert.equal(p.length, MAX_ADDRESSES);
  assert.equal(p.filter(a => a.chain === 0).length, 10);
  assert.equal(p.filter(a => a.chain === 1).length, 10);
  assert.equal(new Set(p.map(a => a.address)).size, 20);
});

test('private extended keys are refused with the warning, even with a broken checksum', () => {
  for (const k of [V1.xprv, YPRV, ZPRV, TPRV, V1.xprv.slice(0, -1) + 'x']) {
    assert.ok(secretKind(k), k);
    assert.throws(() => parseExtendedKey(k), e => e.secret === true && e.message === SECRET_WARNING, k);
  }
  assert.equal(secretKind(`my key is ${ZPRV} thanks`), 'extended private key');
});

test('WIF, BIP-38, mini, raw hex and Solana secret keys are refused', () => {
  const cases = {
    '5HueCGU8rMjxEXxiPuD5BDku4MkFqeZyd4dZ1jvhTVqvbTLvyTJ': 'WIF private key',
    KwDiBf89QgGbjEhKnhXJuH7LrciVrZi3qYjgd9M7rFU73sVHnoWn: 'WIF private key',
    '6PRVWUbkzzsbcVac2qwfssoUJAN1Xhrg6bNk8J7Nzm5H7kxEbn2Nh2ZoGg': 'encrypted private key',
    S6c56bnXQiBjk9mqSYE7ykVQ7NzrRy: 'mini private key',
    '0c28fca386c7a227600b2fe50b7cae11ec86d3bf1fbe471be89827e19d72aa1d': 'raw private key',
    '0x4c0883a69102937d6231471b5dbb6204fe5129617082792ae468d01a3f362318': 'raw private key',
    ['4'.repeat(88)]: 'Solana secret key',
    [`[${Array(64).fill(7).join(',')}]`]: 'secret key bytes',
  };
  for (const [k, kind] of Object.entries(cases)) {
    assert.equal(secretKind(k), kind, k);
    assert.throws(() => parseExtendedKey(k), e => e.secret === true, k);
  }
});

test('BIP-39 recovery phrases are refused before any parsing', () => {
  assert.equal(wordlist.length, 2048);
  const numbered = SEED12.split(' ').map((w, i) => `${i + 1}. ${w}`).join('\n');
  const typo = SEED12.replace('about', 'abuot');
  for (const s of [SEED12, SEED24, SEED12.toUpperCase(), numbered, typo, SEED12.replaceAll(' ', ', '), `${SEED24} extra`, SEED24.split(' ').slice(0, 18).join(' ')]) {
    assert.equal(secretKind(s), 'recovery phrase', s);
    assert.throws(() => parseExtendedKey(s), e => e.secret === true && e.message === SECRET_WARNING);
  }
});

test('public keys, addresses and plain text are not mistaken for secrets', () => {
  const ok = [XPUB, YPUB, ZPUB, TPUB, ZPUB_MULTI, V1.m0h, SOL_WALLET, SOL_PDA, BTC_P2WPKH, BTC_P2SH, ETH_EOA,
    '03678afdb0fe5548271967f1a67130b7105cd6a828e03909a67962e0ea1f61deb6',
    'bc1p5cyxnuxmeuwuvkwfem96lqzszd02n6xdcjrs20cac6yqjjwudpxqkedrcr',
    `${SOL_WALLET} ${BTC_P2WPKH} ${ETH_EOA}`,
    'the quick brown fox jumps over the lazy dog and runs far away',
    'abandon ability able about', ''];
  for (const s of ok) assert.equal(secretKind(s), null, s);
});

test('a public key is never refused while it is being typed, a private one is refused early', () => {
  for (const k of [XPUB, YPUB, ZPUB]) for (let i = 1; i <= k.length; i++) assert.equal(secretKind(k.slice(0, i)), null, k.slice(0, i));
  for (const k of [V1.xprv, YPRV, ZPRV]) for (let i = 8; i <= k.length; i++) assert.equal(secretKind(k.slice(0, i)), 'extended private key', k.slice(0, i));
});

test('testnet, multisig and malformed keys get a plain error, not a parse', () => {
  assert.throws(() => parseExtendedKey(TPUB), /testnet/);
  assert.throws(() => parseExtendedKey(ZPUB_MULTI), /Multisig/);
  assert.throws(() => parseExtendedKey('zpub123'), /Not an xpub/);
  assert.throws(() => parseExtendedKey(BTC_P2WPKH), /Not an xpub/);
  assert.throws(() => parseExtendedKey(ZPUB.slice(0, -1) + (ZPUB.endsWith('s') ? 't' : 's')), /not valid/);
  assert.throws(() => parseExtendedKey('xpub' + ZPUB.slice(4)), /not valid/); // zpub body with an xpub prefix
});

// ---------- script type: explicit, never inferred from the prefix alone ----------
// Independent vectors (python bip_utils, /workspace/pr41-vectors method): the BIP-84 account key for the
// "abandon ... about" mnemonic, re-encoded with other version bytes. Same public key, so the same
// four address sets (P2TR from bip_utils P2TRAddr), whatever the prefix says.
const B84_AS_XPUB = 'xpub6CatWdiZiodmUeTDp8LT5or8nmbKNcuyvz7WyksVFkKB4RHwCD3XyuvPEbvqAQY3rAPshWcMLoP2fMFMKHPJ4ZeZXYVUhLv1VMrjPC7PW6V';
const B84_AS_YPUB = 'ypub6XR9pJPUsVBFKweLeV85HtwdxjjmKEuUr6djm9mNdkh47X7ASsD6byaXFotRAKByFoWgSzCuoTjaYdrv2yoJroLAPtBuHFjVm5vNmhyNehE';
const B84_ADDRS = {
  'p2pkh': { r: ['1JaUQDVNRdhfNsVncGkXedaPSM5Gc54Hso', '1FGr5rndZHDypjwMWqudNrKtnPHhugFXVg'], c: '16fuuGhkywq9pB7BBxi3btQ3C3s4f4dz1N' },
  'p2sh-p2wpkh': { r: ['3GtVZYzsKF6Feikdjd4bDyPdAiyeHANY9b', '3F6eH8MTJeGUNvetRLt6RHFdA7oc8PH6r4'], c: '3EjM76QBfwkwVoPKaHvt1cMz2NXYfQoKUE' },
  'p2wpkh': { r: ['bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu', 'bc1qnjg0jd8228aq7egyzacy8cys3knf9xvrerkf9g'], c: 'bc1q8c6fshw2dlwun7ekn9qwf37cu2rn755upcp6el' },
  'p2tr': { r: ['bc1p8knh0enfv47gmpuf66528zd4jtkgjq4sv5w5l2gqwgk8exu2ynns9g8c9m', 'bc1pyacup9uskxpar8z2sjpg9gmukx9k4tm7mkrr56yhzw78y48vu2msq4xugp'], c: 'bc1pvccnny70dq8hhdu8qen0vkcenwlhxfqvgpzuqh792lhlycj3kzusrap9dt' },
};

test('a plain xpub does not claim a script type: it previews every type, clearly labelled', () => {
  const w = parseExtendedKey(B84_AS_XPUB);
  assert.deepEqual(w.scriptTypes, ['p2pkh', 'p2sh-p2wpkh', 'p2wpkh', 'p2tr']);
  assert.equal(w.assumed, true);
  for (const t of w.scriptTypes) {
    const wt = forType(w, t);
    assert.equal(wt.type, SCRIPT_TYPES[t].label);
    assert.deepEqual(previewAddresses(wt).slice(0, 2).map(a => a.address), B84_ADDRS[t].r, t);
    assert.equal(deriveAddress(wt, 1, 0).address, B84_ADDRS[t].c, t);
    assert.ok(previewAddresses(wt).every(a => a.scriptType === t));
  }
  // The real BIP-84 wallet is among the previewed sets, not hidden behind the legacy guess.
  assert.equal(deriveAddress(forType(w, 'p2wpkh'), 0, 0).address, 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu');
});

test('ypub and zpub default to their conventional type, and any type can be chosen explicitly', () => {
  assert.deepEqual([YPUB, ZPUB].map(k => parseExtendedKey(k).scriptTypes), [['p2sh-p2wpkh'], ['p2wpkh']]);
  assert.equal(parseExtendedKey(B84_AS_YPUB).scriptType, 'p2sh-p2wpkh');
  assert.equal(parseExtendedKey(B84_AS_YPUB).assumed, true);
  const chosen = parseExtendedKey(B84_AS_YPUB, 'p2wpkh');
  assert.equal(chosen.assumed, false);
  assert.deepEqual(chosen.scriptTypes, ['p2wpkh']);
  assert.equal(deriveAddress(chosen, 0, 0).address, B84_ADDRS.p2wpkh.r[0]);
  assert.deepEqual(parseExtendedKey(ZPUB, 'all').scriptTypes, ['p2pkh', 'p2sh-p2wpkh', 'p2wpkh', 'p2tr']);
  assert.deepEqual(parseExtendedKey(B84_AS_XPUB, 'p2wpkh').scriptTypes, ['p2wpkh']);
  assert.throws(() => parseExtendedKey(ZPUB, 'p2wsh'), /Unknown address type/);
  assert.throws(() => parseExtendedKey(ZPUB, '__proto__'), /Unknown address type/);
});

test('gapScan covers every script type of a wallet whose type is only assumed', async () => {
  const w = parseExtendedKey(B84_AS_XPUB);
  const bip84 = forType(w, 'p2wpkh');
  mockExplorer(new Set([deriveAddress(bip84, 0, 0).address, deriveAddress(bip84, 1, 3).address]));
  const res = await gapScan(w, isUsed);
  assert.deepEqual(res.used.map(a => [a.scriptType, a.path]), [['p2wpkh', '0/0'], ['p2wpkh', '1/3']]);
  assert.equal(res.checked, 40 + 40 + 40 + (21 + 24)); // empty types: 20 + 20 each; BIP-84: receiving 0 used then 20 unused, change 3 used then 20 unused
  // an explicit single type scans only that type
  const one = await gapScan(parseExtendedKey(B84_AS_XPUB, 'p2pkh'), isUsed);
  assert.deepEqual(one, { used: [], checked: 40, capped: false });
});

// ---------- Taproot (BIP-86) ----------
// BIP-86 spec vector (mnemonic "abandon ... about", m/86'/0'/0'), plus bip_utils vectors in fix41-vectors/cmp3.mjs.
const BIP86_XPUB = 'xpub6BgBgsespWvERF3LHQu6CnqdvfEvtMcQjYrcRzx53QJjSxarj2afYWcLteoGVky7D3UKDP9QyrLprQ3VCECoY49yfdDEHGCtMMj92pReUsQ';

test('BIP-86 spec vector: Taproot receiving and change addresses match', () => {
  const w = parseExtendedKey(BIP86_XPUB, 'p2tr');
  assert.equal(w.type, 'Taproot (P2TR, BIP-86)'); assert.deepEqual(w.scriptTypes, ['p2tr']); assert.equal(w.assumed, false);
  assert.equal(deriveAddress(w, 0, 0).address, 'bc1p5cyxnuxmeuwuvkwfem96lqzszd02n6xdcjrs20cac6yqjjwudpxqkedrcr');
  assert.equal(deriveAddress(w, 0, 1).address, 'bc1p4qhjn9zdvkux4e44uhx8tc55attvtyu358kutcqkudyccelu0was9fqzwh');
  assert.equal(deriveAddress(w, 1, 0).address, 'bc1p3qkhfews2uk44qtvauqyr2ttdsw7svhkl9nkm9s9c3x4ax5h60wqwruhk7');
  assert.deepEqual(describeDepth(w), { depth: 3, path: "m/86'/0'/0'", warning: null });
  assert.ok(previewAddresses(w).every(a => a.scriptType === 'p2tr' && a.address.startsWith('bc1p') && a.address.length === 62));
});

test('Taproot is in the "all" set and in the xpub preview, and can be chosen for a zpub or ypub key', () => {
  assert.ok(parseExtendedKey(BIP86_XPUB).scriptTypes.includes('p2tr'));
  assert.ok(parseExtendedKey(YPUB, 'all').scriptTypes.includes('p2tr'));
  assert.deepEqual(parseExtendedKey(ZPUB, 'p2tr').scriptTypes, ['p2tr']);
  assert.deepEqual(parseExtendedKey(ZPUB).scriptTypes, ['p2wpkh']); // still conventional by default
});

test('gapScan finds a used Taproot address when the wallet type is only assumed', async () => {
  const w = parseExtendedKey(BIP86_XPUB);
  mockExplorer(new Set(['bc1p4qhjn9zdvkux4e44uhx8tc55attvtyu358kutcqkudyccelu0was9fqzwh']));
  const res = await gapScan(w, isUsed);
  assert.deepEqual(res.used.map(a => [a.scriptType, a.path]), [['p2tr', '0/1']]);
});

// ---------- depth ----------
const DEPTH_KEYS = { // bip_utils, "abandon ... about"
  master: 'xpub661MyMwAqRbcFkPHucMnrGNzDwb6teAX1RbKQmqtEF8kK3Z7LZ59qafCjB9eCRLiTVG3uxBxgKvRgbubRhqSKXnGGb1aoaqLrpMBDrVxga8',
  electrum: 'xpub68jrRzQopSUQm76hJ6TNtiJMJfhj38u1X12xCzExrw388hcN443UVnYpswdUkV7vPJ3KayiCdp3Q5E23s4wvkucohVTh7eSstJdBFyn2DMx',
  chain: 'xpub6ELHKXNimKbxMCytPh7EdC2QXx46T9qLDJWGnTraz1H9kMMFdcduoU69wh9cxP12wDxqAAfbaESWGYt5rREsX1J8iR2TEunvzvddduAPYcY',
  address: 'xpub6Fbrwk4KhC8qnFVXTcR3wRsqiTGkedcSSZKyTqKaxXjFN6rZv3UJYZ4mQtjNYY3gCa181iCHSBWyWst2PFiXBKgLpFVSdcyLbHyAahin8pd',
};

test('depth and assumed path are reported; account keys are quiet', () => {
  assert.deepEqual(describeDepth(parseExtendedKey(XPUB)), { depth: 3, path: "m/44'/0'/0'", warning: null });
  assert.deepEqual(describeDepth(parseExtendedKey(YPUB)), { depth: 3, path: "m/49'/0'/0'", warning: null });
  assert.deepEqual(describeDepth(parseExtendedKey(ZPUB)), { depth: 3, path: "m/84'/0'/0'", warning: null });
  assert.equal(describeDepth(parseExtendedKey(ZPUB), 'p2pkh').path, "m/44'/0'/0'");
});

test('depth 0 and 1 (Electrum) are valid and derive 0/i and 1/i directly', () => {
  const m = parseExtendedKey(DEPTH_KEYS.master), e = parseExtendedKey(DEPTH_KEYS.electrum);
  assert.deepEqual(describeDepth(m), { depth: 0, path: 'm', warning: null });
  assert.deepEqual(describeDepth(e), { depth: 1, path: "m/0'", warning: null });
  // bip_utils: master 0/0 and Electrum m/0'/0/0 and m/0'/1/0
  assert.equal(deriveAddress(forType(m, 'p2wpkh'), 0, 0).address, 'bc1qrh98qvlnec9k9au5auntfj3y2tmmw9w0353lqd');
  assert.equal(deriveAddress(forType(m, 'p2pkh'), 1, 0).address, '17aJR6juqmcwnNMYLTE8SMf2ptTySCxHrV');
  assert.equal(deriveAddress(forType(e, 'p2wpkh'), 0, 0).address, 'bc1qgv52mt89gpev6p56huggl970sppqkgftxakv7f');
  assert.equal(deriveAddress(forType(e, 'p2pkh'), 1, 0).address, '1MseVFBWLkbPeGMpkAsahBujinBq3QjGo4');
});

test('depth 4 and 5 keys warn that their addresses belong to no wallet', () => {
  for (const [k, depth] of [[DEPTH_KEYS.chain, 4], [DEPTH_KEYS.address, 5]]) {
    const d = describeDepth(parseExtendedKey(k));
    assert.equal(d.depth, depth); assert.equal(d.path, null);
    assert.match(d.warning, new RegExp(`depth ${depth}.*belong to no wallet`));
  }
});

test('depth 2 and non-hardened depth 3 keys warn that the path is not a standard account', () => {
  const node = HDKey.fromExtendedKey(XPUB);
  const mk = (depth, index) => { // a real extended key with the given depth and child number, same key material
    const k = new HDKey({ versions: { private: 0, public: 0x0488b21e }, depth, index, parentFingerprint: 1, chainCode: node.chainCode, publicKey: node.publicKey });
    return parseExtendedKey(k.publicExtendedKey);
  };
  assert.equal(describeDepth(mk(3, 0x80000000)).warning, null);
  for (const [depth, index] of [[3, 0], [2, 0x80000000], [2, 5]]) assert.match(describeDepth(mk(depth, index)).warning, /not a standard account key/, `${depth}/${index}`);
  assert.equal(describeDepth(mk(3, 0)).path, null);
});

// ---------- caps ----------
test('deriveRange and deriveAddress refuse out-of-range requests', () => {
  const w = parseExtendedKey(ZPUB);
  assert.equal(deriveRange(w, 0, 0, MAX_RANGE).length, MAX_RANGE);
  for (const n of [MAX_RANGE + 1, 1e9, -1, 1.5, NaN]) assert.throws(() => deriveRange(w, 0, 0, n), RangeError, String(n));
  for (const c of [2, -1, '0', undefined]) { assert.throws(() => deriveAddress(w, c, 0), RangeError); assert.throws(() => deriveRange(w, c, 0, 1), RangeError); }
});

test('gapScan reaches the change chain even when the receiving chain is over the cap', async () => {
  const w = parseExtendedKey(ZPUB);
  const set = new Set(deriveRange(w, 0, 0, 30).map(a => a.address));
  set.add(deriveAddress(w, 1, 0).address); set.add(deriveAddress(w, 1, 1).address);
  mockExplorer(set);
  const res = await gapScan(w, isUsed);
  assert.equal(res.capped, true);
  assert.equal(res.used.length, MAX_ADDRESSES);
  assert.equal(res.checked, (30 + 20) + (2 + 20)); // both chains are scanned to their own gap
  assert.deepEqual(res.used.filter(a => a.chain === 1).map(a => a.path), ['1/0', '1/1']); // change is not crowded out
  assert.equal(res.used.filter(a => a.chain === 0).length, 18);
});

// ---------- secrets wrapped in other text ----------
const WRAPPED_XPRV = V1.xprv, WRAPPED_ZPRV = ZPRV;
const WIF_MAIN = 'KwDiBf89QgGbjEhKnhXJuH7LrciVrZi3qYjgd9M7rFU73sVHnoWn';
const WORDS12 = SEED12.split(' ');

test('extended private keys inside descriptors, origins, key=value, JSON and brackets are refused', () => {
  const wrapped = [
    `wpkh(${WRAPPED_XPRV}/84h/0h/0h/0/*)`,
    `[d34db33f/84h/0h/0h]${WRAPPED_ZPRV}/0/*`,
    `wpkh([d34db33f/84h/0h/0h]${WRAPPED_ZPRV}/0/*)#8fhd9pwu`,
    `key=${WRAPPED_XPRV}`, `xprv:${WRAPPED_XPRV}`, `[${WRAPPED_XPRV}]`, `${WRAPPED_XPRV}.`, `"${WRAPPED_XPRV}",`,
    `{"desc":"wpkh(${WRAPPED_ZPRV}/0/*)#abcd1234","active":true,"internal":false}`,
    // Bitcoin Core listdescriptors true
    JSON.stringify({ wallet_name: 'w', descriptors: [{ desc: `wpkh([d34db33f/84h/0h/0h]${WRAPPED_ZPRV}/0/*)#8fhd9pwu`, timestamp: 1, active: true, internal: false, range: [0, 999], next: 0 }] }, null, 2),
  ];
  for (const t of wrapped) {
    assert.equal(secretKind(t), 'extended private key', t);
    assert.throws(() => parseExtendedKey(t), e => e.secret === true, t);
  }
});

test('WIF keys inside descriptors and other text are refused', () => {
  for (const t of [`wpkh(${WIF_MAIN})`, `pkh(${WIF_MAIN})#checksum`, `[d34db33f/0h]${WIF_MAIN}`, `privkey=${WIF_MAIN};`, `{"wif":"${WIF_MAIN}"}`, `<${WIF_MAIN}>`]) {
    assert.equal(secretKind(t), 'WIF private key', t);
  }
});

test('recovery phrases with punctuation, quotes, brackets, JSON or numbering are refused', () => {
  const forms = [
    `${SEED12}.`, WORDS12.map(w => `${w},`).join(' '), WORDS12.join('; '), WORDS12.join('-'), WORDS12.join('_'), WORDS12.join('\t'),
    WORDS12.map(w => `"${w}"`).join(', '), JSON.stringify(WORDS12), `(${SEED12})`, `[${SEED12}]`, `{"mnemonic": "${SEED12}"}`,
    `mnemonic: ${SEED12}`, WORDS12.map((w, i) => `${i + 1}) ${w}`).join('\n'), WORDS12.map((w, i) => `${i + 1}-${w}`).join(' '),
    WORDS12.map((w, i) => `${String(i + 1).padStart(2, '0')} ${w}`).join(' '), WORDS12.join('\u200b '), WORDS12.join('\u00a0'),
    SEED12[0].toUpperCase() + SEED12.slice(1) + '!', `'${SEED12}'`,
  ];
  for (const t of forms) assert.equal(secretKind(t), 'recovery phrase', JSON.stringify(t));
});

test('a 64-hex transaction id in a list is not a private key, but bare or 0x hex still is', () => {
  const txid = '4a5e1e4baab89f3a32518a88c31bc87f618f76673e2cc77ab2127b7afdeda33b';
  assert.equal(secretKind(`${BTC_P2WPKH}\n${txid}\n${ETH_EOA}`), null);
  assert.equal(secretKind(`txid ${txid}`), null);
  assert.equal(secretKind(`${BTC_P2WPKH}\n0x${txid}`), 'raw private key');
  assert.equal(secretKind(txid), 'raw private key'); // alone it could be a key, so refuse it
  assert.equal(secretKind(`"${txid}"`), 'raw private key');
});

test('wrapping does not make public keys or ordinary text look secret', () => {
  for (const t of [`wpkh(${ZPUB}/0/*)`, `[d34db33f/84h/0h/0h]${ZPUB}/0/*`, `key=${XPUB}`, `{"xpub":"${XPUB}"}`, `${XPUB}.`,
    `wpkh(${ZPUB}/0/*)#8fhd9pwu`, 'the transaction was sent on tuesday and confirmed after two blocks, then spent again later today']) assert.equal(secretKind(t), null, t);
});

// ---------- bech32 and bech32m addresses are not keys ----------
// Real addresses the pre-fix guard refused as a "WIF private key": a 0 or l in the address cuts it into
// pieces and one piece looks like a WIF. Found by brute force over sha256("pqx-bech32-" + i) x-only keys;
// about 1 in 1,200 random Taproot and P2WSH addresses do this.
const TRIGGER_P2TR = ['bc1plsds3l9ut7k68k8ruvxjvy2nr83exqahv76cdetkswv42hmdgnxqauxrjx', 'bc1p2whzajl929x7dphqny52nw6eevwdy5kgeapnf2ujr6wa4x7kmfjq85y6yk', 'bc1pgkvll0c562wq3ugzcuktzpwja99gf4w8f7nqvzs275jhcrmhffmqcn4mz9'];
const TRIGGER_P2WSH = ['bc1qlsds3l9ut7k68k8ruvxjvy2nr83exqahv76cdetkswv42hmdgnxqhtx226', 'bc1qv05z9q8xegyje87q8f6w3gxtrv2u4nsdpgg8sr7yt6hxydmqqecs8l34lr'];

test('valid bech32 and bech32m addresses are never mistaken for private keys', () => {
  for (const a of [...TRIGGER_P2TR, ...TRIGGER_P2WSH]) {
    assert.ok(isBech32Address(a), a);
    for (const s of [a, a.toUpperCase(), `${a}\n${BTC_P2WPKH}`, `address: ${a},`, `addr(${a})`, `{"address":"${a}"}`]) assert.equal(secretKind(s), null, s);
  }
});

test('the bech32 skip needs a valid checksum, so it hides no secret', () => {
  const a = TRIGGER_P2TR[0], bad = a.slice(0, -1) + (a.endsWith('x') ? 'y' : 'x');
  assert.ok(isBech32Address(a) && !isBech32Address(bad));
  assert.equal(secretKind(bad), 'WIF private key'); // same lookalike piece, checksum broken: still refused
  const wif = 'KwDiBf89QgGbjEhKnhXJuH7LrciVrZi3qYjgd9M7rFU73sVHnoWn';
  for (const s of [`${a} ${wif}`, `${wif},${a}`]) assert.equal(secretKind(s), 'WIF private key', s);
  assert.ok(!isBech32Address('bc1qshort') && !isBech32Address(BTC_P2SH) && !isBech32Address(ETH_EOA) && !isBech32Address(a.slice(0, 10) + a.slice(10).toUpperCase()));
});

test('random Taproot, P2WSH and P2WPKH addresses are never refused, across a wide sample', () => {
  for (let i = 0; i < 4000; i++) {
    const p = createHash('sha256').update('sample-' + i).digest();
    for (const a of [bech32m.encode('bc', [1, ...bech32m.toWords(p)]), bech32.encode('bc', [0, ...bech32.toWords(p)]), bech32.encode('bc', [0, ...bech32.toWords(p.slice(0, 20))])])
      assert.equal(secretKind(a), null, a);
  }
});

// ---------- gap-limit scan against a mocked explorer ----------
let real;
afterEach(() => { if (real) { globalThis.fetch = real; real = null; } });
function mockExplorer(usedSet) {
  const calls = [];
  real = globalThis.fetch;
  globalThis.fetch = async url => {
    url = String(url); calls.push(url);
    const a = url.match(/\/address\/([^/]+)$/)?.[1];
    return reply(usedSet.has(a) ? stats(1000, 0, 0, 1) : stats(0, 0, 0, 0));
  };
  return calls;
}
const isUsed = async a => (await api.btc(a)).used;

test('gap-limit scan finds used addresses and stops after 20 unused in a row', async () => {
  const w = parseExtendedKey(ZPUB);
  const r = i => deriveAddress(w, 0, i).address, c = i => deriveAddress(w, 1, i).address;
  // Receiving 0, 1, 5 and 24 are used (24 is inside the gap after 5); 46 is beyond the gap after 24.
  const calls = mockExplorer(new Set([r(0), r(1), r(5), r(24), r(46), c(0)]));
  const res = await gapScan(w, isUsed);
  assert.equal(GAP_LIMIT, 20);
  assert.deepEqual(res.used.map(a => a.path), ['0/0', '0/1', '0/5', '0/24', '1/0']);
  assert.equal(res.checked, 45 + 21);
  assert.equal(res.capped, false);
  assert.equal(calls.length, res.checked);
  assert.ok(calls.every(u => !/[xyz]pub/.test(u)), 'the extended key itself is never sent');
});

test('gap-limit scan keeps the 20-address cap', async () => {
  const w = parseExtendedKey(XPUB);
  mockExplorer(new Set(deriveRange(w, 0, 0, 40).map(a => a.address)));
  const res = await gapScan(w, isUsed);
  assert.equal(res.used.length, MAX_ADDRESSES);
  assert.equal(res.capped, true);
  assert.equal(res.used.at(-1).path, '0/19');
});

test('an empty wallet checks 20 receiving and 20 change addresses and finds none', async () => {
  const w = parseExtendedKey(YPUB);
  const calls = mockExplorer(new Set());
  const res = await gapScan(w, isUsed);
  assert.deepEqual(res, { used: [], checked: 40, capped: false });
  assert.equal(calls.length, 40);
});

test('vendored files match the sha256 recorded in vendor/NOTICE.md', () => {
  const notice = readFileSync(new URL('../vendor/NOTICE.md', import.meta.url), 'utf8');
  const rows = [...notice.matchAll(/^\| `([\w.-]+\.js)` \|.*\| `([0-9a-f]{64})` \|$/gm)];
  assert.equal(rows.length, 2);
  for (const [, f, sum] of rows) {
    const got = createHash('sha256').update(readFileSync(new URL(`../vendor/${f}`, import.meta.url))).digest('hex');
    assert.equal(got, sum, f);
  }
});

test('vendored code has no eval and loads nothing remote', () => {
  for (const f of ['hd.js', 'bip39-english.js']) {
    const src = readFileSync(new URL(`../vendor/${f}`, import.meta.url), 'utf8');
    assert.ok(!/\beval\s*\(|new Function\s*\(/.test(src), f);
    assert.ok(!/^\s*import\s/m.test(src) && !/\bfetch\s*\(|XMLHttpRequest|importScripts/.test(src), f);
  }
});
