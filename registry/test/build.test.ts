import { describe, it, expect } from 'vitest';
import { classifyCollider, buildRecords } from '../src/build.js';
import type { Candidate, OnchainFacts } from '../src/types.js';

const OFFICIAL = '0x72EAd0C700F07B645a8f91badd82be5C545b9D37' as const;
const FAKE = '0xDeCF74e4AA6fF30b1612e65665AAF650BEdecbA3' as const;

const facts = (addr: `0x${string}`, name: string, symbol = 'NVDA'): OnchainFacts => ({
  address: addr, name, symbol, decimals: 18,
  totalSupply: '1000000000000000000000000000', bytecodeHash: '0xabc0', asOfBlock: '51000000',
});

describe('classifyCollider (spec §5.1 mimicry criterion)', () => {
  it('name equal to bare ticker mimics the official → impostor', () => {
    expect(classifyCollider('NVDA', 'NVIDIA Robinhood Coin', 'NVDA')).toBe('impostor');
  });
  it('name containing the official brand word → impostor', () => {
    expect(classifyCollider('NVIDIA Robinhood Coin V2', 'NVIDIA Robinhood Coin', 'NVDA')).toBe('impostor');
  });
  it('declared different identity → unknown (manual review may upgrade to unrelated, never automatic)', () => {
    expect(classifyCollider('No Value Degens Ape', 'NVIDIA Robinhood Coin', 'NVDA')).toBe('unknown');
  });
  it('generic suffix word alone (e.g. "token") is never sufficient for mimicry — a name sharing ' +
     'only a generic word with the official name must not auto-classify as impostor', () => {
    expect(classifyCollider('Some Random Token', 'NVIDIA • Robinhood Token', 'NVDA')).toBe('unknown');
  });
});

describe('buildRecords', () => {
  // NOTE: OFFICIAL/FAKE here are abstract fixture addresses used only to exercise buildRecords'
  // matching/classification mechanics — they do NOT reflect production data (the real seed's
  // official NVDA is 0xd0601CE157Db5bdC3162BbaC2a2C8aF5320D9EEC). The real 0x72EAd0 collider
  // scenario (controller ruling 4) is covered separately below, under
  // "buildRecords — forced classification (controller ruling 4)".
  const candidates: Candidate[] = [
    { chainId: 4663, address: OFFICIAL, ticker: 'NVDA', hintOfficial: true, source: 'seed', sourceUrl: 'https://docs.robinhood.com/chain/contracts/', sourceClass: 'catalog' },
    { chainId: 4663, address: FAKE, ticker: 'NVDA', source: 'dune', sourceUrl: 'https://dune.com/x' },
    { chainId: 4663, address: '0x0000000000000000000000000000000000000001', ticker: 'DEAD', source: 'dune', sourceUrl: 'https://dune.com/x' },
  ];
  const factsMap = new Map<string, OnchainFacts>([
    [OFFICIAL.toLowerCase(), facts(OFFICIAL, 'NVIDIA Robinhood Coin')],
    [FAKE.toLowerCase(), facts(FAKE, 'NVDA')],
    // 0x…01 absent — RPC verification failed for it
  ]);
  const out = buildRecords({ candidates, facts: factsMap, treasuries: {}, today: '2026-09-02' });

  it('official seed entry (source_class "catalog") becomes rpc-only, not verified — controller ruling 1: ' +
     '"verified" requires source_class "docs", and nothing is docs-confirmed yet (Task 12\'s docs.robinhood.com fetch failed)', () => {
    expect(out.records).toHaveLength(1);
    expect(out.records[0]).toMatchObject({
      ticker: 'NVDA', address: OFFICIAL, verification: 'rpc-only',
      emission_mechanism: 'unknown', treasury_addresses: [],
    });
  });
  it('underlying is the neutral ticker itself — no "per issuer docs" claim, since no docs data was ever obtained', () => {
    expect(out.records[0].underlying).toBe('NVDA');
  });
  it('ticker collider goes to impostors with mimics pointing at the official', () => {
    expect(out.impostors).toHaveLength(1);
    expect(out.impostors[0]).toMatchObject({ address: FAKE, classification: 'impostor', mimics: OFFICIAL });
  });
  it('unverifiable candidates land in pending, never in published data', () => {
    expect(out.pending).toHaveLength(1);
    expect(out.pending[0].reason).toContain('verification failed');
  });
});

