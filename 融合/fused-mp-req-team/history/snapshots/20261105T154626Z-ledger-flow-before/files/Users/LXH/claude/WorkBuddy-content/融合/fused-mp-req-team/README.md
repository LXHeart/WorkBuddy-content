# 小程序需求与原型专家团

团队标识：`fused-mp-req-team`；ZCode 入口：`/fused-mp-req-team`。

**定位**：通过事实调研、充分沟通和原型走查，把小程序想法形成可交接开发的需求共识与可操作原型。配套管理后台按业务需要纳入；服务止于开发前，不承担生产实现、正式测试或上线。

当前形态：融合设计档案，**5 位专业成员 + 1 位主理人，共 6 份提示词**；由共享维护工具派生 ZCode、Claude Code、Codex 安装与快照。沿用 requirements-workshop 方法并内化配套细则，无旧技能运行时硬依赖。安装状态与验证边界见本页当前维护版本。

## 成员与责任

| Agent ID | 花名 | 职责 | 主要来源 |
|---|---|---|---|
| mp-req-lead | 问到底 | 用户沟通、分流、决策记录、成员编排、交接汇总 | requirements-workshop；software-company；grill-me / grilling |
| mp-req-analyst | 写明白 | 证据调研、PRD 主/子文档、验收标准与业务词汇 | product-strategy-team 的需求、用户研究、竞品分析方法；gpt-researcher-team |
| mp-req-designer | 有格调 | 按项目选视觉方向、协作打磨关键页面、目视复核并提炼令牌 | design-engine；ui-designer |
| mp-req-prototyper | 造得出 | 回答型/展示型原型、双端模拟、自测走查 | design-engine；requirements-workshop |
| mp-req-platform | 守得住 | 平台事实查证、适用条件、风险与替代建议 | 小程达；微信云开发工程师 |
| mp-req-reviewer | 挑得准 | 需求、行为、视觉与平台分维度评审，复核修改影响 | design-engine；code-review-team |

完整借鉴依据与取舍见 [来源与取舍](references/sources.md)。这些角色是重新设计的新人格，原版档案只读。

## 使用方式

由 [主理人提示词](提示词设计稿/mp-req-lead.md) 进入，按用户目标裁剪流程：

| 入口 | 路线 |
|---|---|
| 模糊想法，要求需求与原型 | 调研与澄清 → PRD → 原型 → 评审 → 按功能交接 |
| 仅梳理需求 / PRD | 澄清 → PRD → 需求侧评审与交接 |
| 已有需求，制作原型 | 复用确认依据 → 补制作缺口 → 原型与评审 |
| 局部修改 | 定位功能与依赖 → 修改 → 受影响范围复核 |
| 小需求 | 少量成员与最少文档；原型类型由交付目的决定 |
| 仅咨询 / 调研 / 评审 | 调用相应成员，输出该范围结果 |
| 跨会话继续 | 读工作共识与相关功能，恢复未决项及下一步 |

**充分沟通**：关键业务选择通过多轮澄清问透；用户明确要求或已在项目习惯中授权深度访谈时，可调用本地 grill-me / grilling。当前使用者已经表达该偏好，见 [工作共识](WORKING-CONTEXT.md)。无独立技能时使用内置 [深度澄清细则](references/discussion.md)，如实说明。已有回答不重复问，用户说收敛或先交稿时交付当前成果及未决项。

**视觉设计**：按项目用户、场景、内容密度与品牌选择风格，不固定一种皮肤。新方向先形成精简简报和代表页面，经实际画面反馈后提炼令牌、扩展完整原型；明确局部修改直接复用现有设计。设计师负责画面，原型师实现，评审独立核验；可选 frontend-design 未注册时使用包内方法。详见 [视觉流程](references/visual-design.md)。

**选向依据**：给出 A/B 后未收到实际答复就保持待选；推荐/预选不能算选择。明确授权团队代选时如实记团队决定，不能记为用户选 A。

