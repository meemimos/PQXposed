// A tiny stand-in for Bitcoin Core's JSON-RPC (getblockhash, getblock verbosity 2), serving fixture blocks.
import { createServer } from 'node:http';
import { block, TIP } from './p2pk-blocks.mjs';
export function startFakeCore({ failFrom = Infinity } = {}) {
  const srv = createServer((req, res) => {
    let body = '';
    req.on('data', c => body += c).on('end', () => {
      const { method, params } = JSON.parse(body);
      if (method === 'getblockhash' && params[0] >= failFrom) { res.statusCode = 503; return res.end(JSON.stringify({ result: null, error: { message: 'rate limited' } })); }
      const result = method === 'getblockcount' ? TIP : method === 'getblockhash' ? `h${params[0]}` : method === 'getblock' ? { ...block(Number(params[0].slice(1))), hash: params[0] } : null;
      res.end(JSON.stringify(result == null ? { error: { message: 'unknown method' } } : { result, error: null }));
    });
  });
  return new Promise(r => srv.listen(0, '127.0.0.1', () => r({ url: `http://127.0.0.1:${srv.address().port}`, close: () => srv.close() })));
}
