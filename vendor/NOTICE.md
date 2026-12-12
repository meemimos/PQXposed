# Vendored code

The page loads these files from this repo, never from a CDN, so the content security policy
(`script-src 'self'`, no `unsafe-eval`) stays as it is. All code is MIT licensed; the licence
texts are in `licenses/`. `tests/xpub.test.mjs` checks each file against the sha256 below.

| File | Contents | Source (npm, exact version) | sha256 |
|---|---|---|---|
| `hd.js` | BIP-32 HD keys, secp256k1, SHA-256, RIPEMD-160, HMAC-SHA512, base58check, bech32, bech32m, BIP-340 Schnorr and the secp256k1 point maths (for Taproot) | `@scure/bip32@2.4.0`, `@scure/base@2.4.0`, `@noble/curves@2.4.0`, `@noble/hashes@2.4.0` | `fa8d1de67c5ac2463ecad32e6afbb00bd659c649cdcec6339a402cf4081ce06f` |
| `bip39-english.js` | BIP-39 English wordlist, copied unchanged from `wordlists/english.js` | `@scure/bip39@2.4.0` | `d87a52ebb094d166717691e624aea3a1bcd45dd04e6c7748e8edb7ae10f3c458` |

npm tarball integrity (sha512) of the packages used:

- `@scure/bip32@2.4.0`: `sha512-i3DS0CptAocyvqE4n3SUkpzeQK4vJMFwWLofTwRiiKo2aWojBOfyMCgfKw9HVpO6fSY5AK86sHS/Uzn8kK9Few==`
- `@scure/base@2.4.0`: `sha512-thZ1TuJwFwBblOhgsjDKvvGirBxNp+wSvY/DR6tJBJOTDhdAAcHJ8Vbr2eFnqaxeca4+t0i9KBf+uHYGWwZORg==`
- `@noble/curves@2.4.0`: `sha512-P4/62zrgfH33CneE3Dn4WhJVA22YUU0eR51wKIan4NVRvwsA0YnPTwWGpNbpuacSujmSFLvyzpyuR30+fbq2Ew==`
- `@noble/hashes@2.4.0`: `sha512-X5XaVWZIBCT7HHZGm5I7ZQXDwLG+bGXuSrMQAW+7Zvl87h1kmc1ZB1VSRJcpUfoUrGQp4Fkoxm5kZ+Ms+aW+eA==`
- `@scure/bip39@2.4.0`: `sha512-82dxFbZUYboyOf0AXiydsQrFQ5Q4h9mX+O2UkE91ROYmsc0BKMGZLwDmy96Jpa2+vrtoxomjUhy1RPIgH/r2nA==`

The 2.4.0 line (August 2026) was picked over 2.5.x, which was only days old at the time.

Check the integrity values against the registry with `npm view <package>@2.4.0 dist.integrity`. The wordlist is
`wordlists/english.js` from the `@scure/bip39@2.4.0` tarball (`npm pack @scure/bip39@2.4.0`), byte for byte.

## Rebuilding hd.js

`hd.js` is the four packages bundled into one ES module, not minified, so it can be read and diffed.
The build is deterministic: the same inputs give the same sha256.

```sh
npm install --ignore-scripts --save-exact @scure/bip32@2.4.0 @scure/base@2.4.0 @noble/curves@2.4.0 @noble/hashes@2.4.0 esbuild@0.25.10
cat > entry.js <<'JS'
// Entry for vendor/hd.js. Rebuild: see vendor/NOTICE.md.
export { HDKey } from '@scure/bip32';
export { sha256 } from '@noble/hashes/sha2.js';
export { ripemd160 } from '@noble/hashes/legacy.js';
export { schnorr } from '@noble/curves/secp256k1.js';
export { bech32, bech32m, createBase58check } from '@scure/base';
JS
npx esbuild entry.js --bundle --format=esm --target=es2020 --legal-comments=inline --charset=utf8 \
  --banner:js="$(printf '// Vendored, unmodified code from @scure/bip32@2.4.0, @scure/base@2.4.0, @noble/curves@2.4.0 and\n// @noble/hashes@2.4.0 (MIT, Paul Miller, https://paulmillr.com/noble/), bundled into one ES module\n// with esbuild@0.25.10 so the page needs no CDN. Licences: vendor/licenses. Rebuild steps: vendor/NOTICE.md.')" \
  --outfile=vendor/hd.js
```

A rebuild in an empty directory with these exact commands gives the sha256 in the table, on every run.
