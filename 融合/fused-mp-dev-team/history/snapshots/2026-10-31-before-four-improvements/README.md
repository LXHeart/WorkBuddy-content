# 小程序开发专家团（fused-mp-dev-team）

> 融合团队 ② · 2026-10-30 建档 · 当前规则版：2026-10-31 六项规则修正；仍为未安装设计档案

**一句话定位**：需求/原型就绪之后的小程序生态开发团——小程序端 + 配套 Web 管理端 + 后端服务（云开发 / Java / Node 在选型域内），把 PRD 与可走查原型变成**通过评审与测试的代码**，交付到可部署交接。上游天然衔接 fused-mp-req-team 的产物，也接受等价需求文档。

## 当前设计约定

初始grill原始结论保存在history；以下按D-U15/D-A06同步当前执行口径，角色编制、选型grill和升级层级沿用原决定。

| # | 决策点 | 结论 |
|---|---|---|
| Q1 | 技术栈 | 不硬编码；架构师运行时出 2-3 案 **grill 用户定**（选型维度清单内置） |
| Q2 | 成员构成 | 10 席：主理人+架构师+三端开发+三审+评审官+QA |
| Q3 | 测试 | QA 席（内化 verify/qa 方法论）；交付后外接 fullstack-e2e |
| Q4 | 升级梯子 | 1轮含发现→裁定→责任人修复→原维度复核→QA回归→证据闭环；正常≤2轮→架构介入后一次闭环→仍受阻grill用户→终局核验；失败如实受阻 |
| Q5 | 开发编排 | 契约先行三轨并行；后端牵头联调，QA 验集成 |
| Q6 | CR 机制 | 首轮全量复审审影响面；三审**并行盲审**；评审官逐条裁定（驳回必写理由），技术争议 DISPUTE 升架构师 |
| Q7 | 文档体系 | `docs/development/{模块}/` 同构 req-team；共用同一 WORKING-CONTEXT；唯一当前稿+history |
| Q8 | 四补项 | 平台风险 🔴 回链实现且 QA 验证；部署到可交接（不上线）；Git 随项目约定（无约定每轮一 commit 不自动 push）；定位修正为**完整产品开发/变更需求开发** |
| Q9 | 定位收口 | 小程序生态专属：小程序端+Web 管理界面+Java/Node 后端；按 PRD 端组合弹性派席；三入口（全新/变更/缺陷修复） |
| Q10 | software-team | **只吸收不动旧**（方法论入血统，安装不动，触发词区分） |
| Q11 | 命名 | fused-mp-dev-team + 延续「X得X」花名家族 |
| Q12 | 交付形态 | 仅档案（本轮不装 ZCode） |
| — | 共识确认 | 用户确认开建 |

**完成定义（四要件）**：CR阻塞清零 + QA必需验证PASS + 适用平台红项PASS + 本次适用AC逐条回链PASS；N/A须有评估依据，未验证不计通过。

## 成员与血统

| Agent ID | 花名 | 职业 | 血统来源 |
|---|---|---|---|
| `mp-dev-lead` | 办得成 | 开发交付总监 | 新人格；编排承自主理人谱系（画统筹/交付总监），记录纪律承 req-team 问到底 |
| `mp-dev-architect` | 立得住 | 系统架构师 | software-company 高见远（任务分解）× 云开发工程师（云开发架构/部署门）× req-team grill 纪律 |
| `mp-dev-mini-frontend` | 跑得顺 | 小程序前端工程师 | 小程达（工程约束/分包/隐私授权）+ 批量写码纪律承寇豆码 |
| `mp-dev-admin-frontend` | 摆得平 | 后台前端工程师 | software-company 工程师纪律 + 权限矩阵思想承司南 B 端场景 |
| `mp-dev-backend` | 撑得起 | 后端工程师 | 云开发工程师（云函数/云数据库）+ 资金三件套承司南 + 联调牵头职责 |
| `mp-dev-reviewer-correct` | 挑得细 | 正确性审查员 | code-review-expert 火眼眼（三级清单/证据纪律）+ code-review-team 正确性视角 |
| `mp-dev-reviewer-security` | 守得牢 | 安全合规审查员 | code-review-team 安全视角 + platform-risks 回链核对 |
| `mp-dev-reviewer-testing` | 疑得深 | 测试有效性审查员 | qa 技能方法论（AC↔用例/状态边/断言质量）内化，"一查一产"与 QA 分界 |
| `mp-dev-adjudicator` | 裁得准 | 评审官 | code-review-team 门禁三态改造：只裁不审、驳回留痕、DISPUTE 升级 |
| `mp-dev-qa` | 测得全 | QA 工程师 | software-company 严过关（测试路由 修2测2）× verify/qa 方法论内化 |

