import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { TOKENS } from '../src/config.js';
import {
  TAG,
  TAG_SUFFIX,
  assertTagReady,
  withTag,
  dataHasTag,
  tagReport,
} from '../src/attribution.js';
import { SessionGrant, SpendLedger, ERC20_TRANSFER_SELECTOR } from '../src/session.js';
import { PolicyGateway, Outcome } from '../src/policy.js';
import { KillSwitch, KillSwitchTriggered } from '../src/killswitch.js';
import { ApprovalQueue } from '../src/approval.js';
import { GatekeeperWallet, MockTransport, buildTransferData } from '../src/wallet.js';
import {
  buildRegistrationFile,
  toDataUri,
  fromDataUri,
  agentRegistryId,
} from '../src/erc8004.js';

const NOW = Math.floor(Date.UTC(2026, 11, 7, 1, 0, 0) / 1000);
const USDT = TOKENS.USDT.address;
const USDC = TOKENS.USDC.address;
const RECIPIENT = '0x1111111111111111111111111111111111111111';
const usdt = (n) => BigInt(Math.round(n * 1e6));

function makeGrant(overrides = {}) {
  return new SessionGrant({
    id: 'grant-test',
    agent: '0x2B7AC7351f4735674189472dE3e4cBc632eE2053',
    wallet: '0x2B7AC7351f4735674189472dE3e4cBc632eE2053',
    tokenLimits: { [USDT]: { perTxCap: usdt(5), perDayCap: usdt(8) } },
    allowlist: [{ to: USDT, selectors: [ERC20_TRANSFER_SELECTOR] }],
    expiresAt: NOW + 3600,
    ...overrides,
  });
}

function makeWallet(overrides = {}) {
  const transport = overrides.transport || new MockTransport();
  const approvals =
    overrides.approvals !== undefined ? overrides.approvals : new ApprovalQueue(null);
  const killSwitch = overrides.killSwitch || new KillSwitch();
  const wallet = new GatekeeperWallet({
    session: overrides.session || makeGrant(),
    transport,
    approvals,
    killSwitch,
  });
  return { wallet, transport, approvals, killSwitch };
}

const pay = (wallet, amount, token = USDT) =>
  wallet.paymentIntent({ token, recipient: RECIPIENT, amount });

/* ---------------- attribution ---------------- */

test('attribution: assigned tag suffix round-trips and differs from repo-derived code', () => {
  assert.equal(assertTagReady(), true);
  const report = tagReport();
  assert.equal(report.assignedTag, 'celo_ed160ac7c3f6');
  assert.equal(report.repoDerivedCode, 'celo_8cd1cdd0d101');
  assert.equal(report.derivedMatchesAssigned, false);
  assert.match(report.warning, /ASSIGNED code is used/);
});

test('attribution: withTag appends a verifiable suffix; plain data has none', () => {
  const data = buildTransferData(RECIPIENT, usdt(1));
  assert.equal(dataHasTag(data), false);
  const tagged = withTag(data);
  assert.ok(tagged.startsWith(data));
  assert.ok(tagged.endsWith(TAG_SUFFIX.slice(2)));
  assert.equal(dataHasTag(tagged), true);
  assert.equal(dataHasTag('0x'), false);
  assert.equal(TAG, 'celo_ed160ac7c3f6');
});

/* ---------------- policy ---------------- */

test('policy: in-policy payment is allowed', () => {
  const gateway = new PolicyGateway({});
  const { wallet } = makeWallet();
  const d = gateway.evaluate({
    session: makeGrant(),
    ledger: new SpendLedger(),
    intent: pay(wallet, usdt(3.5)),
    now: NOW,
  });
  assert.equal(d.outcome, Outcome.ALLOW);
});

test('policy: over per-transaction cap requires approval', () => {
  const gateway = new PolicyGateway({});
  const { wallet } = makeWallet();
  const d = gateway.evaluate({
    session: makeGrant(),
    ledger: new SpendLedger(),
    intent: pay(wallet, usdt(6)),
    now: NOW,
  });
  assert.equal(d.outcome, Outcome.APPROVAL);
  assert.match(d.reasons[0], /per-transaction cap/);
});

