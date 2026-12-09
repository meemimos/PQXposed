# P2PK known-keys dataset

Maps the hash160 of a public key to that key as it appears in pay-to-public-key (P2PK) outputs on chain.
It lets the checker see that a `1...` address is exposed when the same key also sits in plain view in a P2PK output
(Satoshi-era coinbases, early payments), which a live explorer can't tell from the address alone.

- `00.json` … `ff.json`: 256 shards by the first byte of hash160. Each is `{ "<hash160>": [[keys as on chain], height, blockTime] }`.
  Every key is listed under the hash160 of both its compressed and uncompressed form. Height and time are of the earliest output paid to it.
- `manifest.json`: build height and block hash, counts, skipped keys, and the sha256 of every shard.

The page fetches one shard, only when someone checks a `1...` address. Nothing here is loaded at page load.

## Build or refresh

Needs a full, **unpruned** Bitcoin Core node with RPC enabled (`txindex` is not needed).

```sh
node scripts/p2pk-dataset.mjs --rpc http://127.0.0.1:8332 --cookie ~/.bitcoin/.cookie --to <pinned height>
node tests/p2pk-dataset.test.mjs   # integrity, pinned height and sha256, size budget
```

Runs are incremental from the height in `manifest.json` (`--full` rebuilds from block 0) and output is deterministic,
so the same height always gives the same bytes. Set `PINNED_HEIGHT` in `tests/p2pk-integrity.mjs` to the build height (a partial chunk then fails), and spot-check the result: the block 1 key should be present, and `manifest.blockHash` should match a second source. Refresh monthly or on demand, and land each refresh as a reviewed PR
that shows the manifest diff.

Key validation: off-curve points and bad lengths are skipped and counted in `manifest.skipped`. Hybrid `06`/`07` keys
encode the full point, so they are kept (the key is just as exposed) and indexed under that point's normal hash160s.
