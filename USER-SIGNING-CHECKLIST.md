# 他的签名清单 — Celo Gatekeeper Wallet（只有他能做的四步）

钱包：0x2B7AC7351f4735674189472dE3e4cBc632eE2053（MetaMask 谷歌登录那个）。
小弟已备好：全部代码（17 测试全过）、演示页与截图、ERC-8004 注册文件、表单成稿（SUBMISSION.md）。
下面四步都发生在他的 Chrome + MetaMask 里，按顺序来：

1. **建 Altana 智能钱包**：打开 Altana 应用（docs.altana.network 里给的入口），用现有钱包 0x2B7A…2053 连接并创建智能钱包；创建成功后把**智能钱包地址**发给小弟（回填表单 AGENT WALLET 栏）。
2. **签 session key 授权**：在 Altana 里给 agent 签发 session key，按演示口径设置——单笔上限 5 USD₮、每日上限 8 USD₮、白名单只有 USD₮ 合约的 transfer 方法、有效期 7 天；MetaMask 弹窗出来点「签名」即可（这是授权签名，不花钱）。
3. **ERC-8004 注册**：注册文件小弟已生成（registration/agent-registration.json，DATA-URI.txt 里是可直接粘贴的 agentURI 串）；在 Identity Registry（0x8004A169FB4a3325136EB29fA0ceB6D2e539a432）的 register(agentURI) 调用里粘贴该串，MetaMask 确认——**只付 gas，水龙头领的 0.25 CELO 足够**；完成后把回执里的 **agentId** 告诉小弟（补进注册文件和表单）。
4. **Loops 表单提交**：回到**原来那个开着的 Chrome 标签页**（别关、别刷新——表单不存草稿），按 SUBMISSION.md 把 ERC-8004 ID、截图、在线 URL、视频 URL、NAMED USER（zalechan1）补齐，点「下一步」提交。

附带两件小事（都在他手里）：
- 演示视频：照 VIDEO-SCRIPT.md 念稿录屏（≤3 分钟），传他的 YouTube，链接填进表单。
- X 两栏（Founder/Project handle + 关注 @Celo、@CeloDevs）：规则里列了，填不填、关不关注由他决定，小弟不代办。
