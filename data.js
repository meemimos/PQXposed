// Snapshot data and sources. Live data replaces the snapshot where an API answers.
export const SNAPSHOT_PRICES = { BTC: 43271, ETH: 1374, SOL: 56.27, asOf: 'Dec 5, 2026' };

export const STATS = {
  btcExposedP11: 6.9e6,      // Project Eleven, "exposed under certain conditions"
  btcExposedGlassnode: 6.04e6, // Glassnode, key visible at rest (30.2% of supply)
  btcP2PK: 1.7e6,            // incl. Satoshi
  satoshi: 1.1e6,
  coinshares: 10230,         // CoinShares: realistic near-term risk
  biggestKeyBroken: 15,      // bits, Project Eleven Q-Day Prize, Apr 2026
};

// Well-known wallets. Exposure is decided live from chain data, not from this list.
export const WHALES = [
  { name: 'Binance cold wallet', chain: 'BTC', addr: '34xp4vRoCGJym3xR7yCVPFHoCNxv4Twseo' },
  { name: 'Bitfinex cold wallet', chain: 'BTC', addr: 'bc1qgdjqv0av3q56jvd82tkdjpy7gdp9ut8tlqmgrpmv24sq90ecnvqqjwvw97' },
  { name: 'Robinhood', chain: 'BTC', addr: 'bc1ql49ydapnjafl5t2cp9zqpjwe6pdgmxy98859v2' },
  { name: 'Dormant 2011-era whale', chain: 'BTC', addr: '1FeexV6bAHb8ybZjqQMjJrcCrHGW9sb6uF' },
  { name: 'Binance 7', chain: 'ETH', addr: '0xBE0eB53F46cd790Cd13851d5EFf43D12404d33E8' },
  { name: 'Robinhood', chain: 'ETH', addr: '0x40B38765696e3d5d8d9d834D8AaD4bB6e418E489' },
  { name: 'vitalik.eth', chain: 'ETH', addr: '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045' },
  { name: 'Beacon deposit contract', chain: 'ETH', addr: '0x00000000219ab540356cBB839Cbe05303d7705Fa' },
  { name: 'Binance hot wallet', chain: 'SOL', addr: '5tzFkiKscXHK5ZXCGbXZxdw7gTjjD1mBwuoFbhUvuAi9' },
  { name: 'Binance 2', chain: 'SOL', addr: '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM' },
];

export const QDAY_MARKS = [
  { y: 2030, t: 'Project Eleven: Q-day could come as early as 2030' },
  { y: 2032, t: 'Justin Drake: 10%+ odds of a secp256k1 break by 2032' },
  { y: 2033, t: 'Project Eleven: "more likely than not" by 2033' },
];

export const PLAYBOOK = {
  BTC: [
    'Move to a fresh bc1q address that has never sent.',
    'Spend everything at once. Never reuse an address.',
    'Avoid Taproot (bc1p) for savings: it shows your key.',
    'Move to BIP-360 once it activates.',
  ],
  ETH: [
    'Hold savings in a fresh address that has never sent.',
    'Send from it rarely, and empty it in one go.',
    'Smart wallets can switch to PQ signatures later.',
  ],
  SOL: [
    'Your address is your key. Not sending won\'t hide it.',
    'Keep savings in a Winternitz vault (hash-based keys).',
    'Watch Anza\'s Falcon signature plan. No dates yet.',
  ],
};

// Hashed addresses whose public key is public anyway (e.g. published in an early P2PK output).
export const KNOWN_KEYS = {
  '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa': 'Its public key was published in the genesis block, so anything sent here is exposed.',
};
