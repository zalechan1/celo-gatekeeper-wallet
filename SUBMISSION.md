# Loops 提交表单 — build-phase 字段成稿

项目：Gatekeeper Wallet · Track 4 · Altana Smart Agentic Wallets
提交入口：Loops House 项目表单第 2 步（**在他已经开着的那个 Chrome 标签页里补齐后一次性点「下一步」——该站不保存未完成草稿，别关、别刷新**）。
截止：2026-12-07 17:00 北京时间。

## 字段逐项

| 字段 | 填什么 |
|---|---|
| GitHub repo | https://github.com/zalechan1/celo-gatekeeper-wallet （代码在本地 `~/workspace/hackathons/celo/gatekeeper-wallet/`，需经 GitHub 网页上传到该仓库——见文末） |
| Attribution tag | `celo_ed160ac7c3f6`（已在表单中，勿改） |
| Track | Track 4 · Altana Smart Agentic Wallets（已选） |
| Contact | zalechan1 — zale911206@gmail.com（已在表单中） |
| AGENT WALLET | Altana 智能钱包创建后回填其地址（创建前暂为 0x2B7AC7351f4735674189472dE3e4cBc632eE2053） |
| PAYOUT WALLET ON CELO | 0x2B7AC7351f4735674189472dE3e4cBc632eE2053 |
| ERC-8004 AGENT ID | **注册后填**：`____`（附 8004scan 链接 https://8004scan.io —— 注册完成后按 agentId 补直达链接） |
| Screenshot（≥1） | `screenshots/demo-app.png`（演示应用界面渲染图，已生成；若 Altana 钱包建好，可再补一张 Altana 会话授权截图） |
| Live app URL | https://zalechan1.github.io/celo-gatekeeper-wallet/ （把仓库 `docs/` 目录传上 GitHub 后，在仓库 Settings → Pages 选 main 分支 /docs 即上线；页面源码即 `docs/index.html`） |
| Video URL | **他录完传 YouTube 后填**（脚本见 VIDEO-SCRIPT.md，≤3 分钟） |
| NAMED USER | zalechan1 |
| Founder / Project X handles + Follow @Celo / @CeloDevs | **他的决定**——用他自己的 X 账号填/关注，小弟不代办 |

## 项目描述（表单长文本，直接粘贴）

> Gatekeeper Wallet is a policy-gated agentic wallet on Celo mainnet. Instead of trusting an AI agent with a normal wallet, the human signs ONE session grant — in the Altana model, a session key — scoped by a per-transaction cap, a rolling daily cap, a contract+method allowlist, and an expiry. A deterministic policy gateway (plain code, no LLM) then decides every payment the agent proposes: inside the grant it executes; over a cap it waits in a persistent human approval queue; outside the grant — wrong token, wrong contract, wrong method, expired or revoked — it is denied outright, and no approval can resurrect it. A kill switch (in-process or a STOP file) halts everything, including approved-but-unsent payments. Every transaction leaves through a single send path that appends the ERC-8021 attribution tag celo_ed160ac7c3f6 — there is no untagged escape hatch, and the code asserts the tag before every send — and lands in a JSONL audit trail. The agent is registered in the ERC-8004 Identity Registry on Celo mainnet.
>
> Named user: zalechan1, the project owner — a construction project manager who signs the mandate, sets the caps, and personally approves every over-limit payment. In the live-fire drill the agent pays a demo counterparty 3.50 USD₮ inside its mandate, is held for approval on a 6.00 USD₮ payment (approved by the owner, then sent), is held again on the daily cap, and is denied for an out-of-grant token, under the kill switch, and under an expired grant.
>
> Track 4 fit: Gatekeeper Wallet is built around exactly the Altana session-key model — scoped, expiring, revocable agent authority enforced by the wallet layer rather than by prompts.

## 链上证据（注册/首笔交易后补）

- ERC-8004 注册交易：`____`（celoscan 链接）
- 首笔带标签交易：`____`（celoscan 链接；发出后用 SDK verifyTx 复核标签在链上）
- 8004scan agent 页：`____`

## 代码上传说明（GitHub 网页路线）

本地工程 `~/workspace/hackathons/celo/gatekeeper-wallet/` 已完整（17 测试全过、演示可跑）。推送只能走「在他登录的浏览器里网页上传」这一条既有路线（VM 的 gh 令牌无写权限）：上传时不要带 `node_modules/` 和 `traces/`（已在 .gitignore 里列明）；`docs/` 目录一并上传，Pages 才有页面可开。
