/**
 * Audit trail — every decision and send writes one structured JSONL line.
 *
 * Adapted from the Inbox Gatekeeper project (same author, Agentware
 * hackathon submission): src/audit.py. A human can rebuild the whole run
 * from the file after the fact: perceived intent / policy decision /
 * approval / send / result / kill switch — evidence, not README claims.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

function nowIso() {
  return new Date().toISOString();
}

export class AuditTrail {
  constructor(tracesDir, runId = null) {
    this.runId = runId || crypto.randomUUID().replaceAll('-', '').slice(0, 12);
    fs.mkdirSync(tracesDir, { recursive: true });
    this.path = path.join(tracesDir, `run-${this.runId}.jsonl`);
    this._events = [];
  }

  record(eventType, fields = {}) {
    const event = {
      ts: nowIso(),
      run_id: this.runId,
      event: eventType,
      ...fields,
    };
    this._events.push(event);
    fs.appendFileSync(
      this.path,
      JSON.stringify(event, (_, v) => (typeof v === 'bigint' ? v.toString() : v)) + '\n',
      'utf8',
    );
    return event;
  }

  summary(fields = {}) {
    return this.record('summary', fields);
  }

  get events() {
    return [...this._events];
  }
}
