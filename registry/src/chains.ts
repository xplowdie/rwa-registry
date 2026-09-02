export const RH_CHAIN_ID = 4663;
export const ARB_CHAIN_ID = 42161;
export const RH_RPC = 'https://rpc.mainnet.chain.robinhood.com';
export const ARB_RPC = 'https://arb1.arbitrum.io/rpc';
/** Our Multicall3 deployment on Robinhood Chain (Task 8). null = deploy blocked; use viem batch transport. */
export const RH_MULTICALL3: `0x${string}` | null = null; // replace with deployed address, or leave null if blocked
/** Canonical Multicall3, pre-deployed on Arbitrum One (verified absent on RH chain 2026-09-01). */
export const ARB_MULTICALL3 = '0xcA11bde96ACb173BB3F0AA70dC13f45C567cd3E2' as const;
