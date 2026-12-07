/**
 * Session grant — the mandate a human signs ONCE, in their wallet.
 *
 * This mirrors the Altana session-key model (Track 4): the human grants
 * an agent a session key scoped by
 *   - per-transaction cap        (per token)
 *   - rolling daily cap          (per token, UTC day)
 *   - contract + method allowlist (which contracts, which selectors)
 *   - expiry                     (unix seconds; after it, the key is dead)
 * and the grant can be revoked at any time. On Altana the same limits are
 * enforced on-chain by the smart wallet; this module is the agent-side
 * mirror that decides BEFORE anything is signed or sent, and produces
 * the human-readable record of what was granted.
 *
 * Amounts are BigInt base units of each token (see config TOKENS).
 */

export class SessionGrant {
  /**
   * @param {object} cfg
   * @param {string} cfg.id            grant identifier
   * @param {string} cfg.agent         agent / session-key address
   * @param {string} cfg.wallet        smart wallet the agent acts from
   * @param {object} cfg.tokenLimits   { [tokenAddress]: { perTxCap, perDayCap } } (BigInt base units)
   * @param {Array}  cfg.allowlist     [{ to, selectors: ['0xa9059cbb', ...] | '*' }]
   * @param {number} cfg.expiresAt     unix seconds
   * @param {string} [cfg.grantedBy]   human-readable grantor label
   */
  constructor({ id, agent, wallet, tokenLimits, allowlist, expiresAt, grantedBy = '' }) {
    this.id = id;
    this.agent = agent;
    this.wallet = wallet;
    this.tokenLimits = tokenLimits || {};
    this.allowlist = (allowlist || []).map((e) => ({
      to: e.to.toLowerCase(),
      selectors:
        e.selectors === '*' ? '*' : e.selectors.map((s) => s.toLowerCase()),
    }));
    this.expiresAt = expiresAt;
    this.grantedBy = grantedBy;
    this.revoked = false;
    this.revokedReason = '';
  }

  revoke(reason = 'revoked by owner') {
    this.revoked = true;
    this.revokedReason = reason;
  }

  isExpired(nowSeconds) {
    return nowSeconds >= this.expiresAt;
  }

  /** Token limits entry, or null when the token is outside the grant. */
  limitsFor(tokenAddress) {
    const needle = String(tokenAddress).toLowerCase();
    for (const [addr, limits] of Object.entries(this.tokenLimits)) {
      if (addr.toLowerCase() === needle) return limits;
    }
    return null;
  }

  /** True when (contract, selector) is on the allowlist. */
  allowsCall(to, selector) {
    const entry = this.allowlist.find((e) => e.to === String(to).toLowerCase());
    if (!entry) return false;
    if (entry.selectors === '*') return true;
    if (!selector) return false;
    return entry.selectors.includes(selector.toLowerCase());
  }

  describe() {
    return {
      id: this.id,
      agent: this.agent,
      wallet: this.wallet,
      grantedBy: this.grantedBy,
      expiresAt: this.expiresAt,
      expiresAtIso: new Date(this.expiresAt * 1000).toISOString(),
      revoked: this.revoked,
      allowlist: this.allowlist,
      tokenLimits: Object.fromEntries(
        Object.entries(this.tokenLimits).map(([addr, l]) => [
          addr,
          { perTxCap: l.perTxCap.toString(), perDayCap: l.perDayCap.toString() },
        ]),
      ),
    };
  }
}

/** Rolling spend ledger — per grant, per token, per UTC day. */
export class SpendLedger {
  constructor() {
    this._spent = new Map(); // `${grantId}|${token}|${yyyymmdd}` -> BigInt
  }

  static dayKey(nowSeconds) {
    return new Date(nowSeconds * 1000).toISOString().slice(0, 10);
  }

  _key(grantId, tokenAddress, nowSeconds) {
    return `${grantId}|${String(tokenAddress).toLowerCase()}|${SpendLedger.dayKey(nowSeconds)}`;
  }

  spentToday(grantId, tokenAddress, nowSeconds) {
    return this._spent.get(this._key(grantId, tokenAddress, nowSeconds)) || 0n;
  }

  record(grantId, tokenAddress, amount, nowSeconds) {
    const key = this._key(grantId, tokenAddress, nowSeconds);
    this._spent.set(key, (this._spent.get(key) || 0n) + amount);
  }
}

/** ERC-20 transfer(address,uint256) selector. */
export const ERC20_TRANSFER_SELECTOR = '0xa9059cbb';

/** Extract the 4-byte method selector from calldata ('0x' when none). */
export function selectorOf(data) {
  if (!data || data === '0x' || data.length < 10) return null;
  return data.slice(0, 10).toLowerCase();
}
