// Assess one address: offline classification plus live chain data.
// Shared by the page (app.js) and the cached leaderboard function (api/leaderboard.js).
import { classify } from './core.js';
import * as api from './api.js';
import { KNOWN_KEYS } from './data.js';

export async function assess(a) {
  const r = await classify(a);
  if (!r || r.err) return { a, err: r ? r.err : 'Empty' };
  const res = { a, r, chain: r.chain, bal: null, exposed: null, keyIn: r.st === 'hot', live: false, note: '' };
  try {
    if (r.chain === 'SOL') {
      res.exposed = r.st !== 'safe';
      res.bal = (await api.sol(a)).bal;
    } else if (r.chain === 'BTC') {
      if (/^[0-9a-f]+$/i.test(a)) { res.exposed = true; res.note = 'Raw public keys are not looked up; balance unknown.'; return res; }
      if (Object.hasOwn(KNOWN_KEYS, a)) { res.keyIn = true; res.note = KNOWN_KEYS[a].note; }
      const d = await api.btc(a);
      res.bal = d.bal; res.txs = d.txs; res.spent = d.spent;
      res.exposed = res.keyIn || d.spent;
      if (!d.used) res.note = 'This address has never been used on chain.';
    } else {
      const d = await api.eth(a);
      res.bal = d.bal; res.contract = d.contract;
      res.exposed = d.contract ? false : d.nonce > 0;
      if (d.contract) res.note = 'This is a smart contract. It has no private key to steal.';
    }
    res.live = true;
  } catch (e) {
    res.busy = api.isBusy(e);
    res.fail = res.busy ? 'Block explorers are busy right now' : e.message;
    res.exposed = r.st === 'hot' ? true : r.st === 'safe' ? false : null;
  }
  return res;
}