完整取舍见 [来源与取舍](references/sources.md)。

## 编排规则摘要

- **三入口**：全新开发（WF1→WF2→WF3→交付）/ 变更开发（影响定位→局部架构修订→受影响端开发→影响面评审）/ 缺陷修复（轻量路径：QA 路由→按问题归属修复→**原维度单人复核**→QA回归；≥3 处或跨端升级标准三审）。
- **WF1 架构与选型**：架构师出系统设计+选型提案（**必 grill 用户**，2-3 案带代价）+ API 契约（IF-ID 版本化）+ 数据模型 + 三端任务书（T-ID）→ 用户确认后契约冻结。
- **WF2 三轨并行**：三端按任务书批量写码（1-2 轮零占位）+ IS_PASS 自查 → 后端牵头联调 → QA 验集成与平台风险回链。
- **WF3 评审循环**：同基线独立三审 → 评审官裁定（AD-ID）→ 开发/QA/架构师按问题归属修复 → 原维度技术复核+QA回归 → 评审官核证据闭环；计数与升级唯一规则见编排规范。
- **铁律**：TeamCreate 仅主理人（WorkBuddy 环境）/消息经主理人中转/**盲审期间三审互不通信不连开发**/评审官只裁不审/QA 不修源码/成员结论为准/子任务 name=subagent_type=Agent ID。
- 接入沿用实际唯一恢复入口（req-team默认 `docs/requirements/WORKING-CONTEXT.md`），外部文档按路径映射；缺陷/咨询按最小输入，不强求完整PRD。
- 产物落 `docs/development/{模块}/`；评审与测试按 `cycle-id` 隔离，绑定输入/代码基线。Q-ID保留未决含义，缺陷用BUG-ID，用例用TC-ID；旧编号留映射。
- 结果统一PASS/FAIL/BLOCKED/NOT-RUN/N/A，自动/真实手工/静态核对分别记证据；基线变化使受影响旧结论待复核。

## 档案清单

```
fused-mp-dev-team/
├── README.md               # 本文件
├── WORKING-CONTEXT.md      # 设计过程工作共识（恢复入口）
├── 提示词设计稿/            # 10 份可安装级提示词（lead + 9 成员）
├── references/             # 8 份规范（新增运行能力与盲审隔离）
├── templates/              # 8 份模板（新增派发简报、测试记录）
└── history/                # 决策台账、沟通、规则变更/验证记录及历史快照
```

成员为重新设计的新人格；各原版档案见 `../../专家/`、`../../专家团/`，只引用不复制。

## 安装与适配边界（未来执行，本轮不装）

- ZCode 移植沿用融合①先例：主理人映射为入口技能 `fused-mp-dev-team`（主会话扮演），成员装 `~/.zcode/agents/fused-mp-dev-*.md`（fused- 前缀，name=subagent_type）；references/templates 随包部署并绝对化链接。
- 能力和权限以 [运行规范](references/runtime.md) 为准：三审源码只读、各自报告可写；无写工具时完整回传由主理人原样落盘。QA和相关审查按需核验执行、微信工具、图片能力；提示词范围约束不冒充技术沙箱。
- 与已安装 software-team 技能**并存**：本团触发词建议 `/fused-mp-dev-team`、小程序开发专家团、续接需求开发、需求就绪开发团队；software-team 保持原触发词不动。
- 安装后须实测：技能触发、10 席派发、盲审上下文隔离/污染重审/共同基线（记录实际约束能力）、升级梯子、与 req-team 产物的衔接读取。

## 当前规则入口

| 事项 | 权威规范 |
|---|---|
| 最小输入、阶段与轮次/升级 | [orchestration](references/orchestration.md) |
| 接入映射、目录/ID/基线与恢复 | [documents](references/documents.md) |
| 裁定、责任路由与原维度复核 | [review](references/review.md) |
| 验证方法、结果状态与四要件 | [testing](references/testing.md) |
| 实际能力、报告写入与独立上下文 | [runtime](references/runtime.md) |
| HTTP/云函数/事件契约 | [API模板](templates/api-contract.md)、[选型细则](references/arch-grill.md) |

本轮范围、记录与验证见 [六项规则变更](history/2026-10-31-six-rule-fixes.md)。后续F07～F10优化仍待另行安排，本轮未执行安装或真实团队冒烟。
