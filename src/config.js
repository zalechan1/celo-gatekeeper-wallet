/**
 * Chain + project constants — Celo MAINNET only (chain 42220).
 *
 * Every address below is copied from an official source (Celo docs /
 * the hackathon brief), never derived or guessed.
 */

export const CHAIN_ID = 42220;
export const CHAIN_NAME = 'Celo Mainnet';
export const RPC_URL = 'https://forno.celo.org';
export const EXPLORER_URL = 'https://celoscan.io';

/** ERC-8004 registries on Celo mainnet (official Celo 8004 guide). */
export const IDENTITY_REGISTRY = '0x8004A169FB4a3325136EB29fA0ceB6D2e539a432';
export const REPUTATION_REGISTRY = '0x8004BAa17C55a88189AE136b182e5fdA19dE9b63';

/** Well-known tokens on Celo mainnet (docs.celo.org stablecoin contracts). */
export const TOKENS = {
  USDT: {
    symbol: 'USD₮',
    address: '0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e',
    decimals: 6,
  },
  USDC: {
    symbol: 'USDC',
    address: '0xcebA9300f2b948710d2653dD7B07f33A8B32118C',
    decimals: 6,
  },
  CELO: {
    symbol: 'CELO',
    address: '0x471EcE3750Da237f93B8E339c536989b8978a438',
    decimals: 18,
  },
};

export function tokenByAddress(address) {
  const needle = String(address).toLowerCase();
  return Object.values(TOKENS).find((t) => t.address.toLowerCase() === needle) || null;
}

/**
 * The attribution tag ASSIGNED to this project when it was registered on
 * Loops House (recorded verbatim at registration time, before the first
 * transaction — see src/attribution.js for why this must never be
 * "re-derived" from the repo name).
 */
export const ATTRIBUTION_TAG = 'celo_ed160ac7c3f6';

/** Project wallets (public addresses). Agent wallet == payout wallet for now. */
export const AGENT_WALLET = '0x2B7AC7351f4735674189472dE3e4cBc632eE2053';
export const PAYOUT_WALLET = '0x2B7AC7351f4735674189472dE3e4cBc632eE2053';

export const GITHUB_REPO = 'zalechan1/celo-gatekeeper-wallet';
