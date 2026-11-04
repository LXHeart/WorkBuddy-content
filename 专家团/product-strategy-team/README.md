# 产品战略团队(product-strategy-team)

- 市场ID:`ProductStrategyTeam`(运行时 ID:`ex_LqCvsVsLOp3J`)· 插件 slug:`product-strategy-team` · 版本 1.0.0 · 分类:01-产品设计 · 官方出品(isOPC,作者:WorkBuddy团队)
- 主理人:`product-director` 方向明 · 产品舵手(maxTurns 200)
- 定位:产品总监带 5 位产品专家,覆盖从构思到上线的完整产品生命周期
- 标签:产品战略 / 竞品分析 / 路线图规划;快捷指令:功能规格书 / 竞品分析 / 路线图规划
- 获取方式:本机镜像 + 启用缓存(已核对一致);manifest 样例已从 `专家团/` 根目录**归位**到本文件夹

## 团队构成

| 角色 | Agent ID | 人设 | 职责 |
|---|---|---|---|
| 主理人(lead) | `product-director` | 方向明 · 产品舵手 | 编排 5 条工作流,汇总交付 |
| 需求分析师 | `requirement-analyst` | 析客 | PRD/功能规格书、需求分析、范围管理 |
| 用户研究员 | `user-researcher` | 瑞思 | 用户调研综合分析、洞察提炼 |
| 竞品分析师 | `competitive-analyst` | 竞析 | 竞品分析、市场定位、Battle Card |
| 数据分析师 | `data-analyst` | 数析 | 指标追踪、数据分析、指标评审 |
| 路线图规划师 | `roadmap-planner` | 路径 | 路线图管理、迭代规划、干系人沟通 |

## 编排设计(主理人提示词要点,8.9KB)

**五条预设工作流**(每条都是显式的成员调度序列):

1. **功能规格书**:瑞思(用户研究)→ 竞析(竞品调查)→ 数析(指标)→ 析客(汇总写 PRD)→ 路径(优先级+时间线)→ 交付
2. **竞品分析**:竞析(全面研究)→ 数析(市场数据)→ 瑞思(用户感知)→ 整合报告
3. **路线图规划**:数析(指标评审)→ 瑞思(反馈趋势)→ 竞析(竞品动态)→ 路径(路线图更新)→ 干系人文档
4. **产品头脑风暴**:全员**并行** brainstorm → 数析(数据验证)→ 析客(最佳想法转功能概述)
5. **利益相关者更新**:数析(指标摘要)→ 路径(进度)→ 按受众三版本(高管/工程/设计)

编排原则:数据驱动 / 用户视角 / 并行工作 / 结构化输出 / **范围控制(显式 Non-goals)**。

**最大特色:强制落盘规范**(与 software-company"仅用户要求时才落盘"相反):

- 固定位置 `{工作空间}/deliverables/product-strategy/`,文件命名 `<工作流类型>-<主题>-<日期>.md`;
- 所有报告必含 4 个固定区:TL;DR(3-5 行)/ 核心结论卡片(推荐方案/优先级/影响/资源/风险)/ 行动清单(负责人+时间窗)/ 待确认·假设·**Non-goals**,外加"数据来源 & 成员产出索引";
- 每条工作流有专属正文模板(PRD 10 节、竞品分析 7 节、路线图 5 节…);
- **对话内只输出摘要**(TL;DR+卡片+3-5 条行动项),完整内容在 md,末尾必须告知落盘路径。

铁律与 software-company 同款:TeamCreate 仅主理人、消息中转、成员结论为准、`name = subagent_type` 强制、禁止主理人代写。

## 新发现:团队插件可附带 skill(第二入口)

bundle 内含 `skills/product-playbook/SKILL.md`(7.6KB)——**产品战略团队手册**,覆盖 8 项核心能力(需求文档/路线图/竞品分析/用户研究/指标评审/Sprint 规划/干系人沟通/头脑风暴),声明"涉及任何产品管理请求时自动触发",内含各能力的工作流程与输出模板。**manifest 未声明该 skill**(与 ui-designer 的技能清单漂移同款问题),但 bundle 实际打包。已镜像归档到本档案 `skills/` 子目录。这证明:团队除了"主理人 agent"入口外,还可带"手册 skill"入口——移植 ZCode 时可作为 skill + agents 的双形态参考。

## 已逆向三个团队的主理人风格谱系

| 团队 | 主理人风格 | 关键机制 |
|---|---|---|
| software-company(官方) | 流水线型 | 需求分级路由 + SOP + IS_PASS/QA 2 轮 |
| product-strategy-team(官方) | 模板落盘型 | 5 工作流 + 强制落盘 + 固定收口结构 + Non-goals |
| gpt-researcher-team(第三方) | 状态机型 | 研究参数卡 + 审稿 3 轮强制通过 + 超时降级 + 并行 |

## 档案内容

| 文件/子文件夹 | 内容 |
|---|---|
| `plugin.json` | 团队 manifest 原件(v1.0.0,原为 `专家团/` 根目录的 manifest 样例,已归位) |
| `原版提示词/` | 6 个角色官方原始提示词(未改动) |
| `skills/product-playbook/SKILL.md` | 团队手册 skill 原文(镜像自 bundle) |
| `移植zcode/` | 暂缺(待移植) |

本机原始 bundle:`~/.workbuddy/plugins/cache/experts/product-strategy-team/1.0.0/`(镜像同路径 `marketplaces/experts/plugins/` 下)。
