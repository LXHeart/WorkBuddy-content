# 融合来源与取舍

本页是设计溯源，按需要阅读，不是运行依赖。下列资料均为本地档案；本轮浏览了现有专家/专家团身份卡，并对相关机制查看原文。引用原版只读，不将其身份锁定、强制审批或生产实施规则整体搬入本团。

| 来源 | 吸收的机制 | 在本团的落点 | 不照搬的部分 |
|---|---|---|---|
| [requirements-workshop](/Users/LXH/.agents/skills/requirements-workshop/SKILL.md) 及其 3 份 references | 先读后问、入口裁剪、主子文档、三态、回答/展示原型、双端联动、按功能交接 | lead、documents、discussion、prototyping、review | 旧日志位置改为集中 history；参考规则内化，无硬依赖 |
| [grill-me](/Users/LXH/.claude/skills/grill-me/SKILL.md) / [grilling](/Users/LXH/.claude/skills/grilling/SKILL.md) | 决策依赖树、frontier、分轮推荐、事实由工具查证 | discussion、主理人深度访谈 | 不把所有问题一口气压给用户；不以 frontier 空推断完成；已有授权不再强制总确认 |
| [产品战略团用户研究员](/Users/LXH/claude/WorkBuddy-content/专家团/product-strategy-team/原版提示词/user-researcher.md) / [竞品分析师](/Users/LXH/claude/WorkBuddy-content/专家团/product-strategy-team/原版提示词/competitive-analyst.md) / [playbook](/Users/LXH/claude/WorkBuddy-content/专家团/product-strategy-team/skills/product-playbook/SKILL.md) | 证据关联、观察/洞察/建议、反例、按问题做竞品分析 | analyst 调研模式、research | 不强造样本、KPI 与量化优先级；不新增固定研究席 |
| [课题研究员](/Users/LXH/claude/WorkBuddy-content/专家团/gpt-researcher-team/原版提示词/topic-researcher.md) | 来源池、事实与观点分离、时间与来源可追溯 | research、platform | 不硬凑来源数量、章节长度与统一时效窗口 |
| [代码审查团记忆机制](/Users/LXH/claude/WorkBuddy-content/专家团/code-review-team/skills/references/memory-loop.md) | 原始记录持久保留，压缩摘要只作索引，历史不能代替当前取证 | continuity、工作共识、history | 不搬评分脚本和复杂归因库；用户未决与假设可记录但清楚标状态 |
| [UI 设计师](/Users/LXH/claude/WorkBuddy-content/专家/ui-designer/原版提示词/ui-designer.md) | 信息层级、组件状态、可读与可操作、按端适配 | designer、prototyping、review | 不搬身份锁定、未经验证的可用性指标或字体模板 |
| [内容创作团主理人](/Users/LXH/claude/WorkBuddy-content/专家团/ai-content-creator-team/原版提示词/ai-content-creator-team-lead.md) | 派发前能力匹配，失败后不原样反复误派 | runtime、主理人任务简报 | 不搬多媒体工具链与固定超时承诺 |
| [设计引擎主理人](/Users/LXH/claude/WorkBuddy-content/专家团/design-engine/原版提示词/design-engine-team-lead.md) / [原型师](/Users/LXH/claude/WorkBuddy-content/专家团/design-engine/原版提示词/prototype-builder.md) | 共享规范、独立评审、单入口资源交付 | designer、prototyper、review | 不沿用达到轮次后强制通过；不强制每次重选系统；先验证代表画面再扩充令牌 |
| [软件团主理人](/Users/LXH/claude/WorkBuddy-content/专家团/software-company/原版提示词/software-team-lead.md) | 专业分工、主理人编排、真实调度 | lead、runtime | 不扩展至生产实施；主理人可以维护沟通与决定记录 |
| [小红书团主理人](/Users/LXH/claude/WorkBuddy-content/专家团/xhs-copywriting-team/原版提示词/xhs-copywriting-lead.md) | 路由、上下文参数下发、经验留存 | lead、任务简报、continuity | 不强制初始化弹窗，不把每次当前稿输出到不同时间戳目录 |
| [小程达](/Users/LXH/claude/WorkBuddy-content/专家/we-chat-mini-program-developer/原版提示词/we-chat-mini-program-developer.md) / [微信云开发工程师](/Users/LXH/claude/WorkBuddy-content/专家/miniprogram-clouddev-expert/原版提示词/miniprogram-clouddev-expert.md) | 平台检查维度、风险前置、引用优先 | platform | 不复制政策阈值当永久事实，不引入实现/部署流程 |

也查看了高级开发工程师与内容写作专家的档案。前者的“产出后验证与报告”已被原型走查覆盖，后者的内容生产机制与本团核心目标关联较弱，未为增加来源而引入额外角色或环节。

## 视觉流程补充来源

- [frontend-design](/Users/LXH/.agents/skills/frontend-design/SKILL.md)：吸收基于题材与任务的设计判断、字体/构图/内容共同设计、构建前后自评；内化为 visual-design.md。小程序不机械套营销页 hero、多字体或强装饰，来源文件不是运行硬依赖。
- [workspace-builder 本地提示词](/Users/LXH/.workbuddy/plugins/marketplaces/experts/plugins/workspace-builder/agents/workspace-builder.md)：借鉴真实示例内容、SVG 图标与自包含页面。参考成品提供视觉分析素材，不将其配色固定为通用模板，不搬入云存储/部署边界，也不据此认定生成质量仅由插件提示词决定。

## 2026-10-31 工作流补充来源

本轮借鉴范围、固定上游版本与未验证边界见 [工作流实施记录](/Users/LXH/claude/WorkBuddy-content/融合/fused-mp-req-team/history/2026-10-31-workflow-optimization.md)。资料是研究证据，不赋予子代理、安装、Git 推送或外发权限。包升级时按 [维护工具](/Users/LXH/claude/WorkBuddy-content/融合/fused-mp-tooling/README.md) 核源稿/安装/快照；实际业务不必每次重读来源库。
