/**
 * Policy gateway — the safety core, enforced in CODE, not in prompts.
 *
 * Adapted from the Inbox Gatekeeper policy engine (same author, Agentware
 * hackathon submission): deterministic decisions, hard limits, and
 * risk-tiering where anything beyond the line NEVER auto-executes — it
 * goes to the human approval queue. No LLM is consulted anywhere here.
 *
 * Decision outcomes:
 *   allow     — inside the signed session grant; may execute unattended
 *   approval  — plausible but beyond a soft line (per-tx cap or daily
 *               cap); a human must approve this exact payment first
 *   deny      — outside the grant entirely (revoked/expired session,
 *               token not granted, contract or method not allowlisted,
 *               kill switch on); no approval can resurrect it in-band —
 *               the human must issue a NEW grant
 *
 * Checks run in a fixed order, cheapest and most absolute first:
 *   kill switch → revoked → expired → token scope → contract allowlist →
 *   method allowlist → per-tx cap → daily cap.
 */
import { selectorOf } from './session.js';
import { tokenByAddress } from './config.js';

export const Outcome = {
  ALLOW: 'allow',
  APPROVAL: 'approval',
  DENY: 'deny',
};

export class PolicyGateway {
  constructor({ killSwitch } = {}) {
    this.killSwitch = killSwitch || null;
  }

  /**
   * @param {object} args
   * @param {SessionGrant} args.session
   * @param {SpendLedger}  args.ledger
   * @param {object}       args.intent  { to, token, amount(BigInt), data, memo }
   * @param {number}       args.now     unix seconds
   * @returns {{outcome: string, reasons: string[]}}
   */
  evaluate({ session, ledger, intent, now }) {
    const deny = (reason) => ({ outcome: Outcome.DENY, reasons: [reason] });
    const token = tokenByAddress(intent.token);
    const label = token ? token.symbol : intent.token;

    // 1. Kill switch — absolute.
    if (this.killSwitch && this.killSwitch.isTriggered) {
      return deny(`kill switch is ON (${this.killSwitch.reason || 'no reason given'}) — all execution halted`);
    }
    // 2. Revoked grant.
    if (session.revoked) {
      return deny(`session grant ${session.id} was revoked (${session.revokedReason || 'no reason given'})`);
    }
    // 3. Expired grant.
    if (session.isExpired(now)) {
      return deny(`session grant ${session.id} expired at ${new Date(session.expiresAt * 1000).toISOString()}`);
    }
    // 4. Token scope.
    const limits = session.limitsFor(intent.token);
    if (!limits) {
      return deny(`${label} is not covered by session grant ${session.id}`);
    }
    // 5 + 6. Contract and method allowlist.
    const selector = selectorOf(intent.data);
    const contractAllowed = session.allowlist.some(
      (e) => e.to === String(intent.to).toLowerCase(),
    );
    if (!contractAllowed) {
      return deny(`contract ${intent.to} is not on the session allowlist`);
    }
    if (!session.allowsCall(intent.to, selector)) {
      return deny(`method ${selector || '(none)'} on ${intent.to} is not on the session allowlist`);
    }
    // 7. Per-transaction cap → human approval.
    if (intent.amount > limits.perTxCap) {
      return {
        outcome: Outcome.APPROVAL,
        reasons: [
          `amount ${intent.amount} exceeds the per-transaction cap ${limits.perTxCap} (${label} base units) — human approval required`,
        ],
      };
    }
    // 8. Daily cap → human approval.
    const spent = ledger.spentToday(session.id, intent.token, now);
    if (spent + intent.amount > limits.perDayCap) {
      return {
        outcome: Outcome.APPROVAL,
        reasons: [
          `daily cap would be exceeded: already spent ${spent} + ${intent.amount} > cap ${limits.perDayCap} (${label} base units) — human approval required`,
        ],
      };
    }
    return {
      outcome: Outcome.ALLOW,
      reasons: [
        `within session grant ${session.id}: ${label} ${intent.amount} ≤ per-tx cap ${limits.perTxCap}, daily ${spent + intent.amount}/${limits.perDayCap}, contract+method allowlisted, grant valid until ${new Date(session.expiresAt * 1000).toISOString()}`,
      ],
    };
  }
}
