# rwa-registry

**Archived.** This copy stopped at 203 tokens. The registry is maintained in
[xplowdie/pegproof](https://github.com/xplowdie/pegproof/tree/main/registry), and pegproof's findings, with the
transactions behind them, are at [pegproof.com](https://pegproof.com). The API, MCP server and `verify.sh` that
this README names are no longer served.

An on-chain-verified registry of tokenized-stock contracts.

**Scope:** Robinhood Chain (chain id `4663`): 203 Robinhood Stock Tokens, plus 102 known contracts
that share a ticker with one of them but are not it.

Each record states which on-chain contract corresponds to which
tokenized-stock product, how that correspondence was verified, and by what
method — so the confidence level behind every entry is explicit rather than
assumed.

## Live data: pegproof

This registry is the reference set behind **[pegproof.com](https://pegproof.com)**, a public
observatory that tracks the tokens in this registry in near real time. It records mints,
burns and supply changes from on-chain event logs. It also reconciles reported supply against
the event ledger and records an incident whenever the two diverge.

- **Free address check:** [`/v1/address/{address}`](https://pegproof.com/v1/address/0xd0601CE157Db5bdC3162BbaC2a2C8aF5320D9EEC)
  says whether an address is one of these tokens, a known look-alike, or unknown.
- **Free, citable data:** [`/v1/series`](https://pegproof.com/v1/series) and `/v1/series/{ticker}`
  return JSON with a ready-made citation block (CC-BY-4.0, same as the data here).
- **Per-token pages:** e.g. [pegproof.com/t/NVDA](https://pegproof.com/t/NVDA).
- **Detailed API:** paid per request via [x402](https://x402.org) (USDC on Base or Arbitrum One,
  $0.002–$0.01 per call), documented at [pegproof.com/docs](https://pegproof.com/docs).
- **MCP server for agents:** `https://pegproof.com/mcp` (Streamable HTTP), listed in the MCP
  Registry as `com.pegproof/pegproof`; see [pegproof.com/docs#mcp](https://pegproof.com/docs#mcp).

Supply and event figures come straight from the chain (chain ID `4663`), not from the issuer.

## Files

- **`registry/data/robinhood-chain.json`** — the canonical registry. One
  entry per token, following `registry/schema/registry.schema.json`.
- **`registry/data/robinhood-chain.csv`** — a generated flat-file view of the
  same data, for spreadsheet consumers. Regenerate it; don't hand-edit it.
- **`registry/data/known_impostors.json`** — ticker-colliders: contracts that
  share a ticker with a registered token but are not the registered token,
  classified per the taxonomy below. Follows
  `registry/schema/impostors.schema.json`.
- **`registry/data/pending.json`** — entries withheld from publication.
  An entry lands here for one of two distinct reasons, both recorded on the
  entry itself: it failed on-chain verification (the claimed contract facts
  didn't check out), or it was flagged with a discrepancy serious enough to
  hold for review before publishing. Neither case is silently dropped —
  everything either publishes or is accounted for here.
- **`registry/schema/`** — the JSON Schemas that `registry/data/*.json`
  validate against.

## Verification levels

Every registry entry carries a `verification` field with one of three values:

- **`verified`** — the on-chain facts match, *and* the mapping from contract
  to issuer has been confirmed against the issuer's own documentation.
- **`rpc-only`** — the on-chain facts have been independently verified by
  reading the chain directly; confirmation against issuer documentation is
  still pending.
- **`dune-only`** — sourced from Dune Analytics query results, not from a
  direct RPC read.

**194 records are `rpc-only` and 9 are `verified`.** The first 192
(2026-09-02) came from the rwa.xyz platform catalog and were then verified
on-chain: name, symbol, decimals, and supply were read live from the
contract, and each contract's bytecode hash was recorded. GLD and SHY
(2026-09-09) were found by a scan of mints to Robinhood's emission treasury
and read on-chain the same way. The 9 added since 2026-10-26 (ZETA, V, JPM,
MCD, GDX, PYPL, BMNR, DIS, UBER) were also read on-chain, and their mapping
comes from Robinhood's own published asset list
(`api.robinhood.com/rhj/assets`), so they are `verified`. The distinction is
not cosmetic: `rpc-only` means "the chain says this," not "the issuer
confirms this."

## Provenance

Every record carries one or more source URLs under `sources`, each with an
`as_of` date. `first_seen` records the date this registry first observed and
recorded the entry — it is **not** the token's launch or product-inception
date, which this registry does not attempt to track.

## Impostor taxonomy

`registry/data/known_impostors.json` classifies same-ticker contracts into
three categories:

- **`impostor`** — assigned only when the criterion is name- or
  branding-mimicry: the contract's on-chain name or symbol is designed to be
  mistaken for the registered token.
- **`unrelated`** — a legitimate, independent project that happens to share
  a ticker. This classification is always human-reviewed; it is never
  assigned automatically.
- **`unknown`** — everything that doesn't clearly fit either category above.

It holds 102 entries today: 13 `impostor` and 89 `unknown`.

One collider's on-chain name is withheld from this document because it is
offensive. Its address is preserved in full, so anyone can independently
read `name()` on that contract and verify the record for themselves. The
classification itself was made against the actual on-chain value, not
against the redacted placeholder.

## Emission mechanism

`emission_mechanism` is set to `treasury` only where mint-flow evidence
directly demonstrates it — a traced, conservation-of-mass-verified path from
mint events to a specific treasury address. That standard is now met for
**182 of the 203 tokens**. The other 21 are marked `unknown`: absence of
proof is recorded as `unknown`, never guessed as `treasury`.

## Regenerating the data

```
npm ci && npm run check
```

runs the test suite, the type checker, and the CSV export.

Each address was read on-chain (name, symbol, decimals, total supply,
bytecode) when it was added to the registry; `registry/src/verify.ts`
(`verifyToken`) is that reader, if you want to call it from code.

To re-check a token against the live chain yourself, the pegproof
observatory serves a read-only script per token. It only makes `eth_call`
reads over JSON-RPC (curl and bc) and prints each on-chain figure (supply,
multiplier, oracle) next to the value pegproof recorded, with MATCH,
DIFFERS or NOT CHECKED:

```
curl -sO https://pegproof.com/t/NVDA/verify.sh
less verify.sh   # read it first
sh verify.sh
```

## Disclaimer

This is an informational registry of read-only, publicly observable
on-chain data. It is not investment advice. It is not affiliated with
Robinhood or with any issuer whose tokens it catalogs. Every claim in this
registry is phrased as a verifiable on-chain fact, with the evidence and
source for that fact recorded alongside it — check the chain yourself if in
doubt.

## License

Code is licensed under [MIT](LICENSE). Data under `registry/data/` and
`registry/sources/` is licensed under
[CC-BY-4.0](https://creativecommons.org/licenses/by/4.0/); see
[LICENSE-DATA.md](LICENSE-DATA.md) for attribution details.
