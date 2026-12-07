/**
 * Local end-to-end demo — NO chain, NO keys, NO real funds.
 *
 * Runs the full Gatekeeper flow against a MockTransport with a fixed
 * clock, so the transcript is deterministic:
 *
 *   1. in-policy payment            → executes, tagged
 *   2. over the per-transaction cap → approval queue → human approves → executes, tagged
 *   3. over the daily cap           → approval queue (left pending)
 *   4. token outside the grant      → denied
 *   5. kill switch on               → denied / halted
 *   6. expired grant                → denied
 *
 * Writes the audit trail to traces/ and the scenario results to
 * demo-app/demo-data.js (consumed by the static demo page).
 *
 * The mainnet path is identical except the transport: ViemTransport with
 * the operator's own wallet signer (see src/wallet.js, SUBMISSION.md).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { TOKENS, AGENT_WALLET, ATTRIBUTION_TAG } from './config.js';
import { tagReport, dataHasTag } from './attribution.js';
import { SessionGrant, ERC20_TRANSFER_SELECTOR } from './session.js';
import { KillSwitch } from './killswitch.js';
import { AuditTrail } from './audit.js';
import { ApprovalQueue } from './approval.js';
import { GatekeeperWallet, MockTransport } from './wallet.js';

const root = path.dirname(fileURLToPath(import.meta.url)) + '/..';
const NOW = Math.floor(Date.UTC(2026, 11, 7, 1, 0, 0) / 1000); // fixed clock
const USDT = TOKENS.USDT.address;
const FREELANCER = '0x1111111111111111111111111111111111111111'; // demo counterparty placeholder

const usdt = (n) => BigInt(Math.round(n * 1e6));
const fmt = (base) => (Number(base) / 1e6).toFixed(2) + ' USD₮';

function makeGrant(overrides = {}) {
  return new SessionGrant({
    id: 'grant-demo-001',
    agent: AGENT_WALLET,
    wallet: AGENT_WALLET,
    grantedBy: 'zalechan1 (project owner)',
    tokenLimits: { [USDT]: { perTxCap: usdt(5), perDayCap: usdt(8) } },
    allowlist: [{ to: USDT, selectors: [ERC20_TRANSFER_SELECTOR] }],
    expiresAt: NOW + 7 * 24 * 3600,
    ...overrides,
  });
}

async function main() {
  const lines = [];
  const say = (s = '') => {
    lines.push(s);
    console.log(s);
  };
  const results = [];

  say('═'.repeat(72));
  say('Gatekeeper Wallet — local demo (mock transport, no chain, no keys)');
  say('═'.repeat(72));
  const report = tagReport();
  say(`Attribution tag (assigned at Loops registration): ${report.assignedTag}`);
  say(`Repo-derived code (NOT used): ${report.repoDerivedCode}`);
  if (report.warning) say(`⚠ ${report.warning}`);
  say(`Tag suffix ready and verified in code before every send.`);
  say('');

  const audit = new AuditTrail(path.join(root, 'traces'), 'demo');
  const approvals = new ApprovalQueue(path.join(root, 'traces', 'demo-approvals.json'));
  const killSwitch = new KillSwitch(path.join(root, 'STOP'));
  const transport = new MockTransport();
  const grant = makeGrant();
  const wallet = new GatekeeperWallet({ session: grant, transport, audit, approvals, killSwitch });

  say('Session grant (signed once by the human, in their wallet):');
  say(`  per-transaction cap: ${fmt(usdt(5))} · daily cap: ${fmt(usdt(8))}`);
  say(`  allowlist: USD₮ contract, transfer() only · expires ${new Date(grant.expiresAt * 1000).toISOString()}`);
  say('');

  const step = async (title, fn) => {
    say(`— ${title}`);
    const r = await fn();
    say('');
    return r;
  };

  // 1. In-policy payment
  const r1 = await step('1) Agent pays a freelancer 3.50 USD₮ (inside every limit)', async () => {
    const r = await wallet.propose(
      wallet.paymentIntent({ token: USDT, recipient: FREELANCER, amount: usdt(3.5), memo: 'invoice #1042' }),
      { now: NOW },
    );
    say(`   → SENT ${r.hash}`);
    say(`   → calldata carries the ${ATTRIBUTION_TAG} suffix: ${dataHasTag(transport.sent.at(-1).data)}`);
    results.push({ n: 1, title: 'In-policy payment · 3.50 USD₮', outcome: 'SENT', detail: `tx ${r.hash.slice(0, 18)}… · tag verified in calldata` });
    return r;
  });

  // 2. Over per-tx cap → approval → approved → sent
  let queueId2;
  await step('2) Agent tries to pay 6.00 USD₮ (per-transaction cap is 5.00)', async () => {
    const r = await wallet.propose(
      wallet.paymentIntent({ token: USDT, recipient: FREELANCER, amount: usdt(6), memo: 'milestone 2' }),
      { now: NOW },
    );
    queueId2 = r.queueId;
    say(`   → HELD for human approval (queue ${queueId2}): ${r.reasons[0]}`);
    results.push({ n: 2, title: 'Over per-tx cap · 6.00 USD₮', outcome: 'APPROVAL → SENT', detail: 'human approved the exact payment; sent through the same tagged path' });
  });
  await step('   …the human reviews the queued payment and approves it', async () => {
    const r = await wallet.approveAndSend(queueId2, { by: 'zalechan1', now: NOW });
    say(`   → SENT ${r.hash} (via ${r.via}) · tag in calldata: ${dataHasTag(transport.sent.at(-1).data)}`);
  });

  // 3. Over daily cap → approval, left pending
  await step('3) Agent tries another 1.00 USD₮ (daily cap 8.00, already spent 9.50 after approval)', async () => {
    const r = await wallet.propose(
      wallet.paymentIntent({ token: USDT, recipient: FREELANCER, amount: usdt(1), memo: 'extra' }),
      { now: NOW },
    );
    say(`   → HELD for human approval (queue ${r.queueId}): ${r.reasons[0]}`);
    say('   → left pending — the agent cannot proceed on its own');
    results.push({ n: 3, title: 'Over daily cap · 1.00 USD₮', outcome: 'APPROVAL (pending)', detail: 'queued for the human; the agent cannot self-approve' });
  });

  // 4. Token outside the grant
  await step('4) Agent tries to pay in USDC (not covered by the grant)', async () => {
    const r = await wallet.propose(
      wallet.paymentIntent({ token: TOKENS.USDC.address, recipient: FREELANCER, amount: usdt(1) }),
      { now: NOW },
    );
    say(`   → DENIED: ${r.reasons[0]}`);
    results.push({ n: 4, title: 'Token outside grant · USDC', outcome: 'DENIED', detail: r.reasons[0] });
  });

  // 5. Kill switch
  await step('5) The human hits the kill switch, then the agent tries 1.00 USD₮', async () => {
    killSwitch.trigger('owner pressed STOP in the dashboard');
    const r = await wallet.propose(
      wallet.paymentIntent({ token: USDT, recipient: FREELANCER, amount: usdt(1) }),
      { now: NOW },
    );
    say(`   → DENIED: ${r.reasons[0]}`);
    results.push({ n: 5, title: 'Kill switch engaged', outcome: 'DENIED', detail: 'all execution halted until the owner resets it' });
    killSwitch.reset();
  });

  // 6. Expired grant
  await step('6) A second, already-expired grant tries to pay 1.00 USD₮', async () => {
    const expiredWallet = new GatekeeperWallet({
      session: makeGrant({ id: 'grant-demo-expired', expiresAt: NOW - 3600 }),
      transport,
      audit,
      approvals,
      killSwitch,
    });
    const r = await expiredWallet.propose(
      expiredWallet.paymentIntent({ token: USDT, recipient: FREELANCER, amount: usdt(1) }),
      { now: NOW },
    );
    say(`   → DENIED: ${r.reasons[0]}`);
    results.push({ n: 6, title: 'Expired session grant', outcome: 'DENIED', detail: r.reasons[0] });
  });

  say('═'.repeat(72));
  say(`Transactions actually sent: ${transport.sent.length} (both carry the attribution suffix)`);
  say(`Audit trail: traces/run-demo.jsonl · Approval queue: traces/demo-approvals.json`);
  say('═'.repeat(72));

  const dataJs =
    '// Generated by src/demo.js — deterministic local run, mock transport.\n' +
    `window.DEMO_DATA = ${JSON.stringify({ tag: ATTRIBUTION_TAG, generatedAt: new Date(NOW * 1000).toISOString(), grant: { perTxCap: '5.00 USD₮', perDayCap: '8.00 USD₮', allowlist: 'USD₮ · transfer() only' }, results }, null, 2)};\n`;
  fs.writeFileSync(path.join(root, 'demo-app', 'demo-data.js'), dataJs, 'utf8');
  return { r1 };
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
