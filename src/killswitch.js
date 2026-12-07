/**
 * Kill switch — one action halts ALL execution.
 *
 * Adapted from the Inbox Gatekeeper project (same author, Agentware
 * hackathon submission): src/killswitch.py. Two triggers:
 *   1. In-process: killSwitch.trigger(reason)
 *   2. File-based: creating the kill file (default: ./STOP) is picked up
 *      before every evaluation and every send.
 *
 * It is a plain flag plus a file check: no model, no prompt, no ambiguity.
 */
import fs from 'node:fs';

export class KillSwitchTriggered extends Error {
  constructor(reason) {
    super(reason || 'kill switch triggered');
    this.name = 'KillSwitchTriggered';
  }
}

export class KillSwitch {
  constructor(killFile = null) {
    this._triggered = false;
    this._reason = '';
    this._killFile = killFile;
  }

  trigger(reason = 'manual trigger') {
    this._reason = reason;
    this._triggered = true;
  }

  get isTriggered() {
    if (this._triggered) return true;
    if (this._killFile && fs.existsSync(this._killFile)) {
      this._reason = `kill file present: ${this._killFile}`;
      this._triggered = true;
      return true;
    }
    return false;
  }

  get reason() {
    return this._reason;
  }

  /** Call before every step and every send. Throws if halted. */
  check() {
    if (this.isTriggered) {
      throw new KillSwitchTriggered(this._reason || 'kill switch triggered');
    }
  }

  reset() {
    this._triggered = false;
    this._reason = '';
  }
}
