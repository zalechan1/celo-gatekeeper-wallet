/**
 * Attribution — ERC-8021 tagging of EVERY transaction this wallet sends.
 *
 * The tag is the one ASSIGNED by Loops House at project registration:
 *   celo_ed160ac7c3f6
 *
 * ⚠️ Do NOT replace it with a self-derived code. The official SDK's
 * codeFromRepo('zalechan1/celo-gatekeeper-wallet') returns
 * 'celo_8cd1cdd0d101' — a DIFFERENT value. The hackathon brief calls this
 * the most common way builders score zero: a self-derived code looks
 * right on-chain but is never counted. The assigned code wins, always.
 *
 * Design rule (unbypassable): GatekeeperWallet has exactly one send path,
 * and that path calls withTag() before dispatch. There is no public
 * method that submits calldata without the suffix, and assertTagReady()
 * runs at construction time and again before every single send.
 */
import {
  toDataSuffix,
  fromDataSuffix,
  verifyTx,
  codeFromRepo,
} from '@celo/attribution-tags';
import { ATTRIBUTION_TAG, GITHUB_REPO } from './config.js';

export const TAG = ATTRIBUTION_TAG;

/** The ERC-8021 suffix bytes for the assigned tag (schema 0). */
export const TAG_SUFFIX = toDataSuffix(TAG);

/** What the repo name alone would derive — kept for the warning report. */
export const REPO_DERIVED_CODE = codeFromRepo(GITHUB_REPO);

function strip0x(hex) {
  return hex.startsWith('0x') ? hex.slice(2) : hex;
}

/**
 * Startup / pre-send assertion: the suffix we are about to append must
 * decode back to exactly the assigned tag. Throws otherwise — a wallet
 * that cannot prove its tag is ready must not send anything.
 */
export function assertTagReady() {
  const decoded = fromDataSuffix(TAG_SUFFIX);
  if (!decoded || !decoded.codes.includes(TAG)) {
    throw new Error(
      `attribution tag not ready: suffix decodes to ${JSON.stringify(decoded)}, expected code ${TAG}`,
    );
  }
  return true;
}

/** Append the ERC-8021 suffix to calldata. The ONLY way tx data leaves. */
export function withTag(data = '0x') {
  assertTagReady();
  const body = strip0x(data || '0x');
  return '0x' + body + strip0x(TAG_SUFFIX);
}

/** True when calldata ends with a suffix that decodes to our tag. */
export function dataHasTag(data) {
  if (!data || data === '0x') return false;
  const suffixHex = '0x' + strip0x(data).slice(-strip0x(TAG_SUFFIX).length);
  if (suffixHex.length !== TAG_SUFFIX.length) return false;
  const decoded = fromDataSuffix(suffixHex);
  return Boolean(decoded && decoded.codes.includes(TAG));
}

/**
 * Post-send verification against a live chain client (viem PublicClient
 * or anything with getTransaction). Mirrors the official guidance: after
 * the first tagged transaction, verify on-chain that the code is really
 * there. Returns true only when the tx input carries the assigned tag.
 */
export async function verifyTaggedTx(client, hash) {
  const decoded = await verifyTx({ client, hash });
  return Boolean(decoded && decoded.codes.includes(TAG));
}

/** Human-readable report used by the demo and the README. */
export function tagReport() {
  return {
    assignedTag: TAG,
    repoDerivedCode: REPO_DERIVED_CODE,
    derivedMatchesAssigned: REPO_DERIVED_CODE === TAG,
    warning:
      REPO_DERIVED_CODE === TAG
        ? null
        : 'Repo-derived code differs from the assigned code. The ASSIGNED code is used; the derived value is never sent.',
  };
}
