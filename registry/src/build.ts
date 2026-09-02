import type { Address, Candidate, Classification, ImpostorRecord, OnchainFacts, RegistryRecord, Verification } from './types.js';

// Generic suffix words that appear in official names across many issuers/products (e.g.
// "NVIDIA • Robinhood Token") and therefore must never, alone, be treated as a brand word for
// mimicry purposes — otherwise any future collider whose name happens to contain one of these
// generic words (e.g. "Some Random Token") would be auto-labeled an impostor of every official
// record that also uses that generic word.
const GENERIC_BRAND_WORDS = new Set(['coin', 'token', 'stock', 'shares']);

/** spec §5.1: 'impostor' ONLY under the mimicry criterion; anything else stays 'unknown'
 *  until a human review upgrades it to 'unrelated'. Automatic 'unrelated' is forbidden. */
export function classifyCollider(factName: string, officialName: string, ticker: string): 'impostor' | 'unknown' {
  const n = factName.trim().toLowerCase();
  const brandWords = officialName.toLowerCase().split(/\s+/).filter(w => w.length >= 4); // e.g. ['nvidia','robinhood','token']
  if (n === ticker.trim().toLowerCase()) return 'impostor';
  if (brandWords.some(w => !GENERIC_BRAND_WORDS.has(w) && n.includes(w))) return 'impostor';
  return 'unknown';
}

/** Manual override for a specific address, bypassing classifyCollider entirely.
 *  Used (controller ruling 4) for candidates whose identity is too ambiguous for the
 *  mimicry heuristic to be trusted — never inferred automatically. */
export type ForcedClassification = { classification: Exclude<Classification, 'official'>; evidence: string };

export interface BuildInput {
  candidates: Candidate[];
  facts: Map<string, OnchainFacts>;                 // key: address.toLowerCase()
  treasuries: Record<string, { treasury_addresses: string[]; emission_mechanism: string; evidence: string }>;
  today: string;                                    // YYYY-MM-DD
  /** address.toLowerCase() -> forced classification, applied before classifyCollider (controller ruling 4). */
  forcedClassifications?: Record<string, ForcedClassification>;
  /** address.toLowerCase() -> verbatim error from the live verify attempt, surfaced into pending.json (controller ruling 6). */
  verifyErrors?: Record<string, string>;
}
export interface BuildOutput {
  records: RegistryRecord[];
  impostors: ImpostorRecord[];
  pending: { address: string; reason: string }[];
}

/** controller ruling 2: undefined seed ticker resolves from the on-chain symbol; a *defined*
 *  seed ticker that disagrees with the on-chain symbol is overridden by the symbol too — but the
 *  override is always logged to pending.json, never applied silently. */
function resolveTicker(
  seedTicker: string | undefined, onchainSymbol: string, address: Address, pending: BuildOutput['pending'],
): string {
  if (!seedTicker) return onchainSymbol;
  if (seedTicker.toUpperCase() !== onchainSymbol.toUpperCase()) {
    pending.push({ address, reason: `seed ticker ${seedTicker} != on-chain symbol ${onchainSymbol} — resolved to symbol` });
    return onchainSymbol;
  }
  return seedTicker;
}

/** Disclosed-redaction policy (controller ruling, post-Task-13): a candidate's live-verified
 *  on-chain name() is never hosted verbatim in the public data files when it is offensive.
 *  The address stays so anyone can verify the ground truth themselves — this is disclosure,
 *  not silent alteration: never-fabricate is honored because we say plainly that we redacted,
 *  and the raw value is one on-chain read away for anyone who wants it. Any candidate may carry
 *  `redactName` (registry/sources/*.json: `redact_name: true`); verbatim is restorable only by
 *  a human/controller flipping that flag back off.
 */
function redactedName(address: Address): string {
  return `[redacted — offensive on-chain name; verify via name() at ${address}]`;
}
function redactedEvidence(address: Address, officialName: string | undefined, officialAddress: Address | undefined): string {
  const officialPart = officialName && officialAddress
    ? `differs from official "${officialName}" (${officialAddress})`
    : 'differs from official (no official reference resolved)';
  return `on-chain name() redacted (offensive); ${officialPart}; verifiable on-chain at ${address}`;
}

