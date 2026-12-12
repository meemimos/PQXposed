// Snapshot data and sources. Live data replaces the snapshot where an API answers.
export const SNAPSHOT_PRICES = { BTC: 43271, ETH: 1374, SOL: 56.27, asOf: 'Dec 5, 2026' };

export const STATS = {
  // Fallback only. The page reads the live figure from data/xposure/latest.json (Glassnode).
  // Keep in step with the newest row of data/xposure/btc-glassnode.json (a test checks this).
  btcExposed: { v: 7.12e6, src: 'Glassnode, via Cryptobriefing', asOf: '2026-11-10' }, // newest row's source is a Crypto Briefing report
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
  // Taproot (bc1p) gets its own steps: unlike other Bitcoin types, spending is not what exposes it.
  taproot: [
    'This is a Taproot (bc1p) address. It holds a tweaked public key, not a hash.',
    'The key is on chain from the moment coins arrive, even if you never spend.',
    'Not spending or not reusing it doesn\'t hide the key.',
    'Keep only small balances here. Don\'t use it for savings.',
    'Move savings to a fresh bc1q address that has never sent, and never reuse it.',
    'Move to a quantum-resistant type such as BIP-360 once your wallet supports it.',
  ],
};

// Advice for the exposure state of one checked address. adviceFor() puts the steps
// that fit this address first, then the chain's general playbook.
export const ADVICE = {
  taproot: 'Taproot (bc1p) shows your key. Send these funds to a fresh bc1q address, not another bc1p.',
  reusedSpent: 'This address has spent, so its key is on chain. Move the funds to a fresh address and never reuse it.',
  ethSent: 'This account has sent, so its key is on chain. Move the funds to a new account that has never sent.',
  hidden: 'Your key is still hidden and stays safe until you spend. When you do, spend everything at once.',
  emptyExposed: 'This address is empty but its key is on chain. Don\'t receive funds here again.',
};
// State name used by assess.js for an exposed Taproot output; same advice as the address-type check.
ADVICE.taproot_exposed = ADVICE.taproot;
const TAPROOT_STATES = new Set(['taproot', 'taproot_exposed']);

// Exposure states (keys of ADVICE) for a result from assess(). Most specific first.
export function adviceState(res) {
  if (!res || res.err) return [];
  if (!res.r) return TAPROOT_STATES.has(res.state) && res.bal !== 0 ? ['taproot'] : [];
  const t = res.r.type || '', btc = res.chain === 'BTC', out = [];
  const empty = res.exposed === true && res.bal === 0;
  // Solana wallets are exposed by format, empty or not, so the empty-address line adds nothing there.
  if (empty && res.chain !== 'SOL') out.push('emptyExposed');
  // An empty or never-used Taproot address has nothing to send, so it only gets the empty-address line.
  if ((btc && t.startsWith('Taproot')) || TAPROOT_STATES.has(res.state) || TAPROOT_STATES.has(res.r.st)) { if (res.bal !== 0) out.push('taproot'); }
  else if (!empty && btc && res.spent === true && /\((P2PKH|P2WPKH|P2SH|P2WSH)\)/.test(t)) out.push('reusedSpent');
  else if (!empty && res.chain === 'ETH' && res.exposed === true && !res.contract) out.push('ethSent');
  if (res.exposed === false && res.r.st === 'cond' && !res.contract) out.push('hidden');
  return out;
}

// Fallback playbook: a state-specific entry (PLAYBOOK[r.st], e.g. taproot_exposed) wins over the chain's.
const playbookFor = res => {
  const has = k => typeof k === 'string' && Object.hasOwn(PLAYBOOK, k);
  const st = res && res.r ? res.r.st : undefined, state = res && res.state;
  const chain = res && res.r ? res.r.chain : res && (res.chain || (TAPROOT_STATES.has(state) ? 'BTC' : undefined));
  return (has(st) && PLAYBOOK[st]) || (has(state) && PLAYBOOK[state]) || (has(chain) && PLAYBOOK[chain]) || [];
};

export function adviceFor(res) {
  const steps = adviceState(res).map(k => ADVICE[k]);
  return { tailored: steps.length, steps: [...steps, ...playbookFor(res)] };
}

// Hashed addresses whose public key is public anyway (e.g. published in an early P2PK output).
// `since` is when the key became public (ms since epoch), used as the "exposed since" date.
export const KNOWN_KEYS = {
  '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa': {
    note: 'Its public key was published in the genesis block, so anything sent here is exposed.',
    since: Date.UTC(2009, 0, 3, 18, 15, 5), // block 0
  },
};
