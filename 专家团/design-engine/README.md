# 设计原型专家团(design-engine)

- 市场ID:`DesignEngineTeam`(运行时 ID:`ex_gsr4H8g0Lv6m`)· 插件 slug:`design-engine` · 版本 1.0.1 · 分类:01-产品设计 · 官方出品(isOPC,作者:WorkBuddy团队)
- 主理人:`design-engine-team-lead` 画统筹 · 设计编排师(maxTurns 200;frontmatter 含双语 displayName/profession,比其他主理人丰富)
- 定位:6 角色 AI 设计团队,覆盖从需求发现到品牌级原型交付的完整工作流,**内置 71 套设计系统**
- 标签:设计系统 / 原型生成 / 品牌设计
- 获取方式:本机镜像 + 启用缓存(agents 已核对一致);manifest 与 3 个团队专属技能一并归档
- **命名漂移记录**:市场条目中需求分析师的成员 id 为 `exchange-analyst`(还带一个异常的 `evidence` 前缀值),而 manifest `teamInfo`、bundle 文件名、`promptFile` 三者一致为 `discovery-analyst`——**以 manifest 为准**,这是又一次"市场元数据漂移"实例

## 团队构成

| 角色 | Agent ID | 花名 | 职责 |
|---|---|---|---|
| 主理人(lead) | `design-engine-team-lead` | 画统筹 | 理解意图、按阶段调度、确保品牌级交付 |
| 需求发现分析师 | `discovery-analyst` | 许明需 | 引导明确设计场景/受众/调性/品牌/规模 |
| 设计系统专家 | `design-system-expert` | 彩格调 | 从 71 套设计系统匹配定制,生成设计令牌 |
| 原型构建师 | `prototype-builder` | 筑原型 | 基于设计系统+模板生成 HTML/CSS 原型 |
| 质量审查官 | `critique-reviewer` | 严过审 | 5 维评审 + Anti-Slop 门控 |
| 导出交付专家 | `export-specialist` | 交付达 | 导出 HTML/PDF/PPTX,资源内联可独立运行 |

## 编排设计(主理人提示词要点)

**六阶段固定 SOP**(不可跳过)+ 简单问题单 agent 直调路由(只要设计系统推荐→彩格调 / 只要审查→严过审 / 只要导出→交付达):

```
Phase 1 需求发现(许明需)→ [需求摘要]
Phase 2 设计系统选择(彩格调)→ [设计令牌文档]  ★鼓励用户参与选择
Phase 3 原型生成(筑原型)→ [HTML/CSS 原型]
Phase 4 质量审查(严过审)→ PASS→Phase 5 / REVISE→打回 Phase 3
Phase 5 导出交付(交付达)→ [最终文件]
Phase 6 主理人汇总交付(设计产出+决策说明+质量报告)
```

- **需求五要素**:场景(落地页/SaaS/仪表盘/移动端/PPT/文档)、受众、调性、品牌上下文、规模;
- **质量门**:5 维评审(哲学/层次/执行/特异性/克制),每维 ≥3/5 才过;不过打回原型构建师,**最多修正 2 轮,第 3 轮强制通过并标注残留问题交付用户决定**;
- 有自有品牌时执行**品牌提取协议**生成 brand-spec;
- 失败兜底:调度失败重试 1 次;需求非常明确可**简化** Phase 1 但**不可跳过**;
- 铁律同款:TeamCreate 仅主理人、消息中转、成员结论为准、`name = subagent_type`。

## 团队专属技能(3 个,已完整镜像,共 48KB)

| 技能 | 内容 |
|---|---|
| `design-systems` | **71 套品牌级设计系统**库;品牌提取协议(brand-extraction-protocol)、设计系统 schema、视觉方向库 |
| `prototype-templates` | 原型模板结构参考 |
| `quality-review` | Anti-Slop 清单(反 AI 味检查)+ 5 维评审量表(critique-5d-rubric) |

**设计类团队的结构特点**:核心资产(71 套设计系统、评审量表)放在 **skills** 里供成员按需加载,agents 提示词本身反而薄——与软件/研究类团队"编排全在主理人提示词"形成对照:重资产团队 = 薄提示词 + 厚技能。

## 已逆向四团队横向速览

| 团队 | 类型 | 质量门 | 轮次上限 | 特色 |
|---|---|---|---|---|
| software-company | 官方·软件 | IS_PASS 审查 + QA 测试 | 修 2 轮/测 2 轮 | 需求分级路由 |
| product-strategy-team | 官方·产品 | 模板固定区 | 无 | 强制落盘 + Non-goals |
| gpt-researcher-team | 第三方·研究 | 6 维审稿 | 3 轮强制通过 | 研究参数卡 + 超时降级 |
| design-engine | 官方·设计 | 5 维 ≥3/5 + Anti-Slop | 修正 2 轮,第 3 轮强制通过 | 71 套设计系统(厚技能) |

## 档案内容

| 文件/子文件夹 | 内容 |
|---|---|
| `plugin.json` | 团队 manifest 原件(v1.0.1) |
| `原版提示词/` | 6 个角色官方原始提示词(未改动) |
| `skills/` | 3 个团队专属技能完整镜像(SKILL.md + references) |
| `移植zcode/` | 暂缺(待移植;技能库较大,移植时 skills 可直接复用或精选) |

本机原始 bundle:`~/.workbuddy/plugins/marketplaces/experts/plugins/design-engine/`(镜像,含 8.9MB 头像未归档)与 `~/.workbuddy/plugins/cache/experts/design-engine/`(启用缓存)。
