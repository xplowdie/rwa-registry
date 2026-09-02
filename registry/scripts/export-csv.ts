import { readFile, writeFile } from 'node:fs/promises';
import type { RegistryRecord } from '../src/types.js';

const records = JSON.parse(await readFile(new URL('../data/robinhood-chain.json', import.meta.url), 'utf8')) as RegistryRecord[];
const cols = ['ticker','name','issuer','chain_id','address','decimals','emission_mechanism',
              'treasury_addresses','verification','status','first_seen'] as const;
const esc = (v: unknown) => { const s = Array.isArray(v) ? v.join('|') : String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const csv = [cols.join(','), ...records.map(r => cols.map(c => esc(r[c])).join(','))].join('\n') + '\n';
await writeFile(new URL('../data/robinhood-chain.csv', import.meta.url), csv);
console.log(`wrote ${records.length} rows`);
