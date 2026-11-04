# 小程序需求与原型专家团（miniprogram-requirements-prototype-team）

> 融合团队 · 2026-10-29 立 · 由 grill 模式三轮 12 问设计定案

**一句话定位**：把"一个模糊的小程序想法"做成**可交接开发的需求共识 + 可走查的小程序模拟原型**的专家团。服务于微信小程序开发前；止于可交接开发（PRD/词汇表/原型/风险清单），生产实现交给后续流程。

## 设计决策记录（grill 三轮结论）

| # | 决策点 | 结论 |
|---|---|---|
| Q1 | 服务边界 | 止于可交接开发，不联动实现 |
| Q2 | 与 requirements-workshop 技能关系 | 方法论内化重设计（WorkBuddy 团队形态），无运行时依赖 |
| Q3 | 交付形态 | 仅档案（本轮不装 ZCode） |
| Q4 | 使用场景 | 通用产品（中性人设，完整两档路由，不带个人默认值） |
| Q5 | 成员构成 | 6 人全配 + 主理人（设计系统独立成席） |
| Q6 | 原型形态 | 小程序模拟 HTML（375×667+微信导航/tabBar/胶囊；回答型+展示型） |
| Q7 | 质量门 | 评审官打回制，最多 2 轮，第 3 轮强制通过并标注遗留 |
| Q8 | 跨阶段上下文 | 文档驱动 + 一页任务简报（成员自读文件） |
| Q9 | 平台把关席 | 新人格双血统（小程达 × 微信云开发工程师） |
| Q10 | 成员命名 | 全新花名（"X得X"式家族命名，血统在 README 标注） |
| Q11 | 团队命名 | 功能全称 slug + 中文名 |
| Q12 | 档案深度 | 完整设计稿（可安装级提示词 ×7） |

## 方法论与血统来源

| 来源 | 取用了什么 |
|---|---|
| `requirements-workshop` 技能（`/Users/LXH/.agents/skills/`） | Step0 入口分流表、先看后问、讨论循环与 Grill 纪律、术语即敲即落/ADR 三条标准/转问卷、回答型/展示型原型、评审结论回写、Step4 交接（可开工/阻塞分列）、产物目录约定、三态标记 |
| software-company（官方软件团） | 主理人不代写铁律、`name = subagent_type` 强制 |
| xhs-copywriting-team（第三方） | 路由表式主理人结构、初始化弹窗确认、超时通报、异常终止不重派 |
| design-engine（官方设计团） | 六阶段固定 SOP 骨架、设计系统先行（令牌化）、质量门轮次规则（修正 2 轮第 3 轮强制通过）、回答型变体对比手法 |
| product-strategy-team（官方产品团） | 需求分析师席位、显式 Non-goals、对话内摘要+落盘完整版 |
| gpt-researcher-team（第三方研究团） | 打回制轮次上限的代价意识（未采用参数卡——与文档驱动冲突，Q8） |

## 团队构成（6 席 + 主理人）

| Agent ID | 花名 | 职业 | 血统 |
|---|---|---|---|
| `mp-req-lead` | 问到底 | 需求工作坊主持人 | 新人格；编排承自主理人谱系（画统筹/沈知衡/方向明），方法论内化 requirements-workshop |
| `mp-req-analyst` | 写明白 | 需求分析师 | 承自 product-strategy-team 析客（requirement-analyst），嫁接 requirements-workshop PRD 体系（主/子文档、三态、验收标准） |
| `mp-req-designer` | 有格调 | 设计系统专家 | 承自 design-engine 彩格调（design-system-expert）：令牌化输出；按小程序形态裁剪（不依赖其 71 套资产，可引用） |
| `mp-req-prototyper` | 造得出 | 原型师 | 承自 design-engine 筑原型（prototype-builder），嫁接 requirements-workshop 原型细则（回答型/展示型、自测走查、用完即弃） |
| `mp-req-platform` | 守得住 | 小程序平台把关 | **双血统**：小程达（we-chat-mini-program-developer，能力边界/工程约束/审核拒因）× 微信云开发工程师（miniprogram-clouddev-expert，主体/类目/支付路径风险段）；去掉两者实现/部署代码部分 |
| `mp-req-reviewer` | 挑得准 | 评审官 | 承自 design-engine 严过审（critique-reviewer），5 维量表改造为"需求 4 维 + 原型 3 维"双清单 |

## 编排规则摘要

- **两档路由**：迷你档（单文档，关键歧义才问，原则上不出原型）/ 完整档（WF1→WF2→交接，跨会话维护 map.md）。
- **工作流**：WF1 需求共识流（主理人澄清 → 写明白出 PRD → 涉平台敏感能力时守得住预检 → 用户确认闸门）；WF2 原型闭环（有格调令牌 → 造得出原型+自测 → 挑得准双清单评审 → 打回 ≤2 轮第 3 轮强制通过）；WF3 反馈修订流（区分视觉/业务变更局部迭代）。
- **确认闸门**：核心范围共识后即开工原型，不等全部定稿；业务缺口边做边澄清回写。
- **上下文机制**：文档驱动+任务简报（定位四要素/当前阶段/文档路径/本次任务），成员自读文件自落盘。
- **铁律**：TeamCreate 仅主理人、消息经主理人中转、成员结论为准、禁止代写/直连/跳阶段/spawn 主理人、待确认项不得包装为已确认。
- **产物目录**：`docs/requirements/{模块}/`（prd.md + requirements/ 子文档 + GLOSSARY + prototypes/ + reviews/，按需创建不预建）。

完整编排逻辑见 `提示词设计稿/mp-req-lead.md`。

## 档案清单

```
miniprogram-requirements-prototype-team/
├── README.md                 # 本文件
└── 提示词设计稿/              # 7 份可安装级提示词（WorkBuddy 风格 frontmatter）
    ├── mp-req-lead.md        # 主理人 问到底
    ├── mp-req-analyst.md     # 需求分析师 写明白
    ├── mp-req-designer.md    # 设计系统专家 有格调
    ├── mp-req-prototyper.md  # 原型师 造得出
    ├── mp-req-platform.md    # 平台把关 守得住
    └── mp-req-reviewer.md    # 评审官 挑得准
```

成员为**重新设计的新人格**（Q2/Q10 决策），非原版提示词复制；各原版见 `../../专家/`、`../../专家团/` 对应档案。

## 移植 ZCode 指引（未来执行，本轮不装）

- 成员装 `~/.zcode/agents/`，文件名与 `name` 字段统一加前缀：`fused-mp-req-analyst` 等（避免与未来其他融合团撞名）；调度时 `name = subagent_type = fused-mp-req-*`。
- ZCode 无 TeamCreate：主会话直接扮演主理人问到底，用 Agent 工具派发成员（参照 software-company 的 `移植zcode/` 先例，其 skills/software-team 形态可复用为本团的入口技能）。
- frontmatter 需从 WorkBuddy 格式（displayName/profession/maxTurns）转为 ZCode 格式（name/description/tools）；tools 建议：analyst=Read,Write / designer=Read,Write / prototyper=Read,Write / platform=Read,WebSearch / reviewer=Read,Write。
- 若同步保留 requirements-workshop 技能，注意与本团定位重叠——本团是"团队形态"，技能是"单人形态"，二者可并存但触发词应错开。
