// Snapshot data and sources. Live data replaces the snapshot where an API answers.
export const SNAPSHOT_PRICES = { BTC: 43271, ETH: 1374, SOL: 56.27, asOf: 'Dec 5, 2026' };

export const STATS = {
  // Fallback only. The page reads the live figure from data/xposure/latest.json (Glassnode).
  // Keep in step with the newest row of data/xposure/btc-glassnode.json (a test checks this).
  btcExposed: { v: 6.26e6, src: 'Glassnode, via Forklog', asOf: '2026-10-08' }, // newest row's source is a Forklog report
  btcStructural: { v: 1.92e6, src: 'Glassnode', asOf: '2026-05-20' }, // research.glassnode.com // P2PK + Taproot, incl. Satoshi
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

export const SOURCES = [
  ['Glassnode: Measuring Bitcoin\'s quantum-exposed supply', 'https://research.glassnode.com/measuring-bitcoins-quantum-exposed-supply/'],
  ['Project Eleven: Q-day as early as 2030', 'https://www.theblock.co/news/ecosystems/2026-05-06-project-eleven-warns-quantum-moment-all-at-once-q-day-early-2030-400274'],
  ['Google quantum paper and the 2032 odds', 'https://decrypt.co/362856/google-quantum-paper-boosts-odds-of-bitcoin-q-day-by-2032-researchers-warn'],
  ['BIP-361: freezing quantum-vulnerable coins', 'https://cointelegraph.com/news/bitcoin-devs-and-researchers-propose-freezing-quantum-vulnerable-coins-bip-361'],
  ['BIP-360 and CoinShares\' 10,230 BTC estimate', 'https://coin360.com/news/bitcoin-moves-toward-post-quantum-defense-with-bip-360-as-coin-shares-says-only-10-230-btc-face-near-term-risk'],
  ['Q-Day Prize: 15-bit ECC key broken', 'https://www.coindesk.com/tech/2026/04/24/researcher-wins-1-bitcoin-bounty-for-largest-quantum-attack-on-underlying-tech'],
  ['Solana quantum readiness', 'https://solana.com/news/quantum-readiness'],
  ['Ethereum roadmap: quantum resistance', 'https://www.theblock.co/news/ecosystems/2026-08-10-vitalik-buterin-privacy-quantum-resistance-front-and-center-ethereum-latest-roadmap-411298'],
  ['NIST post-quantum cryptography', 'https://csrc.nist.gov/projects/post-quantum-cryptography'],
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
// `since` is when the key became public (ms since epoch), used as the "exposed since" date.
export const KNOWN_KEYS = {
  '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa': {
    note: 'Its public key was published in the genesis block, so anything sent here is exposed.',
    since: Date.UTC(2009, 0, 3, 18, 15, 5), // block 0
  },
};
