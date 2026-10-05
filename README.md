# rwa-registry

An on-chain-verified registry of tokenized-stock contracts.

**v0 scope:** Robinhood Chain (chain id `4663`), 192 current-generation tokens.

Each record states which on-chain contract corresponds to which
tokenized-stock product, how that correspondence was verified, and by what
method — so the confidence level behind every entry is explicit rather than
assumed.

## Live data: pegproof

This registry is the reference set behind **[pegproof.com](https://pegproof.com)**, a public
observatory that tracks the tokens in this registry in near real time. It records mints,
burns and supply changes from on-chain event logs. It also reconciles reported supply against
the event ledger and records an incident whenever the two diverge.

- **Free, citable data:** [`/v1/series`](https://pegproof.com/v1/series) and `/v1/series/{ticker}`
  return JSON with a ready-made citation block (CC-BY-4.0, same as the data here).
- **Per-token pages:** e.g. [pegproof.com/t/NVDA](https://pegproof.com/t/NVDA).
- **Detailed API:** paid per request via [x402](https://x402.org) (USDC on Base,
  $0.002–$0.01 per call), documented at [pegproof.com/docs](https://pegproof.com/docs).

Figures come straight from the chain (chain ID `4663`); nothing is sourced from the issuer.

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

**v0 records are all `rpc-only`.** The candidate list was sourced from the
rwa.xyz platform catalog, and every entry was then independently verified
on-chain: name, symbol, decimals, and supply were read live from the
contract, and each contract's bytecode hash was recorded. No entry in this
release is marked `verified` — that requires cross-checking against issuer
documentation, which has not yet been done for any of these 192 tokens. The
distinction is not cosmetic: `rpc-only` means "the chain says this," not
"the issuer confirms this."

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

One collider's on-chain name is withheld from this document because it is
offensive. Its address is preserved in full, so anyone can independently
read `name()` on that contract and verify the record for themselves. The
classification itself was made against the actual on-chain value, not
against the redacted placeholder.

## Emission mechanism

`emission_mechanism` is set to `treasury` only where mint-flow evidence
directly demonstrates it — a traced, conservation-of-mass-verified path from
mint events to a specific treasury address. In v0, that standard is met for
**3 tokens**. Every other entry is honestly marked `unknown`: absence of
proof is recorded as `unknown`, never guessed as `treasury`.

## Regenerating the data

```
npm ci && npm run check
```

runs the test suite, the type checker, and the CSV export.

To re-verify every address against the live chain (rather than relying on
previously recorded results):

```
npx tsx registry/scripts/build-robinhood.ts
```

This makes a live RPC call per address and rebuilds the registry data from
that fresh read.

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
