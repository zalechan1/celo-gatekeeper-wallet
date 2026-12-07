/**
 * Approval queue — the persistent human-in-the-loop store.
 *
 * Adapted from the Inbox Gatekeeper project (same author, Agentware
 * hackathon submission): src/approval_queue.py.
 *
 * The queue exists precisely for the payments the policy gateway refused
 * to auto-execute (over the per-transaction cap, or over the daily cap).
 * Entries persist to a JSON file so a human can review them after the
 * run; approving an entry lets the wallet execute exactly that payment —
 * through the same tagged send path, after a fresh policy re-check.
 * Nothing here bypasses the policy gateway.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

function nowIso() {
  return new Date().toISOString();
}

function jsonSafe(value) {
  return JSON.parse(
    JSON.stringify(value, (_, v) => (typeof v === 'bigint' ? v.toString() : v)),
  );
}

export class ApprovalQueue {
  constructor(filePath) {
    this.path = filePath || null;
    this._entries = [];
    if (this.path && fs.existsSync(this.path)) {
      try {
        const data = JSON.parse(fs.readFileSync(this.path, 'utf8'));
        this._entries = data.entries || [];
      } catch {
        this._entries = [];
      }
    }
  }

  add({ intent, reason }) {
    const entry = {
      queue_id: crypto.randomUUID().replaceAll('-', '').slice(0, 12),
      intent: jsonSafe(intent),
      reason,
      status: 'pending',
      created_at: nowIso(),
      decided_at: '',
      decided_by: '',
      result: '',
    };
    this._entries.push(entry);
    this._save();
    return entry;
  }

  decide(queueId, decision, { by = '', result = '' } = {}) {
    if (!['approved', 'rejected'].includes(decision)) {
      throw new Error(`bad decision ${JSON.stringify(decision)}`);
    }
    const entry = this._entries.find((e) => e.queue_id === queueId);
    if (!entry) return null;
    if (entry.status !== 'pending') return entry; // already decided — idempotent
    entry.status = decision;
    entry.decided_at = nowIso();
    entry.decided_by = by;
    entry.result = result;
    this._save();
    return entry;
  }

  setResult(queueId, result) {
    const entry = this._entries.find((e) => e.queue_id === queueId);
    if (entry) {
      entry.result = result;
      this._save();
    }
  }

  list(status = null) {
    const entries = [...this._entries];
    return status ? entries.filter((e) => e.status === status) : entries;
  }

  get(queueId) {
    const entry = this._entries.find((e) => e.queue_id === queueId);
    return entry ? { ...entry } : null;
  }

  _save() {
    if (!this.path) return;
    fs.mkdirSync(path.dirname(path.resolve(this.path)), { recursive: true });
    const tmp = this.path + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify({ entries: this._entries }, null, 1), 'utf8');
    fs.renameSync(tmp, this.path);
  }
}
