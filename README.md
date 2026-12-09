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
- **PQXIntel** (`/intel`): curated post-quantum news with a short take on each item, per-item permalinks and an [RSS feed](https://pqxposed.vercel.app/intel/feed.xml)
- **Live leaderboard** of the biggest exposed exchange and whale wallets, with filters
- **Q-day clock**, **BIP-361 freeze simulator** and **share badges**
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

## Privacy

Static site plus a few stateless edge functions. No database, no accounts, no cookies.

- Your address goes only from your browser to `mempool.space`, `ethereum-rpc.publicnode.com`, `eth.blockscout.com` and `solana-rpc.publicnode.com`.
- Prices come from `api.coingecko.com`, the star count from `api.github.com`, fonts from Google Fonts (PQXIntel pages self-host their fonts). None of them receive your address.
- If every public explorer is busy, the browser falls back to our stateless relay (`/api/rpc`, `/api/btc`). It forwards the request once and never logs, caches or stores the address. Set `SOL_RPC_URL` / `ETH_RPC_URL` in Vercel to use private RPC keys there.
- Prices (`/api/prices`, 60 s) and the leaderboard (`/api/leaderboard`, 15 min) are edge-cached. They contain public data only.
- Anonymous page-view counts use [Vercel Web Analytics](https://vercel.com/docs/analytics/privacy-policy), which is cookieless and never sees an address.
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
| `data/intel/intel.json` | PQXIntel items. `node scripts/pqintel.mjs build` regenerates `/intel` pages, `feed.xml` and `latest.json` |
| `app.js` | UI |

## Contributing

PRs welcome. Good places to start:

- **Add a chain**: extend `classify()` in `core.js` and add an API in `api.js`
- **Add a whale**: one line in `WHALES` in `data.js`
- **Audit the detection**: review `core.js` and add test vectors
- **Add a PQXIntel item**: one entry in `data/intel/intel.json`, then `node scripts/pqintel.mjs build` and `node tests/intel.test.mjs`
- **Improve playbooks or translations**

See the [good first issues](https://github.com/meemimos/pqxposed/issues?q=is%3Aopen+label%3A%22good+first+issue%22).

## Sources

Glassnode, Project Eleven, CoinShares, BIP-360/361 drafts, Solana and Ethereum quantum roadmaps. Full links are the essential reads in [PQXIntel](https://pqxposed.vercel.app/intel) (`data/intel/intel.json`). Chain logos are the official marks from the Bitcoin Core, ethereum.org and Solana Foundation repositories.

Not financial advice. Nobody can break a 256-bit elliptic-curve key today; the largest broken on quantum hardware so far is 15 bits (Q-Day Prize, April 2026).

## License

MIT
