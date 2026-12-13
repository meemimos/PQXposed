<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="logo-white.png">
    <img src="logo.png" alt="PQXposed" width="420">
  </picture>
</p>

<p align="center"><b>Is your crypto already Xposed to quantum computers?</b><br>
Check any Bitcoin, Ethereum or Solana address. Open source, runs in your browser, stores nothing.</p>

<p align="center">
<a href="https://pqxposed.vercel.app"><b>pqxposed.vercel.app</b></a> ·
<a href="#contributing">Contribute</a> ·
<a href="https://github.com/meemimos/pqxposed/issues?q=is%3Aopen+label%3A%22good+first+issue%22">Good first issues</a>
</p>

<p align="center"><img src="docs/screenshots/demo.gif" alt="PQXposed demo: scan an address, scan a portfolio, filter the leaderboard" width="800"></p>

A large enough quantum computer running Shor's algorithm turns a public key into its private key. Your coins are safe only while nobody has seen that key. PQXposed tells you whether yours is already on chain, since when, and how much is at risk.

## Features

- **Address check** for BTC, ETH and SOL, live from public chain APIs
- **Key scanner** that detects the chain and address type as you type
- **Portfolio scan**: up to 20 addresses, one exposure score, CSV export
- **Blockchain Xposure** (`/xposure`): daily index of BTC, ETH and SOL value behind exposed keys, with open data in `data/xposure/`
- **PQ readiness** (`/readiness`): sourced scoreboard of which chains, custodians and wallets have shipped post-quantum protection, with open data in `data/readiness/`
- **PQIntel** (`/intel`): curated post-quantum news with a short take on each item, per-item permalinks and an [RSS feed](https://pqxposed.vercel.app/intel/feed.xml)
- **Live leaderboard** of the biggest exposed exchange and whale wallets, with filters
- **Q-day clock**, **BIP-361 freeze simulator** and **share badges**
- **Verdict first**: every result opens with a one-line answer ("Not safe:", "Safe for now:", "No private key:" or "Can't tell yet:"), decided by the same table as below
- **Share link**: `/#btc:<address>` (also `#eth:` and `#sol:`) re-runs the check for whoever opens it. "Copy summary" copies a short plain-text verdict instead
- **Get-safe playbook** per chain
- **Live BTC, ETH, SOL prices** with 24h change

## How exposure is decided

| Type | Key visible? |
|---|---|
| Solana wallet (on the Ed25519 curve) | Always: the address *is* the public key |
| Solana PDA (off curve) | No private key exists |
| Bitcoin P2PK, Taproot (bc1p) | Always |
| Bitcoin P2PKH, P2WPKH, P2SH, P2WSH | After the first spend |
| Ethereum account | After the first sent transaction |
| Ethereum contract | No private key |

The verdict banner at the top of a result uses this same table; it adds no exposure rules of its own.

A `1...` address also counts as exposed when the same key sits in a P2PK output on chain (Satoshi-era coins). That uses the known-keys dataset in [`data/p2pk/`](data/p2pk/README.md). If any lookup fails, the result is "Couldn't verify", never Hidden.

## Privacy

Static site plus a few stateless edge functions. No database, no accounts, no cookies.

- Your address goes only from your browser to `mempool.space`, `ethereum-rpc.publicnode.com`, `eth.blockscout.com` and `solana-rpc.publicnode.com`.
- Prices come from `api.coingecko.com`, the star count from `api.github.com`, fonts from Google Fonts (PQIntel pages self-host their fonts). None of them receive your address.
- If every public explorer is busy, the browser falls back to our stateless relay (`/api/rpc`, `/api/btc`). It forwards the request once and never logs, caches or stores the address. Set `SOL_RPC_URL` / `ETH_RPC_URL` in Vercel to use private RPC keys there.
- The relay only answers this site (same origin, `pqxposed.vercel.app` or localhost; add more with a comma-separated `ALLOWED_ORIGINS`, `*` wildcards allowed), forwards only the exact calls the page makes, caps the body at 2 KB and applies a best-effort per-IP rate limit. The IP is held in memory for one minute for that limit and never logged.
- Prices (`/api/prices`, 60 s) and the leaderboard (`/api/leaderboard`, 15 min) are edge-cached. They contain public data only.
- Anonymous page-view counts use [Vercel Web Analytics](https://vercel.com/docs/analytics/privacy-policy), which is cookieless and never sees an address.
- Share links keep the address in the URL fragment (`#btc:<address>`), which browsers never send to any server. Analytics strips the fragment from every event. Anyone you send a link to can read the address, and the person who opens it looks it up on the public explorers just as if they had typed it. A fragment that looks like a private key or seed phrase is never looked up or shown, and it is cleared from the address bar.
- PQXposed never asks you to connect a wallet or sign anything.

## Run locally

```sh
git clone https://github.com/meemimos/pqxposed
cd pqxposed && python3 -m http.server 8000
# open http://localhost:8000
```

No build step. Plain HTML, CSS and ES modules:

| File | What it does |
|---|---|
| `core.js` | Offline address classification (base58check, bech32/bech32m, Ed25519 on-curve check) |
| `api.js` | Live lookups and prices |
| `data.js` | Leaderboard wallets, playbooks |
| `data/intel/intel.json` | PQIntel items. `node scripts/pqintel.mjs build` regenerates `/intel` pages, `feed.xml` and `latest.json` |
| `data/intel/cyberxposed.json` | Snapshot of crypto and quantum incidents from sister site [cyberXposed](https://cyberxposed.vercel.app), refreshed daily by `node scripts/pqintel.mjs cross`. Shown as "Related on cyberXposed" when the shared tags in `data/intel/tags.json` (a copy of cyberXposed's `data/tags.json`) clear `min_score`. Never added to our feed |
| `app.js` | UI |

## Tests

Node 22 or newer, nothing to install:

```sh
npm test                            # every offline tests/*.test.mjs, via node --test
node --test tests/assess.test.mjs   # a single file
npm run test:p2pk                   # P2PK dataset generator and the committed data/p2pk check
```

`node --test` is the only runner for `npm test`. `fetch` is mocked in every test, so they run offline and never hit a real explorer. Address-format vectors live in `tests/core.test.mjs`; add one whenever you touch `core.js`. The standalone script tests (`core`, `intel`, `known-keys`) print a PASS or FAIL line per check and exit non-zero on failure, so `node --test` counts each as one test and they still work on their own with `node tests/<file>`.

A new `tests/*.test.mjs` file is picked up by `npm test` automatically. `tests/p2pk-dataset.test.mjs` is the one exception, kept out on purpose: its last check fails until the `data/p2pk/` dataset is committed and `PINNED_HEIGHT` is set, so it runs on its own with `npm run test:p2pk`.

## Contributing

PRs welcome. Good places to start:

- **Add a chain**: extend `classify()` in `core.js` and add an API in `api.js`
- **Add a whale**: one line in `WHALES` in `data.js`
- **Audit the detection**: review `core.js` and add test vectors
- **Add a PQIntel item**: one entry in `data/intel/intel.json`, then `node scripts/pqintel.mjs build` and `node tests/intel.test.mjs`
- **Improve playbooks or translations**

See the [good first issues](https://github.com/meemimos/pqxposed/issues?q=is%3Aopen+label%3A%22good+first+issue%22).

## Sources

Glassnode, Project Eleven, CoinShares, BIP-360/361 drafts, Solana and Ethereum quantum roadmaps. Full links are the essential reads in [PQIntel](https://pqxposed.vercel.app/intel) (`data/intel/intel.json`). Chain logos are the official marks from the Bitcoin Core, ethereum.org and Solana Foundation repositories.

Not financial advice. Nobody can break a 256-bit elliptic-curve key today; the largest broken on quantum hardware so far is 15 bits (Q-Day Prize, April 2026).

## License

MIT
