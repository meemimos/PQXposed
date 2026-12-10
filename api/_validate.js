// Strict shapes for everything the relay forwards. Only the exact calls api.js makes are allowed.
const SOL_ADDR = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const SOL_SIG = /^[1-9A-HJ-NP-Za-km-z]{64,88}$/;
const ETH_ADDR = /^0x[0-9a-fA-F]{40}$/;
const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const str = (v, re) => typeof v === 'string' && re.test(v);
const ethAddrLatest = p => p.length === 2 && str(p[0], ETH_ADDR) && p[1] === 'latest';
const sigOpts = o => isObj(o) && Object.keys(o).every(k => k === 'limit' || k === 'before')
  && (o.limit === undefined || (Number.isInteger(o.limit) && o.limit >= 1 && o.limit <= 1000))
  && (o.before === undefined || str(o.before, SOL_SIG));

export const RPC_RULES = {
  sol: {
    getBalance: p => p.length === 1 && str(p[0], SOL_ADDR),
    getSignaturesForAddress: p => (p.length === 1 || (p.length === 2 && sigOpts(p[1]))) && str(p[0], SOL_ADDR),
  },
  eth: {
    eth_getBalance: ethAddrLatest,
    eth_getTransactionCount: ethAddrLatest,
    eth_getCode: ethAddrLatest,
  },
};
export const rpcChains = Object.keys(RPC_RULES);
export function validRpc(chain, body) {
  const rules = Object.hasOwn(RPC_RULES, chain) ? RPC_RULES[chain] : null;
  return !!(rules && isObj(body) && typeof body.method === 'string' && Object.hasOwn(rules, body.method)
    && Array.isArray(body.params) && rules[body.method](body.params));
}

// Esplora paths api.js asks for: one mainnet address, optionally its tx history page, or one
// script's stats by its plain sha256 (P2PK lookups, see p2pk.js).
const BTC_ADDR = '(?:bc1[02-9ac-hj-np-z]{8,87}|BC1[02-9AC-HJ-NP-Z]{8,87}|[13][1-9A-HJ-NP-Za-km-z]{25,34})';
const BTC_PATH = new RegExp(`^(?:/address/${BTC_ADDR}(?:/txs/chain(?:/[0-9a-f]{64})?)?|/scripthash/[0-9a-f]{64})$`);
export const validBtcPath = p => typeof p === 'string' && BTC_PATH.test(p);