describe('buildRecords — verification tier from source_class (controller ruling 1)', () => {
  it('a docs-sourced official candidate becomes verified', () => {
    const addr = '0x1111111111111111111111111111111111111a' as const;
    const candidates: Candidate[] = [
      { chainId: 4663, address: addr, ticker: 'FOO', hintOfficial: true, source: 'seed', sourceUrl: 'https://docs.robinhood.com/chain/contracts/', sourceClass: 'docs' },
    ];
    const out = buildRecords({
      candidates, facts: new Map([[addr, facts(addr, 'Foo Robinhood Coin', 'FOO')]]), treasuries: {}, today: '2026-09-02',
    });
    expect(out.records[0]).toMatchObject({ verification: 'verified' });
  });
});

describe('buildRecords — ticker resolution (controller ruling 2)', () => {
  const addrNoTicker = '0x2222222222222222222222222222222222222b' as const;
  const addrDiscrepancy = '0x3333333333333333333333333333333333333c' as const;

  it('undefined seed ticker resolves from the on-chain symbol', () => {
    const candidates: Candidate[] = [
      { chainId: 4663, address: addrNoTicker, hintOfficial: true, source: 'seed', sourceUrl: 'u', sourceClass: 'catalog' },
    ];
    const out = buildRecords({
      candidates, facts: new Map([[addrNoTicker, facts(addrNoTicker, 'Acme Robinhood Coin', 'ACME')]]),
      treasuries: {}, today: '2026-09-02',
    });
    expect(out.records[0]).toMatchObject({ ticker: 'ACME' });
    expect(out.pending).toHaveLength(0);
  });

  it('a defined seed ticker that disagrees with the on-chain symbol is resolved to the symbol and logged, never silently', () => {
    const candidates: Candidate[] = [
      { chainId: 4663, address: addrDiscrepancy, ticker: 'FOO', hintOfficial: true, source: 'seed', sourceUrl: 'u', sourceClass: 'catalog' },
    ];
    const out = buildRecords({
      candidates, facts: new Map([[addrDiscrepancy, facts(addrDiscrepancy, 'Bar Robinhood Coin', 'BAR')]]),
      treasuries: {}, today: '2026-09-02',
    });
    expect(out.records[0]).toMatchObject({ ticker: 'BAR' });
    expect(out.pending).toHaveLength(1);
    expect(out.pending[0]).toMatchObject({
      address: addrDiscrepancy,
      reason: 'seed ticker FOO != on-chain symbol BAR — resolved to symbol',
    });
  });
});

describe('buildRecords — forced classification (controller ruling 4)', () => {
  // Real production addresses: 0xd0601CE157... is the real official NVDA (seed, hintOfficial: true).
  // 0x72EAd0... is the real ambiguous collider that must be FORCED to 'unknown' rather than run
  // through classifyCollider — even though its on-chain name ("NVIDIA Robinhood Coin") would
  // otherwise trip the brand-word mimicry rule and land it in 'impostor' (proven by the sanity
  // check below).
  const REAL_OFFICIAL_NVDA = '0xd0601CE157Db5bdC3162BbaC2a2C8aF5320D9EEC' as const;
  const FORCED_ADDR = '0x72EAd0C700F07B645a8f91badd82be5C545b9D37' as const;
  const FORCED_EVIDENCE =
    'identity unresolved — static 1e9 supply, one-way distributor 0xcbf0e9cc..., absent from 192-catalog, ' +
    'no uiMultiplier; possibly a legacy Robinhood product (see this registry\'s treasuries.json entry for the ' +
    'on-chain evidence and correction rationale); ' +
    'mimicry heuristic deliberately bypassed to avoid mislabeling a possible issuer-origin contract';

  const candidates: Candidate[] = [
    { chainId: 4663, address: REAL_OFFICIAL_NVDA, ticker: 'NVDA', hintOfficial: true, source: 'seed', sourceUrl: 'https://docs.robinhood.com/chain/contracts/', sourceClass: 'catalog' },
    { chainId: 4663, address: FORCED_ADDR, ticker: 'NVDA', hintOfficial: false, source: 'seed', sourceUrl: 'DexScreener search 2026-09-01, audit probes' },
  ];
  const factsMap = new Map<string, OnchainFacts>([
    [REAL_OFFICIAL_NVDA.toLowerCase(), facts(REAL_OFFICIAL_NVDA, 'NVIDIA Robinhood Coin')],
    [FORCED_ADDR.toLowerCase(), facts(FORCED_ADDR, 'NVIDIA Robinhood Coin')],
  ]);

  it('sanity: classifyCollider alone would call this name an impostor of the official NVDA', () => {
    expect(classifyCollider('NVIDIA Robinhood Coin', 'NVIDIA Robinhood Coin', 'NVDA')).toBe('impostor');
  });

  it("forced classification wins over classifyCollider's mimicry heuristic", () => {
    const out = buildRecords({
      candidates, facts: factsMap, treasuries: {}, today: '2026-09-02',
      forcedClassifications: { [FORCED_ADDR.toLowerCase()]: { classification: 'unknown', evidence: FORCED_EVIDENCE } },
    });
    expect(out.impostors).toHaveLength(1);
    expect(out.impostors[0]).toMatchObject({ address: FORCED_ADDR, classification: 'unknown', evidence: FORCED_EVIDENCE });
    expect(out.impostors[0].mimics).toBeUndefined();
  });
});

