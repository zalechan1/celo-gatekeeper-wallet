/**
 * GatekeeperWallet — the agent's "hand".
 *
 * The agent proposes payments; this class is the ONLY thing that can turn
 * a proposal into a transaction, and it enforces the whole model:
 *
 *   propose(intent)
 *     → policy gateway evaluates against the signed session grant
 *     → allow:    build calldata, append the ERC-8021 attribution suffix,
 *                 dispatch through the injected transport, record spend
 *     → approval: park the exact intent in the human approval queue
 *     → deny:     refuse, with the reason in the audit trail
 *
 *   approveAndSend(queueId)
 *     → re-checks policy (a grant revoked or expired since queueing
 *       still blocks execution), then sends through the SAME path.
 *
 * Unbypassable tagging: the private #execute() is the single call site of
 * transport.send(), and it always routes calldata through withTag().
 * There is deliberately no sendRaw / no escape hatch.
 *
 * Transports are injected. MockTransport runs the whole flow locally with
 * no chain and no keys. ViemTransport submits on Celo mainnet through a
 * caller-supplied signer callback — the signing itself stays in the
 * human's wallet (MetaMask / Altana); this repo never holds a private key.
 */
import crypto from 'node:crypto';
import { PolicyGateway, Outcome } from './policy.js';
import { SpendLedger, ERC20_TRANSFER_SELECTOR } from './session.js';
import { assertTagReady, withTag, dataHasTag } from './attribution.js';
import { tokenByAddress } from './config.js';

/** Encode an ERC-20 transfer(address,uint256) call. */
export function buildTransferData(recipient, amount) {
  const to = String(recipient).toLowerCase().replace('0x', '').padStart(64, '0');
  const value = amount.toString(16).padStart(64, '0');
  return ERC20_TRANSFER_SELECTOR + to + value;
}

/** Deterministic local transport — records everything, touches no chain. */
export class MockTransport {
  constructor() {
    this.sent = [];
  }

  async send({ from, to, value, data }) {
    const n = this.sent.length + 1;
    const hash = '0x' + crypto.createHash('sha256').update(`mock-tx-${n}`).digest('hex');
    this.sent.push({ from, to, value, data, hash });
    return { hash };
  }
}

/**
 * Mainnet transport. `signAndSend` is supplied by the operator's wallet
 * stack (e.g. a viem WalletClient bound to the human's account) and must
 * return the transaction hash. Keeping the signer outside this class is
 * what keeps keys out of the repo.
 */
export class ViemTransport {
  constructor({ signAndSend }) {
    if (typeof signAndSend !== 'function') {
      throw new Error('ViemTransport needs a signAndSend(tx) callback from the operator wallet');
    }
    this._signAndSend = signAndSend;
  }

  async send(tx) {
    const hash = await this._signAndSend(tx);
    return { hash };
  }
}

export class GatekeeperWallet {
  constructor({ session, transport, audit = null, approvals = null, killSwitch = null }) {
    assertTagReady(); // a wallet that cannot prove its tag must not exist
    this.session = session;
    this.transport = transport;
    this.audit = audit;
    this.approvals = approvals;
    this.killSwitch = killSwitch;
    this.policy = new PolicyGateway({ killSwitch });
    this.ledger = new SpendLedger();
  }

  _now() {
    return Math.floor(Date.now() / 1000);
  }

  /**
   * Build a payment intent for an ERC-20 transfer.
   * @param {{token: string, recipient: string, amount: bigint, memo?: string}} p
   */
  paymentIntent({ token, recipient, amount, memo = '' }) {
    return {
      to: token, // the token contract is the call target
      token,
      recipient,
      amount,
      data: buildTransferData(recipient, amount),
      value: 0n,
      memo,
    };
  }

  /** Evaluate + (maybe) execute a payment intent. Never throws on deny. */
  async propose(intent, { now = this._now() } = {}) {
    const token = tokenByAddress(intent.token);
    const label = token ? token.symbol : intent.token;
    this.audit?.record('intent', {
      to: intent.to,
      token: intent.token,
      token_symbol: label,
      recipient: intent.recipient || null,
      amount: intent.amount.toString(),
      memo: intent.memo || '',
    });

    const decision = this.policy.evaluate({
      session: this.session,
      ledger: this.ledger,
      intent,
      now,
    });
    this.audit?.record('policy_decision', {
      outcome: decision.outcome,
      reasons: decision.reasons,
      amount: intent.amount.toString(),
      token_symbol: label,
    });

    if (decision.outcome === Outcome.DENY) {
      return { status: 'denied', reasons: decision.reasons };
    }
    if (decision.outcome === Outcome.APPROVAL) {
      if (!this.approvals) {
        return { status: 'approval_required', reasons: decision.reasons, queueId: null };
      }
      const entry = this.approvals.add({
        intent: { ...intent, amount: intent.amount.toString(), value: '0' },
        reason: decision.reasons.join('; '),
      });
      this.audit?.record('approval_queued', { queue_id: entry.queue_id, reasons: decision.reasons });
      return { status: 'approval_required', reasons: decision.reasons, queueId: entry.queue_id };
    }
    return this.#execute(intent, { now, via: 'auto' });
  }

  /**
   * Execute a previously queued intent after a human approved it.
   * Policy is re-evaluated: approval lifts the cap checks only — a
   * revoked/expired grant or an engaged kill switch still blocks.
   */
  async approveAndSend(queueId, { by = 'owner', now = this._now() } = {}) {
    if (!this.approvals) throw new Error('no approval queue configured');
    const entry = this.approvals.get(queueId);
    if (!entry) return { status: 'not_found', queueId };
    if (entry.status !== 'pending') return { status: entry.status, queueId };

    const intent = {
      ...entry.intent,
      amount: BigInt(entry.intent.amount),
      value: 0n,
    };
    const decision = this.policy.evaluate({
      session: this.session,
      ledger: this.ledger,
      intent,
      now,
    });
    if (decision.outcome === Outcome.DENY) {
      this.approvals.decide(queueId, 'rejected', { by: 'policy-recheck', result: decision.reasons.join('; ') });
      this.audit?.record('approval_blocked_on_recheck', { queue_id: queueId, reasons: decision.reasons });
      return { status: 'denied', reasons: decision.reasons, queueId };
    }
    this.approvals.decide(queueId, 'approved', { by });
    this.audit?.record('approval_granted', { queue_id: queueId, by });
    const result = await this.#execute(intent, { now, via: 'approved' });
    if (result.status === 'sent') this.approvals.setResult(queueId, result.hash);
    return { ...result, queueId };
  }

  /** THE send path. Private, single, always tagged. */
  async #execute(intent, { now, via }) {
    if (this.killSwitch) this.killSwitch.check(); // throws KillSwitchTriggered
    assertTagReady();
    const data = withTag(intent.data);
    if (!dataHasTag(data)) {
      throw new Error('internal error: tagged calldata failed verification — refusing to send');
    }
    const tx = {
      from: this.session.wallet,
      to: intent.to,
      value: intent.value || 0n,
      data,
    };
    this.audit?.record('send', { via, to: tx.to, from: tx.from, amount: intent.amount.toString() });
    const { hash } = await this.transport.send(tx);
    this.ledger.record(this.session.id, intent.token, intent.amount, now);
    this.audit?.record('sent', { via, hash, amount: intent.amount.toString() });
    return { status: 'sent', hash, via };
  }
}