**质量门**：初审后最多自动修订 2 次，每次复审。达到上限保留真实 PASS / REVISE / NOT-VERIFIED，交付当前稿及受阻范围，不将次数用作通过依据。讨论深度不受此修订次数限制。需求、原型行为、原型视觉和平台分别记录；必要视觉未目视时总评不能是 PASS。

## 最新稿、上下文与历史

- 最新 PRD 始终是一份主文档 + 按功能拆分的完整子文档；极小独立需求可用单文档。局部修改后对应子文档仍是完整当前规则，不仅写增量。
- 展示型原型只保留一个当前入口；不同端及场景由入口切换，不产生“最终版2”。
- 最新需求正文和原型页面不展示变更记录、旧方案、聊天记录或评审流水；当前未决项仍如实表达。
- 项目工作共识文档保存当前生效的个人协作偏好、项目约定、关键决定索引、未决项和恢复指针。全部沟通摘要、决策演变及修改过程放到独立 history 目录，摘要压缩不删除来源。
- 讨论某项需求时读取工作共识相关段、主文档索引、目标子文档及必要依赖，不默认通读其他功能。

生成业务项目的目录、模板与维护责任见 [文档规范](references/documents.md) 和 [连续性记录](references/continuity.md)。本档案自身也按此原则维护当前文件与历史。

## 设计包导航

| 文件 | 用途 |
|---|---|
| [提示词设计稿](提示词设计稿/) | 6 位角色的当前提示词 |
| [工作共识](WORKING-CONTEXT.md) | 本融合设计当前习惯、决策依据及恢复入口 |
| [沟通与 Grill](references/discussion.md) | 逐层追问、事实查证、收敛规则 |
| [文档与模板](references/documents.md) | 主/子文档、唯一当前稿、编号与写入责任 |
| [持续记录](references/continuity.md) | 全量决定、逐轮摘要、习惯提取与恢复 |
| [调研方法](references/research.md) | 证据、反例、需求与优先级 |
| [视觉设计](references/visual-design.md) | 项目方向、关键页面、截图反馈与视觉判断 |
| [原型规范](references/prototyping.md) | 双端、交互、视觉和实际走查 |
| [评审规范](references/review.md) | 质量结论、有限修订和关联复核 |
| [运行适配](references/runtime.md) | 能力矩阵、缺失能力处理与移植要求 |
| [历史记录](history/) | 初稿快照、评审、沟通、决策与设计修改日志 |

## 安装与适配边界

已于 2026-10-29 安装到本机 ZCode 用户级（D-U07）：入口技能 `~/.zcode/skills/fused-mp-req-team/`（SKILL.md + references + templates）+ 5 个成员 agents（`fused-` 前缀）；安装副本与包内引用均使用绝对路径。安装时必须将 `references/` 与 `templates/` 一同部署,不能只复制 6 份提示词。WorkBuddy 使用其真实团队接口;ZCode 实装按先例将主理人映射为入口技能(主会话扮演)、成员映射为 agents。快照与适配细节见 [移植zcode/安装说明](移植zcode/安装说明.md);用户已有待办项目试用；本次视觉流程升级已做静态核验，尚未在 ZCode 新会话执行生成试跑，验证记录见 [视觉流程核验](history/reviews/2026-10-29-visual-loop-validation.md)。

来源路径是设计溯源，不是运行硬依赖。独立 grill-me 为可选增强；requirements-workshop 作为单人流程与本团并存时，通过显式团队入口区分，避免重复执行。

## 当前维护版本

2026-11-05-usage-optimization-v1：依据 [CC Helper 实际使用复盘](history/reviews/2026-11-05-cc-helper-usage-review.md)，优化改版范围、视觉受阻收口、按影响验证、单一恢复点、阶段回传与跨模块指标口径。变更、备份、同步与场景核验见 [实施记录](history/reviews/2026-11-05-usage-optimization-validation.md)。沿用专业职责、独立评审和质量门；新版本完整业务流程仍待实测。仅维护团队包时读取 [共享维护工具](../fused-mp-tooling/README.md)，普通业务任务不必加载。