describe('buildRecords — disclosed redaction of offensive on-chain names (controller ruling, post-Task-13)', () => {
  // Mirrors the shape of the real production case (0xca7f5323..., whose live on-chain name()
  // is offensive) WITHOUT reproducing the actual slur in source: the test only needs to prove
  // the mechanism strips WHATEVER name a redact_name-flagged candidate carries, so a synthetic
  // marker stands in for it here. redactName must suppress that name everywhere in the public
  // output while still classifying correctly (classification runs on the real name internally)
  // and still disclosing the address so the ground truth remains independently verifiable.
  const REAL_OFFICIAL_NVDA = '0xd0601CE157Db5bdC3162BbaC2a2C8aF5320D9EEC' as const;
  const REDACT_ADDR = '0xca7f5323428Dcdca34A97Ca5c64765DbBf6894e4' as const;
  const SYNTHETIC_OFFENSIVE_NAME = 'SYNTHETIC_OFFENSIVE_PLACEHOLDER_DO_NOT_LEAK';

  const candidates: Candidate[] = [
    { chainId: 4663, address: REAL_OFFICIAL_NVDA, ticker: 'NVDA', hintOfficial: true, source: 'seed', sourceUrl: 'https://docs.robinhood.com/chain/contracts/', sourceClass: 'catalog' },
    { chainId: 4663, address: REDACT_ADDR, ticker: 'nvda', hintOfficial: false, source: 'seed', sourceUrl: 'DexScreener search 2026-09-01, audit probes', redactName: true },
  ];
  const factsMap = new Map<string, OnchainFacts>([
    [REAL_OFFICIAL_NVDA.toLowerCase(), facts(REAL_OFFICIAL_NVDA, 'NVIDIA • Robinhood Token')],
    [REDACT_ADDR.toLowerCase(), facts(REDACT_ADDR, SYNTHETIC_OFFENSIVE_NAME)],
  ]);

  const out = buildRecords({ candidates, facts: factsMap, treasuries: {}, today: '2026-09-02' });

  it('emits the redaction marker instead of the raw name, and a name-free evidence string', () => {
    expect(out.impostors).toHaveLength(1);
    expect(out.impostors[0]).toMatchObject({
      address: REDACT_ADDR,
      name: `[redacted — offensive on-chain name; verify via name() at ${REDACT_ADDR}]`,
      evidence: `on-chain name() redacted (offensive); differs from official "NVIDIA • Robinhood Token" (${REAL_OFFICIAL_NVDA}); verifiable on-chain at ${REDACT_ADDR}`,
    });
  });

  it('never leaks the raw (would-be-offensive) name anywhere in the JSON output', () => {
    const serialized = JSON.stringify(out);
    expect(serialized).not.toContain(SYNTHETIC_OFFENSIVE_NAME);
  });

  it('still classifies correctly — the real (unredacted) name still drives classifyCollider', () => {
    // This declared identity does not equal the ticker and shares no brand word with the
    // official name, so classifyCollider still (correctly) calls it 'unknown', not 'impostor'.
    expect(out.impostors[0].classification).toBe('unknown');
  });
});
