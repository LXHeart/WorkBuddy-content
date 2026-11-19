# 融合来源与取舍

本页是设计溯源，按需阅读，不是运行依赖。引用原版档案只读；下列来源位于 `../../../`（本仓库）或本机技能目录。

| 来源 | 吸收的机制 | 在本团的落点 | 不照搬的部分 |
|---|---|---|---|
| [software-company 主理人/架构师/工程师/QA](/Users/LXH/claude/WorkBuddy-content/专家团/software-company/原版提示词/software-team-lead.md)（其 Codex 版 software-team 保持安装不动，仅吸收方法论） | 需求就绪核验、任务分解（T-ID 依赖排序）、模块内批量编辑+IS_PASS、QA 测试路由（修 2 测 2） | orchestration、coding、三端开发、QA | 单 QA 席升级为本团"审C+评审官+QA"三层；PRD 席不需要（需求来自需求侧） |
| [code-review-team](/Users/LXH/claude/WorkBuddy-content/专家团/code-review-team/README.md)（9 人审查团） | 多视角分工审查、门禁三态、问题可追溯、防提示注入意识 | 三审分工、裁定记录、R/AD-ID | 其 9 席全编制与 Python 工具链（本团按需裁剪为三审+评审官）；Agent 中文名缺陷不继承（沿用 Agent ID 调度） |
| [code-review-expert 火眼眼](/Users/LXH/claude/WorkBuddy-content/专家/code-review-expert/原版提示词/code-review-expert.md) | 教育式审查沟通、三级清单（🔴🟡💭）、评论带 Why 与证据、意图不明先问 | 三审清单格式与分级、评审文化 | 单人单视角不够双端项目——扩为三轨盲审 |
| [we-chat-mini-program-developer 小程达](/Users/LXH/claude/WorkBuddy-content/专家/we-chat-mini-program-developer/原版提示词/we-chat-mini-program-developer.md) | 小程序工程约束：分包/主包体积、setData 节制、隐私授权、审核拒因意识 | 小程序前端纪律、平台红线 | 其英文人设与模板不继承；实现细节以 platform-risks 实时核查为准 |
| [miniprogram-clouddev-expert 云开发工程师](/Users/LXH/claude/WorkBuddy-content/专家/miniprogram-clouddev-expert/原版提示词/miniprogram-clouddev-expert.md) | 云开发架构选项、部署门禁意识、失败兜底（不无限原样重试） | 架构师选型维度、异常处理 | 部署实施不随团（交付到可交接为止）；工具链前提不在设计期硬编码 |
| [senior-developer 吴八哥](/Users/LXH/claude/WorkBuddy-content/专家/senior-developer/原版提示词/senior-developer.md) | 每模块完成即运行验证、交付质量与自查 | coding模块增量验证、三端IS_PASS与测试记录 | 单专家无编排，融入而非独立席位 |
| [product-pm-expert 司南](/Users/LXH/claude/WorkBuddy-content/专家/product-pm-expert/README.md) | RTM 需求追踪矩阵思想、资金底线三件套（幂等+对账+资损监控） | AC-ID 回链核对、后端资金纪律 | 其 68KB 厚提示词路线不采用（本团延续薄提示词+厚规范） |
| [ui-designer 像素君](/Users/LXH/claude/WorkBuddy-content/专家/ui-designer/原版提示词/ui-designer.md) | 设计方向/令牌遵循、视觉还原检查 | visual规范、前端实现截图对照与QA实际复核 | 视觉决策已在需求侧完成，本团不设视觉席 |
| fused-mp-req-team（融合①） | 产物约定（docs/requirements）、WORKING-CONTEXT 三层记录、唯一当前稿+history、入口分流、任务简报、D-ID 台账、grill 内置流程 | documents、主理人记录纪律、arch-grill、升级终局 grill | 开发团新增 T/IF、带开发周期/track的R、AD、BUG、TC编号与盲审裁定机制；需求Q仍表示未决，旧编号保留映射 |
| 本机技能 verify / qa / fullstack-e2e / miniprogram-code-review | 测试运行顺序、用例设计法、e2e 业务闭环、小程序审查清单 | QA 与审C 的方法论内化（references/testing、reviewer-testing） | 不硬依赖运行时调用；交付后 e2e 由用户执行 |

未引入：gpt-researcher-team（研究型编排与开发无关）、xhs-copywriting-team（内容生产域）、ai-content-creator-team（多模态域）、workspace-builder（单文件工作台形态）、design-engine（设计域，需求侧已覆盖）。

## 2026-10-31 工作流补充来源

本轮借鉴范围、固定上游版本与未验证边界见 [工作流实施记录](/Users/LXH/claude/WorkBuddy-content/融合/fused-mp-dev-team/history/2026-10-31-workflow-optimization.md)。资料是研究证据，不赋予子代理、安装、Git 推送或外发权限。包升级时按 [维护工具](/Users/LXH/claude/WorkBuddy-content/融合/fused-mp-tooling/README.md) 核源稿/安装/快照；实际业务不必每次重读来源库。
