# 工作共识（fused-mp-test-team设计过程）

本文件仅为团队设计档案恢复入口。当前版本 `2026-11-07-wechatide-v1`：用户要求依据重启会话将微信开发者工具MCP/官方CLI测试路径适配进开发团与测试团。源稿与三宿主安装/快照同步完成，71项维护回归及8个独立情景检查通过；见 [本次记录](history/2026-11-07-wechatide-adaptation.md)。不继承业务项目授权，不占用该会话正在使用的模拟器。下方旧状态为历史。

## 协作偏好与约定

| ID | 当前约定 | 依据 |
|---|---|---|
| H-01 | 融合设计先讨论形成共识；本轮按已认可优化建议实施 | D-U01、D-U19 |
| H-02 | 当前文档唯一完整，过程归history | 用户建团原话 |
| H-03 | 决定与沟通及时留痕 | ①②既有约定 |
| H-04 | 测试前理解需求，不懂随时grill；已有决定不重问 | 用户原话、D-U19 |
| P-01 | 团队已按用户指令安装 ZCode（D-U21/D-A05）；源稿再演化使用共享维护工具同步既有安装及快照 | D-U18~D-U21 |
| P-02 | 六席编制；视觉改为本团看得清（本轮用户明确要求内置） | D-U06/07 |
| P-03 | 既有技能并存，专属入口/fused-mp-test-team与团名，不独占通用词 | D-U03/17、D-U19 |
| P-04 | 三维证据、采信分列、完整门禁、单一恢复入口与可恢复写操作 | D-U19 |

## 当前决定索引

初始D-U01~18与D-A01~02保留原文。D-U19授权按整体审查优化；D-A03记录实施细则，包括对D-U09旧证据排序、D-U11恢复入口和D-U17入口命名的现行调整。历史原文不因新决定重写。

## 恢复指针

- 当前：[README](README.md)、[主理人](提示词设计稿/mp-test-lead.md)
- 决定：[decisions](history/decisions.md)；初始沟通：[grill](history/conversations/2026-10-31-grill-design.md)
- 本轮：[安装沟通](history/conversations/2026-10-31-install.md)、[安装实施与验证](history/2026-10-31-install-zcode.md)、[安装说明](移植zcode/安装说明.md)
- 优化前：[快照清单](history/snapshots/2026-10-31-before-review-optimization/manifest.json)
- 运行规则：[runtime](references/runtime.md)、[场景清单](references/self-check.md)、[包内视觉协议](references/visual.md)

未完成验证：真实六席派发、微信/浏览器交互与原生视觉通道、真实业务验收；后续在明确项目/环境授权下进行。文档场景走查与链接/快照核对不充当运行通过。

本轮恢复指针：[工作流优化与验证](history/2026-10-31-workflow-optimization.md)、[安装记录](history/2026-10-31-install-zcode.md)，当前决定 D-U21/D-A05。下一步是已授权项目内的真实试点（新会话先跑 runtime 七项自验），当前无业务测试进程；不从本设计档案继承业务操作授权。

当前维护补充（2026-11-01）：按用户要求完成明确交接缺口修复，源稿/安装/快照统一维护；见 [修复记录](history/2026-11-01-handoff-gap-fixes.md)。角色、工具白名单与质量门保持；真实运行仍待项目试点。

当前维护版本 2026-11-01-test-contained-v1：按用户要求将 fullstack-e2e/qa 方法、微信指南及视觉角色整合到本包。外部原件保持；实际派发/读图/业务运行待验证。见 [整合记录](history/2026-11-01-internalize-dependencies.md)。


## Codex 适配修复完成 · 2026-11-05

- 用户已授权修复 Codex 适配复核发现的5项问题；源维护工具、Codex 生效件及移植codex快照已同步。
- 当前 Codex 清单为 schema=2，派发角色字段按现场接口映射（当前 agent_type）；需求团新版规则已纳入。70项维护回归、独立正确性复核、哈希/引用及重复同步检查通过。
- 记录与证据：[Codex修复记录](../fused-mp-tooling/history/2026-11-04-codex-adaptation-fixes/report.md)。本轮仅同步Codex，其他宿主安装不从本记录推断已升级。
- 下一步仅在新会话核验加载版本，业务运行以具体项目授权为依据；完整业务协作、微信/浏览器与跨会话恢复仍未实测。
