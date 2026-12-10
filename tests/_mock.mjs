// Offline fetch mock for tests. Routes by URL and JSON-RPC method; records every call.
export const SOL_WALLET = '5tzFkiKscXHK5ZXCGbXZxdw7gTjjD1mBwuoFbhUvuAi9';
export const SOL_PDA = '6Xichf7e3g1Qe7DUh5bV6SNgnz3GHj4vqqrVBSq2phoy';
export const BTC_P2WPKH = 'bc1ql49ydapnjafl5t2cp9zqpjwe6pdgmxy98859v2';
export const BTC_P2SH = '34xp4vRoCGJym3xR7yCVPFHoCNxv4Twseo';
export const ETH_EOA = '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045';
export const SITE = 'https://pqxposed.vercel.app';

export const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
export const stats = (funded, spent, spentCount, txs) => ({
  chain_stats: { funded_txo_sum: funded, spent_txo_sum: spent, spent_txo_count: spentCount, tx_count: txs },
  mempool_stats: { funded_txo_sum: 0, spent_txo_sum: 0, spent_txo_count: 0, tx_count: 0 },
});

// opts: { btc: stats(...), eth: { balance, nonce, code }, sol: lamports, prices: bool, fail: url => status|undefined }
export function mockFetch(opts = {}) {
  const calls = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    const body = init.body ? JSON.parse(init.body) : null;
    calls.push({ url, method: init.method || 'GET', body });
    const failed = opts.fail && opts.fail(url, body);
    if (failed) return reply({ error: 'nope' }, failed);
    if (/mempool\.space|blockstream\.info/.test(url)) return reply(opts.btc || stats(0, 0, 0, 0));
    if (url.includes('api.coingecko.com')) return reply({ bitcoin: { usd: 100000, usd_24h_change: 1 }, ethereum: { usd: 4000, usd_24h_change: -1 }, solana: { usd: 200, usd_24h_change: 2 } });
    if (url.includes('api.coinbase.com')) return reply({ data: { amount: url.includes('BTC') ? '100000' : url.includes('ETH') ? '4000' : '200' } });
    if (body && body.method) {
      const e = opts.eth || {};
      const result = {
        eth_getBalance: '0x' + BigInt(e.balance ?? 0).toString(16),
        eth_getTransactionCount: '0x' + (e.nonce ?? 0).toString(16),
        eth_getCode: e.code ?? '0x',
        getBalance: { context: { slot: 1 }, value: opts.sol ?? 0 },
        getSignaturesForAddress: [],
      }[body.method];
      return reply({ jsonrpc: '2.0', id: 1, result });
    }
    return reply({ error: 'unmocked ' + url }, 404);
  };
  return { calls, restore: () => { globalThis.fetch = real; } };
}
