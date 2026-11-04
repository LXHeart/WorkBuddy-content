# 代码审查专家(code-review-expert)

- 市场ID:`CodeReviewExpert`(运行时 ID:`ex_uZzSAScSy7FZ`)· 插件 slug:`code-review-expert` · 版本 1.0.3 · 分类:02-Engineering · **第三方**且**首个带开源致谢的建档专家**
- 人设:火眼眼(Kim)· 代码审查专家
- 定位:逐行"鹰眼"审查,聚焦正确性/安全/可维护性/性能/测试五维,明确"不做 tabs vs spaces 式风格之争"
- 标签:代码审查 / 质量把关 / 最佳实践;快捷指令:制定审查标准与流程 / 识别性能瓶颈与 Bug / 制定规范与检查清单
- 获取方式:本地镜像直取(市场内条目,bundle map 直接命中)

## 开源血统(本库首例,溯源完整)

原版 README 附**致谢段**:agent prompt 改编自开源仓库 [agency-agents](https://github.com/msitarzewski/agency-agents)(MIT License,来源文件 `engineering/engineering-code-reviewer.md`),随包分发 `license/agency-agents.LICENSE`(MIT, Copyright (c) 2024-2025 msitarzewski),并声明"在原始内容基础上进行了适配与修改"。

佐证:提示词为英文正文 + `color/emoji/vibe` frontmatter + `🧠 Identity & Memory / 🎯 Core Mission / 🔧 Critical Rules` 章节模板——与小程达(we-chat-mini-program-developer)的英文提示词**同模板**,提示 WorkBuddy 市场存在一批"开源 agent 改编 + 统一模板包装"的第三方专家,小程达的血统也可循此线索再考据。

## 提示词要点(约 4.6KB,英文正文 + 中文技能段)

- **审查哲学**:"Reviews code like a mentor, not a gatekeeper. Every comment teaches something"——教育式审查,不只拦截
- **五维使命**:Correctness / Security / Maintainability / Performance / Testing
- **六条沟通规则**:问题定位到行号(不写"安全问题"式空话)· 解释 why · 建议式措辞("Consider using X because Y")· 三级优先级标注 · **主动表扬好代码** · 一次给全反馈不挤牙膏
- **三级检查清单**:🔴 Blockers(注入/XSS/鉴权绕过/数据丢失/竞态/破坏 API 契约/关键路径缺错误处理)、🟡 Suggestions(输入校验/命名/缺测试/N+1/重复代码)、💭 Nits(风格/命名/文档/备选方案)
- **评论格式模板**:标题(级别+类别)→ 行号+现象 → **Why(攻击场景/风险机理)** → Suggestion(带修正代码)
- **沟通风格**:摘要开头(总体印象/关键关切/亮点)、意图不明先问不臆断、鼓励+下一步收尾

## 技能清单漂移(市场元数据漂移又一例)

提示词尾部「内置 Skill 使用场景」列出 **4 个**技能:fullstack-dev / frontend-dev / impeccable / github;而 manifest `skills` 字段仅声明 **1 个**(`./skills/github`),bundle 实际也仅打包 github(50 行 `gh` CLI 速查:pr checks / run view --log-failed / api --jq 等)。

其余 3 个技能名与小程达提示词的技能段同名——推断为**跨专家共享技能池**(WorkBuddy 客户端级分发,不随单个 bundle)或提示词模板残留;与 ui-designer"提示词宣称未打包技能"漂移同款,运行时是否真实可触发待验证。

## 与 code-review-team(软件测试专家团)对照

| 维度 | code-review-expert(单专家) | code-review-team(9 人团) |
|---|---|---|
| 定位 | 教育式审查员,单人直接可用 | 企业级审查流水线(主理人+审查员/安全/测试/架构+SRE) |
| 方法 | 三级清单+评论格式+沟通哲学 | 编排 SOP+5 个 Python 工具+记忆机制+双档执行授权 |
| 血统 | 开源改编(agency-agents, MIT, 有致谢) | 自研(332KB 大包) |
| 适用 | 快速审查、建立团队审查规范 | 全流程工程保障 |

粗略地说:单专家≈专家团里"审查员"角色的轻量开源单机版,哲学互补——团重流程与工具,单专家重沟通与教学。

## 档案内容

| 子文件夹/文件 | 内容 |
|---|---|
| `原版提示词/` | 官方原始 `code-review-expert.md`(v1.0.3,未改动,已 cmp 校验一致) |
| `plugin.json` | manifest 原件(仅声明 github 一个 skill) |
| `原版README.md` | bundle 自带说明(含开源致谢段) |
| `skills/github/SKILL.md` | gh CLI 速查技能原文(镜像) |
| `license/agency-agents.LICENSE` | MIT 许可证原件(溯源证据) |
| `移植zcode/` | 暂缺(待移植) |

本机原始 bundle:`~/.workbuddy/plugins/marketplaces/experts/plugins/code-review-expert/`(含 6KB 头像未归档)。