test('policy: over daily cap requires approval', () => {
  const gateway = new PolicyGateway({});
  const { wallet } = makeWallet();
  const ledger = new SpendLedger();
  ledger.record('grant-test', USDT, usdt(7.5), NOW);
  const d = gateway.evaluate({
    session: makeGrant(),
    ledger,
    intent: pay(wallet, usdt(1)),
    now: NOW,
  });
  assert.equal(d.outcome, Outcome.APPROVAL);
  assert.match(d.reasons[0], /daily cap/);
});

test('policy: token outside the grant is denied', () => {
  const gateway = new PolicyGateway({});
  const { wallet } = makeWallet();
  const d = gateway.evaluate({
    session: makeGrant(),
    ledger: new SpendLedger(),
    intent: pay(wallet, usdt(1), USDC),
    now: NOW,
  });
  assert.equal(d.outcome, Outcome.DENY);
});

test('policy: non-allowlisted contract is denied', () => {
  const gateway = new PolicyGateway({});
  const intent = {
    to: '0x9999999999999999999999999999999999999999',
    token: USDT,
    amount: usdt(1),
    data: buildTransferData(RECIPIENT, usdt(1)),
    value: 0n,
  };
  const d = gateway.evaluate({
    session: makeGrant(),
    ledger: new SpendLedger(),
    intent,
    now: NOW,
  });
  assert.equal(d.outcome, Outcome.DENY);
  assert.match(d.reasons[0], /not on the session allowlist/);
});

test('policy: non-allowlisted method on an allowlisted contract is denied', () => {
  const gateway = new PolicyGateway({});
  const approveData = '0x095ea7b3' + '0'.repeat(128); // approve(address,uint256)
  const intent = { to: USDT, token: USDT, amount: usdt(1), data: approveData, value: 0n };
  const d = gateway.evaluate({
    session: makeGrant(),
    ledger: new SpendLedger(),
    intent,
    now: NOW,
  });
  assert.equal(d.outcome, Outcome.DENY);
  assert.match(d.reasons[0], /method/);
});

test('policy: expired and revoked grants are denied', () => {
  const gateway = new PolicyGateway({});
  const { wallet } = makeWallet();
  const expired = gateway.evaluate({
    session: makeGrant({ expiresAt: NOW - 1 }),
    ledger: new SpendLedger(),
    intent: pay(wallet, usdt(1)),
    now: NOW,
  });
  assert.equal(expired.outcome, Outcome.DENY);

  const grant = makeGrant();
  grant.revoke('owner rotated keys');
  const revoked = gateway.evaluate({
    session: grant,
    ledger: new SpendLedger(),
    intent: pay(wallet, usdt(1)),
    now: NOW,
  });
  assert.equal(revoked.outcome, Outcome.DENY);
  assert.match(revoked.reasons[0], /revoked/);
});

test('kill switch: blocks policy and throws on check()', () => {
  const ks = new KillSwitch();
  ks.trigger('test');
  assert.equal(ks.isTriggered, true);
  assert.throws(() => ks.check(), KillSwitchTriggered);
  const gateway = new PolicyGateway({ killSwitch: ks });
  const { wallet } = makeWallet();
  const d = gateway.evaluate({
    session: makeGrant(),
    ledger: new SpendLedger(),
    intent: pay(wallet, usdt(1)),
    now: NOW,
  });
  assert.equal(d.outcome, Outcome.DENY);
  ks.reset();
  assert.equal(ks.isTriggered, false);
});

/* ---------------- wallet end-to-end ---------------- */

test('wallet: allowed payment sends exactly once, tagged, and records spend', async () => {
  const { wallet, transport } = makeWallet();
  const r = await wallet.propose(pay(wallet, usdt(3.5)), { now: NOW });
  assert.equal(r.status, 'sent');
  assert.equal(transport.sent.length, 1);
  assert.equal(dataHasTag(transport.sent[0].data), true);
  // spend recorded: a follow-up 5.00 would exceed the 8.00 daily cap (3.5+5>8)
  const r2 = await wallet.propose(pay(wallet, usdt(5)), { now: NOW });
  assert.equal(r2.status, 'approval_required');
});

