// Plain-language verdict and share summary. Pure: no DOM, no network, so tests/share.test.mjs can import it.
// The exposure rules are NOT decided here: res comes from assess.js and verdictOf() in app.js keeps its logic.
export const shortAddr = a => a.length > 14 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a; // same as short() in app.js

// Result states whose key is public from the address alone. 'taproot_exposed' only exists once the Taproot result state has
// landed; until then Taproot is 'hot' and assess() already reports exposed: true, so nothing here depends on that branch.
const EXPOSED_STATES = new Set(['taproot_exposed']);
const isExposed = res => res.exposed === true || (res.exposed == null && EXPOSED_STATES.has(res.state ?? res.r?.st));

// res: an assess() result with exposed true | false | null. withChain adds "BTC" etc. for text read outside the page.
export function verdictCopy(res, { withChain = false } = {}) {
  const who = withChain ? `this ${res.chain || res.r?.chain} address's` : "this address's";
  if (isExposed(res)) return { tone: 'bad', lead: 'Not safe:', rest: `${who} public key is on chain.` };
  if (res.exposed === false) {
    return res.r?.st === 'safe' || res.contract
      ? { tone: 'nokey', lead: 'No private key:', rest: 'nothing here for a quantum computer to crack.' }
      : { tone: 'ok', lead: 'Safe for now:', rest: `${who} public key is still hidden.` };
  }
  return { tone: 'na', lead: "Can't tell yet:", rest: "we couldn't check this address." };
}

// since: res.since as app.js stores it ('loading' | 'fail' | null | { t, atLeast }). mon: month-year formatter. money: usd formatter.
export function sinceSentence(res, since, mon) {
  if (since === 'loading') return 'Working out since when…';
  if (since && since.t) return `Exposed since ${since.atLeast ? 'at least ' : ''}${mon(since.t)}.`;
  if (since && since.atLeast) return 'Exposed for years.';
  if (res.r?.type?.startsWith('Raw')) return 'Exposed since it was mined.';
  return '';
}
export function riskSentence(res, usd, money) {
  if (res.bal == null) return 'Balance unknown until the explorers answer.';
  return usd > 0 ? `${money(usd)} at risk on Q-day.` : 'Empty now, but anything sent here is exposed.';
}
// The line under the verdict. Text only; app.js wraps the money in <b> for the banner.
export function verdictSub(res, { usd = 0, since = null, mon, money } = {}) {
  const v = verdictCopy(res);
  // The live lookup failed but the address format alone decided (res.fail with a known verdict): say so.
  const fmt = res.fail && v.tone !== 'na' ? ' The live lookup failed, so this uses the address format alone.' : '';
  if (v.tone === 'bad') return [sinceSentence(res, since, mon), riskSentence(res, usd, money)].filter(Boolean).join(' ') + fmt;
  if (v.tone === 'ok') return 'Hidden until the first spend. Sending from this address makes the key public.';
  if (v.tone === 'nokey') return (res.contract ? res.note || 'This is a smart contract. It has no private key to steal.' : "A program controls this address. Its funds are only as safe as that program's authority keys.") + fmt;
  return "This isn't a sign anything is wrong. We couldn't reach the data we need, so we can't say either way.";
}

// Plain text for "Copy summary". Leads with the verdict, shortens the address, ends with the link. No em dashes.
export function buildSummary(res, link, ctx) {
  const v = verdictCopy(res, { withChain: true });
  const detail = v.tone === 'ok' ? 'Hidden until the first spend.' : verdictSub(res, ctx);
  return [`${v.lead} ${v.rest}`, `Address: ${shortAddr(res.a)} (${res.chain})`, detail, `See this result: ${link}`].filter(Boolean).join('\n');
}
