# 工作共识（fused-mp-dev-team 设计过程）

本文件仅为团队设计档案恢复入口。当前版本 `2026-11-07-single-worker-v1`：用户要求复盘会话 `01a1b4b1-0c11-7e10-ba71-1f496558fc78` 并优化开发团，明确总并发2、最多一个子agent。当前调度、UI修复、分段交接和复核改动及验证状态见 [本轮记录](history/2026-11-07-single-worker-review/report.md)。保留 [微信MCP/CLI适配](history/2026-11-07-wechatide-adaptation.md)。不继承业务项目授权，不操作该项目模拟器。下方旧状态为历史。

## 个人协作偏好（沿用融合①，本项目内生效）

| ID | 当前偏好 | 依据 |
|---|---|---|
| H-01 | 融合设计前先 grill 聊清楚，聊明白再建 | 用户建团指令明示"使用 grill me 讨论，看有没有遗漏" |
| H-02 | 文档唯一当前稿，过程归档 history | 用户建团指令明示"一定要留一份最新的，过程可以归档" |
| H-03 | 决定与沟通逐轮留痕，防上下文压缩丢细节 | 承融合① D-U06，本轮继续 |
| H-04 | 架构与技术选型必须 grill 用户，不擅定 | 用户建团指令明示 |

## 项目习惯

| ID | 约定 | 依据 |
|---|---|---|
| P-01 | 2026-10-31 已按 D-U17 安装 ZCode（此前仅档案 D-U13）；生效文件在 ~/.zcode/，快照在本团 移植zcode/ | D-U13→D-U17 |
| P-02 | 10 席编制；席位按 PRD 端组合弹性派发 | D-U03/D-U10 |
| P-03 | software-team 只吸收方法论不动安装 | D-U11 |
| P-04 | 花名延续「X得X」家族，与融合①同宇宙 | D-U12 |

## 关键决定索引（全量见 history/decisions.md）

D-U01 建团指令 → D-U02~05 R1（选型/席位/测试/梯子）→ D-U06~09 R2（编排/CR/文档/四补项+定位修正）→ D-U10~13 R3（定位收口/software-team/命名/仅档案）→ D-U14 共识确认开建；D-A01~05 授权细节（缺陷轻量路径/审C与QA边界/需求缺口回流/编号体系/触发词区分）。

当前新增：D-U15用户授权六项规则修正；D-A06在该范围内落实路径映射、原维度复核、结果状态、调用契约、运行能力和周期编号。新增D-U16四项优化授权、D-A07增量/视觉/风险路由/协作交接细则；D-U17授权安装、D-A08落地部署与验证边界。初始决定保留，当前细则以README指向的权威规范为准。

## 产物与恢复指针

- 当前入口：[README](README.md)、[主理人](提示词设计稿/mp-dev-lead.md)
- 决定台账：[history/decisions.md](history/decisions.md)；沟通记录：[history/conversations/2026-10-30-grill-design.md](history/conversations/2026-10-30-grill-design.md)
- 未完成验证：已安装并同步当前规范；静态校验与真实运行分列，触发词/派发/盲审隔离/升级梯子仍待新会话实测
- 本次变更与验证：[六项规则修正](history/2026-10-31-six-rule-fixes.md)；沟通：[2026-10-31](history/conversations/2026-10-31-six-rule-fixes.md)
- 修改前快照：`history/snapshots/2026-10-31-before-six-rule-fixes/`（非当前稿、不可安装；用于追溯原文）
- 四项优化：[变更与验证](history/2026-10-31-four-improvements.md)；[沟通记录](history/conversations/2026-10-31-four-improvements.md)；修改前快照 `history/snapshots/2026-10-31-before-four-improvements/`。
- 安装：[安装记录](history/2026-10-31-install-zcode.md)；[沟通记录](history/conversations/2026-10-31-install.md)；[移植zcode/安装说明](移植zcode/安装说明.md)。生效位置 `~/.zcode/skills/fused-mp-dev-team/` + `~/.zcode/agents/fused-mp-dev-*.md`。
- 下一步：ZCode 新会话运行实测（触发/9 席派发/盲审隔离/升级梯子/req-team 衔接/跨会话恢复，清单见 SKILL.md 末节）；首次运行仍须真实验证能力、隔离、升级与恢复。

本轮恢复指针：[工作流优化与验证](history/2026-10-31-workflow-optimization.md)，当前决定 D-U18/D-A09。下一步是已授权项目内的真实试点，当前无业务测试进程；不从本设计档案继承业务操作授权。



当前维护补充（2026-11-05）：基于 Codex 会话 `01a1a735-cc80-75c0-b0f0-eae70a22317d` 的实际运行复核，已增加总目标/本批切片区分、有效修复失败的轮次结算、高风险切片先做最小真实闭环、复核材料集中交接、完成通知与并发排队规则；配置版本为 `2026-11-05-behavior-review-v1`。详细依据见 [运行复核与工作流优化](history/2026-11-05-usage-review.md)。
当前维护补充（2026-11-01）：按用户要求完成明确交接缺口修复，源稿/安装/快照统一维护；见 [修复记录](history/2026-11-01-handoff-gap-fixes.md)。角色、工具白名单与质量门保持；真实运行仍待项目试点。


## Codex 适配修复完成 · 2026-11-05

- 用户已授权修复 Codex 适配复核发现的5项问题；源维护工具、Codex 生效件及移植codex快照已同步。
- 当前 Codex 清单为 schema=2，派发角色字段按现场接口映射（当前 agent_type）；需求团新版规则已纳入。70项维护回归、独立正确性复核、哈希/引用及重复同步检查通过。
- 记录与证据：[Codex修复记录](../fused-mp-tooling/history/2026-11-04-codex-adaptation-fixes/report.md)。本轮仅同步Codex，其他宿主安装不从本记录推断已升级。
- 下一步仅在新会话核验加载版本，业务运行以具体项目授权为依据；完整业务协作、微信/浏览器与跨会话恢复仍未实测。
