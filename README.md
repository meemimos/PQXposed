<p align="center"><img src="logo.png" alt="PQXposed" width="420"></p>

# PQXposed

**Is your crypto already exposed to quantum computers?** Paste a Solana, Bitcoin or Ethereum address and PQXposed tells you whether its public key is already on chain, how long it has been exposed, and how much would be at risk on Q-day.

A large enough quantum computer running Shor's algorithm can turn a public key into its private key. Your key is safe only while nobody has seen it.

## Features

- **Live exposure check** for SOL, BTC and ETH, straight from public RPCs and explorers
- **Naked-key timer**: how many days your key has been public
- **Q-day clock**: drag the year and see how long you have to move funds
- **BIP-361 freeze simulator**: when legacy BTC would be frozen under the draft proposal
- **You vs. Satoshi** and a **live leaderboard** of the biggest exposed exchange and whale wallets
- **Portfolio scan**: up to 20 addresses, one combined number
- **Share badges**: Quantum Ready, Xposed (shown as a stamp), Sitting Duck or Satoshi-tier, with your address hidden by default
- **Get-safe playbook** for each chain

## How exposure is decided

| Type | Key visible? |
|---|---|
| Solana wallet (on the Ed25519 curve) | Always: the address *is* the public key |
| Solana PDA (off curve) | No private key exists |
| Bitcoin P2PK, Taproot (bc1p) | Always |
| Bitcoin P2PKH, P2WPKH, P2SH, P2WSH | After the first spend |
| Ethereum account | After the first sent transaction |
| Ethereum contract | No private key |

Solana PDAs are detected with a real Ed25519 point-decompression check, in the browser.

## Privacy

Static site, no backend, no analytics. Your browser talks directly to:
`mempool.space`, `ethereum-rpc.publicnode.com`, `eth.blockscout.com`, `solana-rpc.publicnode.com` and `api.coingecko.com`. Those services see your IP and the address, as any block explorer would. PQXposed never asks you to connect a wallet or sign anything.

## Run locally

```sh
python3 -m http.server 8000
# open http://localhost:8000
```

No build step. Plain HTML, CSS and ES modules: `core.js` (offline classification), `api.js` (live lookups), `data.js` (sources, leaderboard, playbook), `app.js` (UI).

## Sources

Glassnode, Project Eleven, CoinShares, BIP-360/361 drafts, Solana and Ethereum quantum roadmaps. Full links in the site footer and in `data.js`.

Not financial advice. Nobody can break a 256-bit elliptic-curve key today; the largest broken on quantum hardware so far is 15 bits (Q-Day Prize, April 2026).

## License

MIT