test('wallet: over-cap payment queues, human approval sends it tagged', async () => {
  const { wallet, transport, approvals } = makeWallet();
  const r = await wallet.propose(pay(wallet, usdt(6)), { now: NOW });
  assert.equal(r.status, 'approval_required');
  assert.ok(r.queueId);
  assert.equal(transport.sent.length, 0);

  const sent = await wallet.approveAndSend(r.queueId, { by: 'owner', now: NOW });
  assert.equal(sent.status, 'sent');
  assert.equal(transport.sent.length, 1);
  assert.equal(dataHasTag(transport.sent[0].data), true);
  const entry = approvals.get(r.queueId);
  assert.equal(entry.status, 'approved');
  assert.equal(entry.result, sent.hash);
});

test('wallet: approval cannot resurrect a revoked grant', async () => {
  const session = makeGrant();
  const { wallet, transport } = makeWallet({ session });
  const r = await wallet.propose(pay(wallet, usdt(6)), { now: NOW });
  assert.equal(r.status, 'approval_required');
  session.revoke('owner changed their mind');
  const blocked = await wallet.approveAndSend(r.queueId, { by: 'owner', now: NOW });
  assert.equal(blocked.status, 'denied');
  assert.equal(transport.sent.length, 0);
});

test('wallet: kill switch engaged after queueing blocks the approved send', async () => {
  const killSwitch = new KillSwitch();
  const { wallet, transport } = makeWallet({ killSwitch });
  const r = await wallet.propose(pay(wallet, usdt(6)), { now: NOW });
  killSwitch.trigger('emergency');
  const blocked = await wallet.approveAndSend(r.queueId, { by: 'owner', now: NOW });
  assert.equal(blocked.status, 'denied');
  assert.equal(transport.sent.length, 0);
});

test('wallet: no public raw-send escape hatch exists', () => {
  const proto = Object.getOwnPropertyNames(GatekeeperWallet.prototype);
  for (const name of proto) {
    assert.ok(!/raw|unsafe|force/i.test(name), `unexpected escape hatch: ${name}`);
  }
});

test('approval queue persists to disk', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gk-approvals-'));
  const file = path.join(dir, 'q.json');
  const q1 = new ApprovalQueue(file);
  const e = q1.add({ intent: { to: USDT, amount: '100' }, reason: 'test' });
  const q2 = new ApprovalQueue(file);
  assert.equal(q2.get(e.queue_id).reason, 'test');
  q2.decide(e.queue_id, 'approved', { by: 'owner' });
  assert.equal(new ApprovalQueue(file).get(e.queue_id).status, 'approved');
});

/* ---------------- ERC-8004 ---------------- */

test('erc8004: registration file shape + data URI round-trip', () => {
  const file = buildRegistrationFile({
    walletAddress: '0x2B7AC7351f4735674189472dE3e4cBc632eE2053',
    webEndpoint: 'https://zalechan1.github.io/celo-gatekeeper-wallet/',
  });
  assert.equal(file.name, 'Gatekeeper Wallet');
  assert.equal(file.x402Support, false);
  assert.deepEqual(file.registrations, []);
  const walletService = file.services.find((s) => s.name === 'agentWallet');
  assert.equal(
    walletService.endpoint,
    'eip155:42220:0x2B7AC7351f4735674189472dE3e4cBc632eE2053',
  );
  const uri = toDataUri(file);
  assert.ok(uri.startsWith('data:application/json;base64,'));
  assert.deepEqual(fromDataUri(uri), file);

  const withId = buildRegistrationFile({
    walletAddress: '0x2B7AC7351f4735674189472dE3e4cBc632eE2053',
    agentId: 123n,
  });
  assert.deepEqual(withId.registrations, [
    { agentId: 123, agentRegistry: agentRegistryId() },
  ]);
  assert.equal(
    agentRegistryId(),
    'eip155:42220:0x8004A169FB4a3325136EB29fA0ceB6D2e539a432',
  );
});
