/**
 * ERC-8004 agent identity — registration file + on-chain registration.
 *
 * Every project in this hackathon MUST register its agent in the ERC-8004
 * Identity Registry on Celo mainnet (chain 42220). There is no fee — gas
 * only, and the faucet grant (0.25 CELO) covers it.
 *
 * Flow (official Celo 8004 guide):
 *   1. Build the registration file (JSON) below and host it at an HTTPS
 *      URL, IPFS, or as a data: URI (toDataUri()).
 *   2. The agent wallet calls register(agentURI) → mints the identity NFT.
 *   3. Read the agentId from the receipt's Registered event (never trust
 *      a simulated return value).
 *   4. Add registrations:[{agentId, agentRegistry}] to the file; if the
 *      URI changed, call setAgentURI(agentId, newURI).
 *
 * Signing stays with the human's wallet: registerAgent() takes a viem
 * WalletClient/PublicClient pair supplied by the operator. This module
 * never sees a private key. Gas is paid from the agent wallet — for this
 * project that is the faucet-funded wallet in config.js.
 */
import { IDENTITY_REGISTRY, CHAIN_ID } from './config.js';

export const IDENTITY_REGISTRY_ABI = [
  {
    type: 'function',
    name: 'register',
    stateMutability: 'nonpayable',
    inputs: [{ name: 'agentURI', type: 'string' }],
    outputs: [{ name: 'agentId', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'setAgentURI',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'agentId', type: 'uint256' },
      { name: 'newURI', type: 'string' },
    ],
    outputs: [],
  },
  {
    type: 'function',
    name: 'getAgentWallet',
    stateMutability: 'view',
    inputs: [{ name: 'agentId', type: 'uint256' }],
    outputs: [{ name: '', type: 'address' }],
  },
  {
    type: 'event',
    name: 'Registered',
    inputs: [
      { name: 'agentId', type: 'uint256', indexed: true },
      { name: 'agentURI', type: 'string', indexed: false },
      { name: 'owner', type: 'address', indexed: true },
    ],
  },
];

/** The CAIP-2 style registry identifier used inside the registration file. */
export function agentRegistryId() {
  return `eip155:${CHAIN_ID}:${IDENTITY_REGISTRY}`;
}

/**
 * Build the ERC-8004 registration file for Gatekeeper Wallet.
 * After registration, pass the issued agentId back in to produce the
 * final file (with the registrations[] entry filled).
 */
export function buildRegistrationFile({
  name = 'Gatekeeper Wallet',
  description = 'A policy-gated agentic wallet on Celo mainnet. An AI agent pays only inside a human-signed session grant (per-transaction cap, daily cap, contract+method allowlist, expiry). Over-limit payments wait for human approval; a kill switch halts everything. Every transaction carries the ERC-8021 attribution tag celo_ed160ac7c3f6.',
  image = '',
  webEndpoint = '',
  walletAddress,
  agentId = null,
  x402Support = false,
} = {}) {
  const services = [];
  if (webEndpoint) services.push({ name: 'web', endpoint: webEndpoint });
  if (walletAddress) {
    services.push({ name: 'agentWallet', endpoint: `eip155:${CHAIN_ID}:${walletAddress}` });
  }
  const file = {
    type: 'https://eips.ethereum.org/EIPS/eip-8004#registration-v1',
    name,
    description,
    ...(image ? { image } : {}),
    services,
    x402Support,
    active: true,
    registrations: agentId
      ? [{ agentId: Number(agentId), agentRegistry: agentRegistryId() }]
      : [],
    supportedTrust: ['reputation'],
  };
  return file;
}

/** Encode a registration file as a data: URI (accepted as agentURI). */
export function toDataUri(registrationFile) {
  const json = JSON.stringify(registrationFile);
  return 'data:application/json;base64,' + Buffer.from(json, 'utf8').toString('base64');
}

/** Decode a data: URI registration file back to an object. */
export function fromDataUri(uri) {
  if (!uri.startsWith('data:application/json;base64,')) {
    throw new Error('not a JSON data URI');
  }
  return JSON.parse(Buffer.from(uri.split(',')[1], 'base64').toString('utf8'));
}

/**
 * Extract the agentId from a register() transaction receipt by decoding
 * the Registered event. Falls back to the first indexed topic.
 */
export function agentIdFromReceipt(receipt, { decodeEventLog }) {
  for (const log of receipt.logs || []) {
    if (log.address.toLowerCase() !== IDENTITY_REGISTRY.toLowerCase()) continue;
    try {
      const decoded = decodeEventLog({
        abi: IDENTITY_REGISTRY_ABI,
        data: log.data,
        topics: log.topics,
      });
      if (decoded.eventName === 'Registered') return decoded.args.agentId;
    } catch {
      // not the Registered event — keep scanning
    }
    if (log.topics && log.topics.length > 1) {
      return BigInt(log.topics[1]);
    }
  }
  throw new Error('Registered event not found in receipt — registration may have failed');
}

/**
 * Register the agent on-chain. The operator supplies viem clients bound
 * to the human's wallet; this function only orchestrates the calls.
 *
 * @returns {{ hash: string, agentId: bigint }}
 */
export async function registerAgent({ walletClient, publicClient, account, agentURI }) {
  const { decodeEventLog } = await import('viem');
  const hash = await walletClient.writeContract({
    account,
    address: IDENTITY_REGISTRY,
    abi: IDENTITY_REGISTRY_ABI,
    functionName: 'register',
    args: [agentURI],
  });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') {
    throw new Error(`register() reverted (tx ${hash})`);
  }
  const agentId = agentIdFromReceipt(receipt, { decodeEventLog });
  return { hash, agentId };
}

/** Point an existing agentId at a new registration-file URI. */
export async function updateAgentURI({ walletClient, publicClient, account, agentId, newURI }) {
  const hash = await walletClient.writeContract({
    account,
    address: IDENTITY_REGISTRY,
    abi: IDENTITY_REGISTRY_ABI,
    functionName: 'setAgentURI',
    args: [BigInt(agentId), newURI],
  });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') {
    throw new Error(`setAgentURI() reverted (tx ${hash})`);
  }
  return { hash };
}
