# Gatekeeper Wallet

**A policy-gated agentic wallet on Celo mainnet.**
The agent proposes. The gate decides. The human signs once — and stays in charge.

Built for **Celo · Agents Open for Business**, **Track 4 · Altana Smart Agentic Wallets**.

![Demo app](docs/demo-app.png)

## The problem

Give an AI agent a normal wallet and you give it *everything*: any token, any
contract, any amount, forever. The usual fix — "the prompt tells it to be
careful" — is not a control. Gatekeeper Wallet replaces prompt-level trust
with **code-level policy**, mirroring the session-key model Altana enforces
on-chain:

## How it works

1. **One signed mandate.** The human signs a single *session grant* in their
   wallet: a per-transaction cap, a rolling daily cap, a contract+method
   allowlist, and an expiry. (On Altana, the same limits are enforced by the
   smart wallet itself via session keys; `src/session.js` is the agent-side
   mirror of that grant.)
2. **A deterministic policy gateway.** Every proposed payment is evaluated by
   plain code — no LLM anywhere near the decision (`src/policy.js`):
   - **inside the grant** → executes unattended;
   - **over a cap** → parked in a persistent **human approval queue**
     (`src/approval.js`); approval re-checks policy before sending, so a
     revoked or expired grant still blocks it;
   - **outside the grant** (wrong token, wrong contract, wrong method,
     expired, revoked) → **denied**, and no in-band approval can resurrect it.
3. **A kill switch** (`src/killswitch.js`) — an in-process trigger or a
   `STOP` file — halts all execution, including sends that were approved
   but not yet dispatched.
4. **One send path, always tagged.** The wallet's only dispatch route
   appends the **ERC-8021 attribution suffix** before sending
   (`src/attribution.js`). There is no raw-send escape hatch, and the code
   asserts the suffix decodes to the assigned tag before every send.
5. **A JSONL audit trail** (`src/audit.js`) records every intent, decision,
   approval and send — evidence, not claims.

## Attribution tag — read this before touching the code

The tag assigned to this project at Loops House registration is:

```
celo_ed160ac7c3f6
```

It is hard-coded as the single source of truth in `src/config.js`.
**Do not "re-derive" it.** The official SDK's
`codeFromRepo('zalechan1/celo-gatekeeper-wallet')` returns
`celo_8cd1cdd0d101` — a different value that would look right on-chain and
score zero. A unit test pins this discrepancy so it can never regress
silently. After the first mainnet transaction, verify with the SDK's
`verifyTx` (wrapped in `verifyTaggedTx`) that the tag is really on-chain.

## ERC-8004 identity

The agent is registered in the ERC-8004 Identity Registry on Celo mainnet
(`0x8004A169FB4a3325136EB29fA0ceB6D2e539a432`). `src/erc8004.js` builds the
registration file (`registration/agent-registration.json`, also encoded as a
`data:` URI in `registration/DATA-URI.txt`), drives `register(agentURI)`,
and reads the issued `agentId` from the `Registered` event in the receipt —
never from a simulated return value. Signing stays in the operator's
wallet; this repo never holds a private key.

## Quickstart

```bash
npm install
npm test        # 17 tests: policy, caps, allowlist, kill switch, approval flow, tagging, ERC-8004
npm run demo    # deterministic local drill (mock transport — no chain, no keys, no funds)
```

The demo walks six scenarios: an in-policy payment (sent, tagged), an
over-cap payment (queued → human-approved → sent, tagged), a daily-cap
payment (queued, left pending), an out-of-grant token (denied), the kill
switch (denied), and an expired grant (denied). Full transcript:
`DEMO-OUTPUT.txt`. The static demo page in `docs/` renders the same run —
it is the project's live demo URL via GitHub Pages.

The mainnet path differs only in transport: construct `GatekeeperWallet`
with `ViemTransport({ signAndSend })`, where `signAndSend` is the
operator's own wallet stack (MetaMask / Altana session key).

## Layout

```
src/
  config.js       chain, registries, tokens, the assigned attribution tag
  attribution.js  ERC-8021 suffix: build, assert, verify (official SDK)
  session.js      SessionGrant (caps / allowlist / expiry) + SpendLedger
  policy.js       PolicyGateway — allow / approval / deny, deterministic
  wallet.js       GatekeeperWallet — the single tagged send path
  approval.js     persistent human approval queue
  killswitch.js   in-process + STOP-file kill switch
  audit.js        JSONL audit trail
  erc8004.js      ERC-8004 registration file + register/setAgentURI
  demo.js         the six-scenario local drill
test/             node:test suite
registration/     ERC-8004 registration file + data: URI
docs/             static demo page (GitHub Pages) + screenshot
```

## Reuse disclosure

The policy engine, kill switch, approval queue and audit trail are
**adapted from the author's own earlier project, Inbox Gatekeeper**
(submitted to the Agentware hackathon, Nov 2026), where the same four
mechanisms guarded an email agent. The adaptation — session grants over
wallet payments instead of risk tiers over email actions, the spend
ledger, ERC-20 intent building, ERC-8021 tagging, the ERC-8004 module and
all Celo/Altana integration — was written for this hackathon, inside the
competition window. The reused skeleton is ≈380 of ≈1,900 lines.

## Security notes

- Policy is deterministic code. Prompt text, memos and counterparty data
  are never consulted by the gateway.
- Approval is not a rubber stamp: execution re-evaluates policy, and
  `deny` outcomes (revoked/expired/off-allowlist/kill switch) cannot be
  approved around — the human must issue a new grant.
- No private keys, seed phrases or credentials exist anywhere in this repo.

## License

MIT
