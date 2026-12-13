// Test vectors for offline address classification in core.js.
// Run with: node tests/core.test.mjs
import { classify } from '../core.js';

const VECTORS = [
  {
    name: 'BTC P2PK (compressed genesis public key)',
    input: '03678afdb0fe5548271967f1a67130b7105cd6a828e03909a67962e0ea1f61deb6',
    chain: 'BTC',
    type: 'Raw public key (P2PK)',
    st: 'hot',
  },
  {
    name: 'BTC P2PKH (genesis block address)',
    input: '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa',
    chain: 'BTC',
    type: 'Legacy (P2PKH)',
    st: 'cond',
  },
  {
    name: 'BTC P2SH (Binance cold wallet)',
    input: '34xp4vRoCGJym3xR7yCVPFHoCNxv4Twseo',
    chain: 'BTC',
    type: 'Script hash (P2SH)',
    st: 'cond',
  },
  {
    name: 'BTC P2WPKH (Robinhood cold wallet)',
    input: 'bc1ql49ydapnjafl5t2cp9zqpjwe6pdgmxy98859v2',
    chain: 'BTC',
    type: 'Native SegWit (P2WPKH)',
    st: 'cond',
  },
  {
    name: 'BTC P2WSH (Bitfinex cold wallet)',
    input: 'bc1qgdjqv0av3q56jvd82tkdjpy7gdp9ut8tlqmgrpmv24sq90ecnvqqjwvw97',
    chain: 'BTC',
    type: 'SegWit script (P2WSH)',
    st: 'cond',
  },
  {
    name: 'BTC Taproot P2TR (BIP-86 test vector)',
    input: 'bc1p5cyxnuxmeuwuvkwfem96lqzszd02n6xdcjrs20cac6yqjjwudpxqkedrcr',
    chain: 'BTC',
    type: 'Taproot (P2TR)',
    st: 'hot',
    kind: 'taproot',
  },
  {
    name: 'ETH EOA (vitalik.eth)',
    input: '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045',
    chain: 'ETH',
    type: 'Externally owned account or contract',
    st: 'cond',
  },
  {
    name: 'SOL wallet on curve (Binance hot wallet)',
    input: '5tzFkiKscXHK5ZXCGbXZxdw7gTjjD1mBwuoFbhUvuAi9',
    chain: 'SOL',
    type: 'Ed25519 wallet (on curve)',
    st: 'hot',
  },
  {
    name: 'SOL PDA off curve',
    input: '6Xichf7e3g1Qe7DUh5bV6SNgnz3GHj4vqqrVBSq2phoy',
    chain: 'SOL',
    type: 'Program-derived address (off curve)',
    st: 'safe',
  },
  {
    name: 'BTC testnet P2WPKH (BIP-173 vector)',
    input: 'tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx',
    expectTestnet: true,
  },
  {
    name: 'BTC testnet P2WSH (BIP-173 vector)',
    input: 'tb1qrp33g0q5c5txsp9arysrx4k6zdkfs4nce4xj0gdcccefvpysxf3q0sl5k7',
    expectTestnet: true,
  },
  {
    name: 'BTC testnet P2TR (BIP-350 vector)',
    input: 'tb1pqqqqp399et2xygdj5xreqhjjvcmzhxw4aywxecjdzew6hylgvsesf3hn0c',
    expectTestnet: true,
  },
  {
    name: 'BTC testnet P2PKH (version 0x6f, m...)',
    input: 'mipcBbFg9gMiCh81Kj8tqqdgoZub1ZJRfn',
    expectTestnet: true,
  },
  {
    name: 'BTC testnet P2PKH (version 0x6f, n...)',
    input: 'n4rZHAPGXCu8bYchjzJhK3V7VVreascJxe',
    expectTestnet: true,
  },
  {
    name: 'BTC testnet P2SH (version 0xc4, 2...)',
    input: '2MzQwSSnBHWHqSAqtTVQ6v47XtaisrJa1Vc',
    expectTestnet: true,
  },
  {
    name: 'BTC P2WPKH upper case (BIP-173 vector, mainnet control)',
    input: 'BC1QW508D6QEJXTDG4Y5R3ZARVARY0C5XW7KV8F3T4',
    chain: 'BTC',
    type: 'Native SegWit (P2WPKH)',
    st: 'cond',
  },
  {
    name: 'Invalid bech32 checksum',
    input: 'bc1ql49ydapnjafl5t2cp9zqpjwe6pdgmxy98859v3',
    expectErr: true,
  },
  {
    name: 'Invalid bech32m checksum',
    input: 'bc1p5d7rjq7g6rdk2yhzks9smlaqtedr4dekq08ge8ztwac72sfr9rusxg3298',
    expectErr: true,
  },
  {
    name: 'Invalid base58check checksum',
    input: '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNb',
    expectErr: true,
  },
];

let passed = 0;
let failed = 0;

for (const v of VECTORS) {
  const res = await classify(v.input);
  let ok = false;
  let detail = '';

  if (v.expectTestnet) {
    ok = Boolean(res && res.testnet === true && typeof res.err === 'string' && !res.chain && !res.type);
    detail = ok
      ? `testnet, err="${res.err}"`
      : `expected testnet rejection, got ${JSON.stringify(res)}`;
  } else if (v.expectErr) {
    ok = Boolean(res && typeof res.err === 'string' && res.err.length > 0 && !res.chain && !res.type);
    detail = ok
      ? `err="${res.err}"`
      : `expected err, got ${JSON.stringify(res)}`;
  } else {
    ok = Boolean(res && !res.err && res.chain === v.chain && res.type === v.type && res.st === v.st);
    detail = ok
      ? `${res.chain} — ${res.type} (${res.st})`
      : `expected { chain: ${JSON.stringify(v.chain)}, type: ${JSON.stringify(v.type)}, st: ${JSON.stringify(v.st)} }, got ${JSON.stringify(res)}`;
  }

  if (ok) {
    passed++;
    console.log(`PASS  ${v.name}: ${detail}`);
  } else {
    failed++;
    console.error(`FAIL  ${v.name}: ${detail}`);
  }
}

console.log(`\nSummary: ${passed}/${VECTORS.length} passed, ${failed} failed.`);

if (failed > 0) {
  process.exit(1);
}
