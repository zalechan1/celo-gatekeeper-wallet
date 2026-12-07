# Walkthrough video script — Gatekeeper Wallet (≤ 3 minutes)

English narration, read-as-written. Record screen + voice; total ≈ 2:40.
Scenes in [brackets] are screen directions, not narration.

---

**[0:00–0:20 · Screen: demo page header / README title]**

"This is Gatekeeper Wallet — a policy-gated agentic wallet on Celo mainnet,
built for the Altana Smart Agentic Wallets track. The idea is simple: never
trust an AI agent with a normal wallet. The human signs one mandate, and a
policy gate decides every payment the agent proposes."

**[0:20–0:45 · Screen: the mandate card on the demo page]**

"Here is the mandate the human signs once, in their wallet — the same model
as an Altana session key. Five dollars per transaction. Eight dollars per
day. An allowlist of exactly one contract and one method: the USD₮ token,
transfer only. And an expiry. Anything outside that box is not the agent's
call to make."

**[0:45–1:25 · Screen: terminal running `npm run demo`, scenarios 1–2]**

"Watch the drill. First, the agent pays a freelancer three fifty — inside
every limit, so it executes immediately, and the transaction data carries
our ERC-8021 attribution tag, celo_ed160ac7c3f6. Second, the agent tries
six dollars — over the per-transaction cap. The gate holds it in a human
approval queue. I review the exact payment, approve it, and only then does
it go out — through the same tagged path."

**[1:25–2:00 · Screen: scenarios 3–6 scrolling]**

"One more dollar would break the daily cap, so that waits for me too — the
agent cannot approve itself. USDC? Not in the grant — denied. Kill switch
on? Denied, everything halts. Expired grant? Denied. And a denial cannot be
approved around: I would have to sign a new grant."

**[2:00–2:25 · Screen: ERC-8004 registration file / 8004scan]**

"The agent has an on-chain identity: it is registered in the ERC-8004
Identity Registry on Celo mainnet. The code reads the agent ID from the
Registered event — and a warning we built a test around: the tag you derive
from your repo name is NOT the tag Loops assigned. Ours is the assigned
one, asserted in code before every single send."

**[2:25–2:40 · Screen: GitHub repo + demo page links]**

"Everything is open source: the policy gateway, the approval queue, the
kill switch, the audit trail — seventeen tests, all passing. Gatekeeper
Wallet: the agent proposes, the gate decides, the human stays in charge.
Thank you."

---

## Shot list / materials

- Demo page: `docs/index.html` (or the live GitHub Pages URL once enabled)
- Terminal: `npm test`, then `npm run demo` in `gatekeeper-wallet/`
- ERC-8004: `registration/agent-registration.json`; after registration, the
  agent's page on https://8004scan.io
- Upload: his YouTube account, public or unlisted; paste the URL into the
  Loops form (see SUBMISSION.md)