export function buildRecords(input: BuildInput): BuildOutput {
  const records: RegistryRecord[] = [];
  const impostors: ImpostorRecord[] = [];
  const pending: BuildOutput['pending'] = [];

  const officials = input.candidates.filter(c => c.hintOfficial && c.ticker);
  const officialByTicker = new Map(officials.map(o => [o.ticker!.toUpperCase(), o]));

  for (const c of input.candidates) {
    const addrLower = c.address.toLowerCase();
    const f = input.facts.get(addrLower);
    if (!f) {
      const err = input.verifyErrors?.[addrLower];
      pending.push({ address: c.address, reason: err ? `verification failed: ${err}` : 'verification failed or not attempted' });
      continue;
    }

    if (c.hintOfficial) {
      const ticker = resolveTicker(c.ticker, f.symbol, c.address, pending);
      const t = input.treasuries[`${c.chainId}:${addrLower}`];
      // controller ruling 1: 'verified' only for docs-sourced candidates; nothing is docs-confirmed
      // yet (Task 12's docs.robinhood.com fetch failed), so every current 'catalog' entry is rpc-only.
      const verification: Verification = c.sourceClass === 'docs' ? 'verified' : 'rpc-only';
      const name = c.redactName ? redactedName(c.address) : f.name;
      records.push({
        // Neutral: no docs data was ever obtained for the underlying, so this must not claim
        // "per issuer docs" — the ticker itself is the only underlying-asset fact we actually have.
        ticker, name, underlying: `${ticker}`,
        issuer: c.chainId === 4663 ? 'robinhood' : 'robinhood-eu-classic',
        chain_id: c.chainId, address: c.address, decimals: f.decimals, standard: 'erc20',
        dividend_mechanism: c.chainId === 4663 ? { type: 'erc8056-ui-multiplier' } : null,
        emission_mechanism: (t?.emission_mechanism as RegistryRecord['emission_mechanism']) ?? 'unknown',
        treasury_addresses: (t?.treasury_addresses ?? []) as RegistryRecord['treasury_addresses'],
        oracle_feed: null,
        verification,
        status: 'active', first_seen: input.today,
        sources: [{ url: c.sourceUrl, as_of: input.today }],
      });
      continue;
    }

    const ticker = (c.ticker ?? f.symbol).toUpperCase();
    const official = officialByTicker.get(ticker);
    const forced = input.forcedClassifications?.[addrLower];

    if (forced) {
      const name = c.redactName ? redactedName(c.address) : f.name;
      const officialFacts = official ? input.facts.get(official.address.toLowerCase()) : undefined;
      const evidence = c.redactName
        ? redactedEvidence(c.address, officialFacts?.name, official?.address)
        : forced.evidence;
      impostors.push({
        ticker, name, chain_id: c.chainId, address: c.address,
        classification: forced.classification,
        ...(forced.classification === 'impostor' && official ? { mimics: official.address } : {}),
        evidence,
        sources: [{ url: c.sourceUrl, as_of: input.today }],
      });
      continue;
    }

    if (official) {
      const officialFacts = input.facts.get(official.address.toLowerCase());
      // classification always runs on the real on-chain name — redaction is a publish-time
      // display concern only, never an input to the mimicry heuristic itself.
      const classification = classifyCollider(f.name, officialFacts?.name ?? '', c.ticker ?? f.symbol);
      const name = c.redactName ? redactedName(c.address) : f.name;
      const evidence = c.redactName
        ? redactedEvidence(c.address, officialFacts?.name, official.address)
        : `name="${f.name}" vs official="${officialFacts?.name ?? '?'}" (${official.address})`;
      impostors.push({
        ticker, name, chain_id: c.chainId, address: c.address,
        classification,
        ...(classification === 'impostor' ? { mimics: official.address } : {}),
        evidence,
        sources: [{ url: c.sourceUrl, as_of: input.today }],
      });
      continue;
    }

    pending.push({ address: c.address, reason: 'no official reference for ticker; needs manual review' });
  }
  return { records, impostors, pending };
}
