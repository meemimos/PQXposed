// A tiny stand-in for Bitcoin Core's JSON-RPC (getblockhash, getblock verbosity 2, scantxoutset), serving fixture blocks.
import { createServer } from 'node:http';
import { block, TIP } from './p2pk-blocks.mjs';
export function startFakeCore({ failFrom = Infinity } = {}) {
  const srv = createServer((req, res) => {
    let body = '';
    req.on('data', c => body += c).on('end', () => {
      const { method, params } = JSON.parse(body);
      if (method === 'getblockhash' && params[0] >= failFrom) { res.statusCode = 503; return res.end(JSON.stringify({ result: null, error: { message: 'rate limited' } })); }
      // scantxoutset: every fixture P2PK script is unspent at 50 BTC (enough to check the sums).
      if (method === 'scantxoutset') { const u = params[1].filter(d => /^raw\((41|21)[0-9a-f]+ac\)$/.test(d)).map(d => ({ amount: 50, desc: d })); return res.end(JSON.stringify({ result: { success: true, height: TIP, unspents: u, total_amount: 50 * u.length }, error: null })); }
      const result = method === 'getblockcount' ? TIP : method === 'getblockhash' ? `h${params[0]}` : method === 'getblock' ? { ...block(Number(params[0].slice(1))), hash: params[0] } : null;
      res.end(JSON.stringify(result == null ? { error: { message: 'unknown method' } } : { result, error: null }));
    });
  });
  return new Promise(r => srv.listen(0, '127.0.0.1', () => r({ url: `http://127.0.0.1:${srv.address().port}`, close: () => srv.close() })));
}
