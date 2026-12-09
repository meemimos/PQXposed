// A tiny stand-in for Bitcoin Core's JSON-RPC (getblockhash, getblock verbosity 2), serving fixture blocks.
import { createServer } from 'node:http';
import { block } from './p2pk-blocks.mjs';
export function startFakeCore() {
  const srv = createServer((req, res) => {
    let body = '';
    req.on('data', c => body += c).on('end', () => {
      const { method, params } = JSON.parse(body);
      const result = method === 'getblockhash' ? `h${params[0]}` : method === 'getblock' ? block(Number(params[0].slice(1))) : null;
      res.end(JSON.stringify(result == null ? { error: { message: 'unknown method' } } : { result, error: null }));
    });
  });
  return new Promise(r => srv.listen(0, '127.0.0.1', () => r({ url: `http://127.0.0.1:${srv.address().port}`, close: () => srv.close() })));
}
