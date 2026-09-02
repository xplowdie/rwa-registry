import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createPublicClient, http } from 'viem';
import { parseSeed, parseDuneCsv, dedupe } from '../src/candidates.js';
import { verifyToken } from '../src/verify.js';
import { buildRecords, type ForcedClassification } from '../src/build.js';
import { validateRegistry, validateImpostors } from '../src/validate.js';
import { RH_RPC } from '../src/chains.js';
import type { Address, OnchainFacts } from '../src/types.js';

// Fallback only — used for any seed entry that lacks its own per-entry `source` field.
// No docs.robinhood.com data was ever obtained (see registry/sources/seed-robinhood.json
// _source.docs_fetch); every current seed-robinhood.json entry carries its own truthful
// per-entry `source` (the rwa.xyz-catalog CDN icon URL it was actually extracted from), which
// parseSeed now prefers over this fallback. Never claim "docs.robinhood.com" here.
const seedUrl = 'registry/sources/seed-robinhood.json (rwa.xyz catalog, on-chain verified)';
const seed = parseSeed(await readFile(new URL('../sources/seed-robinhood.json', import.meta.url), 'utf8'), seedUrl);

// controller ruling 3: no Dune CSV exists for this run — build from seed + the curated collider list instead.
let dune: ReturnType<typeof parseDuneCsv> = [];
try {
  dune = parseDuneCsv(await readFile(new URL('../sources/dune-robinhood.csv', import.meta.url), 'utf8'), 'dune-rwa-dataset');
} catch { console.warn('no dune-robinhood.csv — building from seed + known-colliders only'); }

const collidersUrl = 'DexScreener search 2026-09-01, audit probes';
const colliders = parseSeed(
  await readFile(new URL('../sources/known-colliders.json', import.meta.url), 'utf8'), collidersUrl,
);

const candidates = dedupe([...dune, ...seed, ...colliders]).filter(c => c.chainId === 4663);
const client = createPublicClient({ transport: http(RH_RPC, { timeout: 20_000, batch: true }) });

// controller ruling 6: the RH public RPC 403s intermittently under load. CONCURRENCY=5 from the
// brief is too hot for 198 addresses — drop to 3, pace ~300ms between batches, and retry up to 2
// times per address, but only on transport errors (never on execution reverts).
const CONCURRENCY = 3;
const PACING_MS = 300;
const MAX_RETRIES = 2;

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

/** Walks an error's .cause chain looking for an HTTP/network-transport failure signature
 *  (RH RPC 403s, rate limiting, timeouts, connection resets) — as opposed to an execution-level
 *  revert or missing-function error, which is a real finding and must not be retried. */
function isRetryableTransportError(err: unknown): boolean {
  const seen = new Set<unknown>();
  let e: unknown = err;
  while (e && typeof e === 'object' && !seen.has(e)) {
    seen.add(e);
    const rec = e as Record<string, unknown>;
    const name = typeof rec.name === 'string' ? rec.name : '';
    const status = typeof rec.status === 'number' ? rec.status : undefined;
    const message = typeof rec.message === 'string' ? rec.message : '';
    if (['HttpRequestError', 'TimeoutError', 'SocketClosedError', 'WebSocketRequestError'].includes(name)) return true;
    if (status !== undefined && (status === 403 || status === 429 || status >= 500)) return true;
    if (/status:\s*40[39]\b|status:\s*429\b|status:\s*5\d\d\b/i.test(message)) return true;
    if (/timeout|timed out|ETIMEDOUT|ECONNRESET|ECONNREFUSED|EAI_AGAIN|fetch failed|network|socket hang up/i.test(message)) return true;
    e = rec.cause;
  }
  return false;
}

async function verifyWithRetry(address: Address): Promise<OnchainFacts> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      return await verifyToken(client, address);
    } catch (e) {
      lastErr = e;
      if (attempt < MAX_RETRIES && isRetryableTransportError(e)) {
        console.warn(`transport error on ${address}, retry ${attempt + 1}/${MAX_RETRIES}: ${String(e).slice(0, 120)}`);
        await sleep(300 * (attempt + 1));
        continue;
      }
      throw e;
    }
  }
  throw lastErr;
}

const facts = new Map<string, OnchainFacts>();
const verifyErrors: Record<string, string> = {};
for (let i = 0; i < candidates.length; i += CONCURRENCY) {
  const batch = candidates.slice(i, i + CONCURRENCY);
  await Promise.all(batch.map(async c => {
    try {
      facts.set(c.address.toLowerCase(), await verifyWithRetry(c.address));
    } catch (e) {
      const msg = String((e as Error)?.message ?? e).slice(0, 500);
      verifyErrors[c.address.toLowerCase()] = msg;
      console.warn(`verify failed ${c.address}: ${msg.slice(0, 120)}`);
    }
  }));
  console.log(`verified ${Math.min(i + CONCURRENCY, candidates.length)}/${candidates.length}`);
  if (i + CONCURRENCY < candidates.length) await sleep(PACING_MS);
}

const treasuries = JSON.parse(
  await readFile(new URL('../sources/treasuries.json', import.meta.url), 'utf8').catch(() => {
    console.warn('treasuries.json missing — all emission_mechanism will be unknown');
    return '{}';
  }));

// controller ruling 4: 0x72EAd0's identity is unresolved (static 1e9 supply, one-way distributor,
// absent from the 192-token catalog, no uiMultiplier — per the treasury-evidence correction
// recorded in registry/sources/treasuries.json for this address). classifyCollider's brand-word
// mimicry rule would otherwise call it an impostor of the official NVDA purely because its
// on-chain name contains "NVIDIA" — that heuristic is deliberately bypassed here to avoid
// mislabeling a contract that may be issuer-origin.
const forcedClassifications: Record<string, ForcedClassification> = {
  '0x72ead0c700f07b645a8f91badd82be5c545b9d37': {
    classification: 'unknown',
    evidence:
      'identity unresolved — static 1e9 supply, one-way distributor 0xcbf0e9cc..., absent from 192-catalog, ' +
      'no uiMultiplier; possibly a legacy Robinhood product (see this registry\'s treasuries.json entry for the ' +
      'on-chain evidence and correction rationale); ' +
      'mimicry heuristic deliberately bypassed to avoid mislabeling a possible issuer-origin contract',
  },
};

const today = new Date().toISOString().slice(0, 10);
const out = buildRecords({ candidates, facts, treasuries, today, forcedClassifications, verifyErrors });

const reg = validateRegistry(out.records);
const imp = validateImpostors(out.impostors);
if (!reg.ok || !imp.ok) { console.error(reg.errors, imp.errors); process.exit(1); }

await mkdir(new URL('../data/', import.meta.url), { recursive: true });
const j = (x: unknown) => JSON.stringify(x, null, 2) + '\n';
await writeFile(new URL('../data/robinhood-chain.json', import.meta.url), j(out.records));
await writeFile(new URL('../data/known_impostors.json', import.meta.url), j(out.impostors));
await writeFile(new URL('../data/pending.json', import.meta.url), j(out.pending));
console.log(`records=${out.records.length} impostors=${out.impostors.length} pending=${out.pending.length}`);
