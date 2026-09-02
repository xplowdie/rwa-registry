import { keccak256, parseAbi, type PublicClient } from 'viem';
import type { Address, OnchainFacts } from './types.js';

const erc20 = parseAbi([
  'function name() view returns (string)',
  'function symbol() view returns (string)',
  'function decimals() view returns (uint8)',
  'function totalSupply() view returns (uint256)',
]);

export async function verifyToken(client: PublicClient, address: Address): Promise<OnchainFacts> {
  const [code, block] = await Promise.all([client.getCode({ address }), client.getBlockNumber()]);
  if (!code || code === '0x') throw new Error(`no contract code at ${address}`);
  const [name, symbol, decimals, totalSupply] = await Promise.all([
    client.readContract({ address, abi: erc20, functionName: 'name' }),
    client.readContract({ address, abi: erc20, functionName: 'symbol' }),
    client.readContract({ address, abi: erc20, functionName: 'decimals' }),
    client.readContract({ address, abi: erc20, functionName: 'totalSupply' }),
  ]);
  return {
    address, name, symbol, decimals: Number(decimals),
    totalSupply: totalSupply.toString(), bytecodeHash: keccak256(code), asOfBlock: block.toString(),
  };
}
