// Assess one address: offline classification plus live chain data.
// Shared by the page (app.js) and the cached leaderboard function (api/leaderboard.js).
import { classify } from './core.js';
import * as api from './api.js';
import { KNOWN_KEYS } from './data.js';
import { knownKey, p2pkScript, scripthash } from './p2pk.js';

export const P2PK_NOTE = 'Coins are held in a pay-to-public-key (P2PK) output, so the key is in plain view.';
export const P2PK_SPENT_NOTE = 'This key was paid in a pay-to-public-key (P2PK) output, so it is in plain view.';

// opts.knownKeys = false skips the dataset (used by the page-load leaderboard fallback, which must not
// fetch it). A legacy address that would otherwise read as Hidden is then reported as unknown.
export async function assess(a, opts = {}) {
  const r = await classify(a);
  if (!r || r.err) return { a, err: r ? r.err : 'Empty', ...(r && r.testnet ? { testnet: true } : {}) };
  const res = { a, r, chain: r.chain, bal: null, exposed: null, keyIn: r.st === 'hot', live: false, note: '' };
  try {
    if (r.chain === 'SOL') {
      res.exposed = r.st !== 'safe';
      res.bal = (await api.sol(a)).bal;
    } else if (r.chain === 'BTC') {
      if (/^[0-9a-f]+$/i.test(a)) { res.exposed = true; res.note = 'Raw public keys are not looked up; balance unknown.'; return res; }
      if (Object.hasOwn(KNOWN_KEYS, a)) { res.keyIn = true; res.note = KNOWN_KEYS[a].note; }
      // Legacy addresses: also check the known-keys dataset for the same key in a P2PK output.
      // Both lookups must succeed, or the result is unknown.
      const kkP = r.type === 'Legacy (P2PKH)' && opts.knownKeys !== false ? knownKey(a) : null;
      kkP?.catch(() => {}); // handled below
      const d = await api.btc(a);
      res.bal = d.bal; res.txs = d.txs; res.spent = d.spent;
      let kk = null;
      try { kk = await kkP; } catch (e) {
        // A spent address is exposed whatever the dataset says; only its P2PK balance is unknown.
        if (!d.spent && !res.keyIn) throw e;
        res.note = 'P2PK balance couldn\'t be checked right now; the balance shown may be incomplete.';
      }
      if (kk) {
        let ps = null;
        try { ps = await Promise.all(kk.keys.map(async k => api.btcScripthash(await scripthash(p2pkScript(k))))); } catch {}
        if (ps) {
          const p2pkSats = ps.reduce((s, p) => s + p.sats, 0);
          res.p2pk = { bal: p2pkSats / 1e8, addrBal: d.bal, h: kk.h, t: kk.t };
          res.bal = (d.sats + p2pkSats) / 1e8;
          if (!res.keyIn) res.note = p2pkSats > 0 ? P2PK_NOTE : P2PK_SPENT_NOTE;
        } else {
          // The dataset proves the key is public, so it's Xposed; only the P2PK balance is missing.
          res.p2pk = { bal: null, addrBal: d.bal, h: kk.h, t: kk.t };
          res.note = `${P2PK_SPENT_NOTE} Its P2PK balance couldn't be checked right now; the balance shown may be incomplete.`;
        }
      }
      res.exposed = res.keyIn || d.spent || !!kk;
      if (!res.exposed && r.type === 'Legacy (P2PKH)' && opts.knownKeys === false) { res.exposed = null; res.what = 'Known-keys lookup skipped'; }
      if (!d.used && !kk) res.note = 'This address has never been used on chain.';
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
    res.what = e.what || (res.busy ? 'Blockchain API busy' : 'Blockchain API unavailable');
    // Only the address format can still decide. Otherwise the result is unknown, never Hidden.
    res.exposed = r.st === 'hot' || res.keyIn ? true : r.st === 'safe' ? false : null;
    res.bal = null; delete res.p2pk;
  }
  return res;
}
