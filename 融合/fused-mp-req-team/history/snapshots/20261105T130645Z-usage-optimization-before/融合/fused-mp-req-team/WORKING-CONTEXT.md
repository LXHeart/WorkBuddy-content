# 工作共识

适用项目：本目录的小程序需求与原型融合专家团设计（`fused-mp-req-team`）。
当前目标：修复行为规则复审发现并同步需求团 ZCode；维护版本 2026-11-04-behavior-review-v1，当前进度以本页末尾恢复指针及复审修复记录为准。本轮不修改业务项目。

## 个人协作偏好

| ID | 当前偏好 | 适用范围 | 依据 |
|---|---|---|---|
| H-01 | 需求梳理充分沟通，可借助 grill me 深入追问，避免需求走偏 | 本使用者的需求梳理协作；不硬编码给其他用户 | D-U02 |
| H-02 | 最新文档和原型保持完整干净，变化另存专门目录 | 本团队生成的需求与原型 | D-U04 |
| H-03 | 讨论单功能时少读无关需求，以主文档索引与功能子文档节省上下文 | 需求组织与读取 | D-U05 |
| H-04 | 保存每项决定和沟通简介，沉淀个人/项目习惯，避免压缩丢细节 | 本项目记录及团队的持续记录机制 | D-U06 |

| H-05 | 根据每个项目选择合适视觉风格，不把喜欢的单一作品固定为所有项目模板 | 本融合团队的设计方法 | D-U09 |

## 项目习惯

| ID | 当前约定 | 依据 |
|---|---|---|
| P-01 | 保留开发前边界；档案已安装到本机 ZCode 用户级（入口技能 + 5 成员 agents），服务边界仍止于开发前 | 初稿 Q1/Q3，D-I01/D-I03、D-U07 |
| P-02 | 5 位专业成员加主理人，分析师兼具调研模式 | D-A01 |
| P-03 | 当前 README、提示词与配套规范为唯一有效设计；旧稿和过程进 history | D-U04、D-A02 |
| P-04 | 外部原版专家/专家团档案只读，引用其机制并重新设计 | 仓库 AGENTS.md / README.md |
| P-05 | 记录留在本项目；跨项目复用个人习惯先核对，不自动改全局记忆 | D-A03 |

## 当前关键决定索引

| D-ID | 生效结论简述 | 当前权威位置 |
|---|---|---|
| D-U01 | 按整体评审建议优化 | 提示词设计稿及 references |
| D-U02 | 深度沟通与 grill me 可选接入 | references/discussion.md |
| D-U03 | 扩展查看其他本地专家团的可借鉴方法 | references/sources.md |
| D-U04 | 唯一完整当前稿、独立历史目录 | references/documents.md |
| D-U05 | 主文档索引 + 功能子文档，按需读取 | templates/prd.md、templates/feature.md |
| D-U06 | 全量决定与逐轮摘要，加工作共识恢复入口 | references/continuity.md |
| D-A01 | 保留现有 6 人骨架，新增能力不额外增席 | README.md |
| D-A04 | 质量结论与修订预算分离，保留未验证状态 | references/review.md |
| D-U07 | 已安装 ZCode 用户级，用户已有待办项目试用 | 移植zcode/安装说明.md |
| D-U08 | 根据待办原型与参考成品诊断视觉问题 | history/conversations/2026-10-29-visual-loop.md |
| D-U09 | 执行视觉流程升级，按项目选择不同风格 | references/visual-design.md |
| D-A05 | 代表页面与轻量路由，行为/视觉证据分别判断 | references/review.md、references/runtime.md |

| D-U10 | 未回答 A/B 不能记录成选 A，补实际答复/代选授权证据 | references/visual-design.md、references/continuity.md |

| D-U11 | 目录统一为 fused-mp-req-team | history/decisions.md |
| D-U12 / D-A06 | 三团协同优化，保留职责及未答选择 | history/2026-10-31-workflow-optimization.md |

## 当前未决与依赖

本轮安装同步与复核已完成，真实 ZCode 新会话行为尚未实测。历史待办项目的 A/B、Q-010 状态属于旧业务上下文，恢复该项目时读取其自身工作共识与实际答复，不从本维护档案推定当前选择。

## 产物与恢复指针

- 当前入口：[README](README.md)、[主理人](提示词设计稿/mp-req-lead.md)。
- 全量决定：[决定台账](history/decisions.md)。
- 沟通摘要：[设计优化会话](history/conversations/2026-10-29-design-refinement.md)、[ZCode 安装会话](history/conversations/2026-10-29-zcode-install.md)、[视觉流程会话](history/conversations/2026-10-29-visual-loop.md)。
- 修改记录：[设计变更](history/design-changes.md)。
- ZCode 安装快照与适配说明：[移植zcode](移植zcode/安装说明.md)；生效文件在 `~/.zcode/skills/fused-mp-req-team/` 与 `~/.zcode/agents/fused-mp-req-*.md`。
- 已保存到：C-06；用户决定 D-U01 至 D-U12；授权设计决定 D-A01 至 D-A06。
- 选向修复核验：[记录](history/reviews/2026-10-30-selection-evidence-validation.md)。
- 核验依据：[视觉流程核验](history/reviews/2026-10-29-visual-loop-validation.md)。
- 未完成验证：新版 ZCode 实际生成、图片读取和独立视觉复核；不把规则推演当真实执行。
- 当前下一步：在新 ZCode 会话验证规则加载与交互走查。业务试点以其项目工作共识及授权为依据。

本轮恢复指针：[工作流优化与验证](history/2026-10-31-workflow-optimization.md)，当前决定 D-U12/D-A06。下一步是已授权项目内的真实试点，当前无业务测试进程；不从本设计档案继承业务操作授权。

当前维护补充（2026-11-01）：按用户要求完成明确交接缺口修复，源稿/安装/快照统一维护；见 [修复记录](history/2026-11-01-handoff-gap-fixes.md)。角色、工具白名单与质量门保持；真实运行仍待项目试点。

## 当前恢复指针 · 2026-11-04

- 用户授权：D-U13；变更：CHG-DESIGN-007。
- 当前任务：[行为规则复审修复](history/reviews/2026-11-04-behavior-review-fixes.md)，原方案已归档至 history/design。
- 包检查命令：`python3 ../fused-mp-tooling/team_package.py --team req`（本团队目录执行）。
- 当前状态：源稿、ZCode 安装/快照及 manifest 同步完成；49 项测试、换根生成、引用与哈希核验通过；复审无新增阻塞。不从旧 C-06 恢复本轮。
- 宿主范围：ZCode；Codex/Claude 安装未同步，不能宣称跨宿主升级完成。


## Codex 适配修复完成 · 2026-11-05

- 用户已授权修复 Codex 适配复核发现的5项问题；源维护工具、Codex 生效件及移植codex快照已同步。
- 当前 Codex 清单为 schema=2，派发角色字段按现场接口映射（当前 agent_type）；需求团新版规则已纳入。70项维护回归、独立正确性复核、哈希/引用及重复同步检查通过。
- 记录与证据：[Codex修复记录](../fused-mp-tooling/history/2026-11-04-codex-adaptation-fixes/report.md)。本轮仅同步Codex，其他宿主安装不从本记录推断已升级。
- 下一步仅在新会话核验加载版本，业务运行以具体项目授权为依据；完整业务协作、微信/浏览器与跨会话恢复仍未实测。
