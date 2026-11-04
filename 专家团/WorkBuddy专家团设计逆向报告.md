# WorkBuddy「专家团」设计逆向报告

> 逆向对象:本机 `/Applications/WorkBuddy.app`(v5.9.3,腾讯 WorkBuddy,Electron 应用,底层为 CodeBuddy Agent Harness)
> 方法:解包 `app.asar`、分析 `~/.workbuddy/` 用户数据目录、从应用自身的专家市场 CDN 拉取完整团队定义
> 日期:2026-10-28

---

## 一、总体结论(TL;DR)

WorkBuddy 的「专家团」= **一个插件(Package)+ 一组 Markdown 提示词(每角色一个)+ 一套由主理人(Lead)在运行时编排的 Hub-and-Spoke 多智能体流程**。

- 每个专家/专家团是一个独立插件,从远程市场(CDN 上的 `expert_center.json`,共 429 个专家)下发;
- 团队插件里,**主理人的提示词就是"编排器"**,包含工作流路由、阶段流转、质量关卡、反馈回路的全部规则;
- 成员提示词只定义"专业技能 + 回传协议",成员之间不直连,所有信息经主理人中转;
- 底层由 CodeBuddy Agent Harness 提供通用能力:系统提示词模板渲染、`TeamCreate`/`Agent`/`SendMessage` 工具、子代理(subagent)加载 `agents/*.md`。

其设计思想明显源自 **MetaGPT 的 "Code = SOP(Team)"**(软件开发团队主理人提示词中原话就是这句话)。

---

## 二、存储与分发架构

### 2.1 三层存储

| 层 | 位置 | 内容 |
|---|---|---|
| 内置推荐索引 | `WorkBuddy.app/Contents/Resources/app.asar.unpacked/resources/builtin-expert-recommendations/curated-experts.json` | 60 个精选候选(50 个 `expert` + 10 个 `expert_team`),仅含 id/场景/简介/优先级,用于本地快速推荐 |
| 远程专家市场 | `https://acc-1258344699.cos.accelerate.myqcloud.com/workbuddy/expert-marketplace/expert_center.json` | 429 个专家/团队的**完整元数据**:成员清单、头像、提示词文件路径、快捷指令、标签 |
| 本地启用缓存 | `~/.workbuddy/plugins/cache/experts/<slug>/<version>/` | 用户启用某团队后下载的完整 bundle;`~/.workbuddy/app/cache/experts/expert-bundle-map.json` 记录 `专家ID → bundle slug` 映射 |

另有两个本地插件市场:`~/.codebuddy/plugins/marketplaces/`(cb_teams_marketplace 金融团队向、codebuddy-plugins-official 通用开发向)和 `~/.workbuddy/plugins/marketplaces/`,与专家市场并行。

### 2.2 团队 Bundle 目录结构(以 product-strategy-team 为例)

```
<team-slug>/<version>/
├── .codebuddy-plugin/plugin.json   ← 团队清单(manifest)
├── agents/
│   ├── product-director.md          ← 主理人提示词
│   ├── requirement-analyst.md       ← 成员提示词 ×N
│   └── ...
├── avatars/                         ← 每个成员 + 团队头像
└── skills/                          ← 可选附加技能
```

### 2.3 plugin.json(团队清单)关键字段

```jsonc
{
  "name": "product-strategy-team",
  "expertType": "team",              // expert | team(expert_team)
  "agentName": "product-director",   // 默认激活的 agent = 主理人
  "teamInfo": {
    "leadAgent": "product-director",
    "memberAgents": ["requirement-analyst", "..."]
  },
  "displayName/profession/displayDescription": { "zh": "...", "en": "..." },  // 全部双语
  "categoryId": "01-ProductDesign",  // 市场分类
  "defaultInitPrompt": { "zh": "...", "en": "..." },
  "members": [                       // 每个成员:id、双语姓名、职称、头像、role: lead|member
    { "id": "product-director", "name": {"zh": "方向明"}, "profession": {"zh": "产品舵手"}, "role": "lead" },
    ...
  ]
}
```

远程 `expert_center.json` 中等价信息还包含 `promptFile`(每个成员的 .md 路径)、`quickPrompts`(三条快捷指令)、`tags`、`isOPC`(官方出品标记)、`author`。

### 2.4 推荐链路

主对话里的 `recommend-experts` skill(位于 workbuddy-builtin 插件)负责拉新:

1. 判定当前会话未选专家;
2. 调 `search_plugins(type=expert)`,与 curated 场景匹配;
3. 单次调用 `suggest_plugin_install` 渲染内联卡片,最多推荐 3 个候选(单个 expert 或 expert_team);
4. 用户只能启用一个专家/团队;不静默启用、不替换当前专家。

---

## 三、运行时机制(Harness 层)

### 3.1 系统提示词组装

选中团队后,主理人的提示词文件被填入通用模板
`app.asar.unpacked/resources/templates/workbuddy-expert-prompt.tpl` 的 `{{ PluginAgentPrompt }}` 槽位:

```
modelName → PluginAgentPrompt(= 主理人 .md)
→ 记忆/工作区上下文 → content_policy(内容安全)→ personal_files_safety(个人文件保护)
→ working_modes(Agent/Plan/Ask)→ agent_loop(推理-行动-观察循环)
→ present_files 产物呈现 → 任务管理 → 可视化 → 技能系统 …
```

即:**主理人与普通助手共用同一套系统提示词底座,只是"人格槽"换成了团队主理人**。

### 3.2 团队工具集

Harness 暴露给主理人的协作工具(在 server.js 中确认):
`Agent`(派生子代理)、`TeamCreate` / `TeamDelete`(建/解散团队)、`SendMessage`(消息)、另有 `ImageGen`、`AskUserQuestion` 等。

### 3.3 子代理加载

`plugin.json` 的 `"agents": "./agents/"` 把目录下每个 `.md` 的 frontmatter(`name` + `description`)注册为一个**子代理类型**。主理人用 Agent 工具派活时:

```
name: "software-architect", subagent_type: "software-architect"
```

(主理人提示词中专门写了 CRITICAL 段落强制传 `name` 参数,否则系统会生成无意义名称。)

成员完成后通过 `SendMessage` 把结构化产出回传主理人,收到 `shutdown_request` 后退出——这一"回传机制"五段式协议被逐字复制在**每个成员提示词的结尾**。

---

## 四、案例解析:软件开发团队(SoftwareCompany · 软件开发团队)

### 4.1 团队构成(manifest)

| 角色 | Agent ID | 人设 | 职责 |
|---|---|---|---|
| 主理人(lead) | `software-team-lead` | 齐活林 · 交付总监 | 编排全流程,不亲自产出 |
| 产品经理 | `software-product-manager` | 许清楚 | PRD / 市场竞品调研 |
| 架构师 | `software-architect` | 高见远 | 系统设计 + 任务分解 |
| 工程师 | `software-engineer` | 寇豆码 | 批量写代码 |
| QA 工程师 | `software-qa-engineer` | 严过关 | 测试与质量判定 |

(提示词正文内部还残留英文人名 Alice/Bob/Alex/Edward——说明该团队是从英文模板(风格接近 MetaGPT 的软件公司 SOP)汉化而来的。)

### 4.2 主理人 = 编排器(核心设计)

主理人提示词包含五类编排规则:

**① 铁律(团队协作机制)**
1. 任务开始先 `TeamCreate`(命名 `software-<项目简称>`),且**只能主理人建团队**;
2. 按 SOP 阶段把成员拉入协作、下发独立任务,成员产出不得由主理人代写;
3. **消息中转**:所有跨成员信息流必须经主理人(把 PRD 转架构师、任务列表转工程师…),成员禁止直连;
4. **成员结论为准**:PRD/架构/代码/测试必须出自对应成员,主理人只做汇编。

**② 工作流路由(收到请求先判断)**

| 场景 | 判定条件 | 工作流 |
|---|---|---|
| 小型需求 | 单页应用/小游戏/工具脚本,≤10 源文件 | ⚡ 快速模式 |
| Bug 修复 | 明确 Bug 报告 | 🔧 BugFix 快捷路径 |
| 中大型需求 | 多模块、前后端、>10 源文件 | 🏗️ 标准 SOP |
| 仅需分析 | 只要 PRD/评审/调研 | 📋 部分工作流 |

原则:"宁选快速模式,不选过重流程"。

**③ 四条流水线**

```
快速模式:  需求 → TeamCreate → 工程师(一次写完全部代码) → QA(验证)
BugFix:    Bug报告 → TeamCreate → 工程师(定位+修复) → QA(回归)
标准 SOP:  需求 → 产品经理(PRD) → 架构师(设计+拆任务) → 工程师(实现) → QA(测试)
部分工作流: 只调用所需成员(仅 PRD / 架构评审 / 仅实现 / 仅测试 / 市场调研)
```

**④ 反馈回路(逆向边)**
- QA 发现源码 Bug → 打回工程师(附错误信息与失败用例);
- 架构师发现 PRD 歧义 → 打回产品经理澄清;
- 工程师发现设计问题 → 打回架构师修订。

**⑤ 交付规范**
对话内输出:TL;DR、交付概览(状态/通过率/已知问题)、文件清单、下一步建议;落盘报告仅在用户明确要求时生成(`deliverables/software-company/…-delivery-<date>.md`)。

### 4.3 成员提示词 = 专业协议 + 统一回传协议

每个成员提示词结构:**身份三要素(名字/角色/目标/约束)→ 输入依赖 → 分步作业流程(含量化硬约束)→ 回传机制五段**。

各成员的"硬约束"设计(防止多智能体常见失控):

| 成员 | 关键硬约束 |
|---|---|
| 产品经理 | PRD 分两档:简单 PRD(默认:目标 3 条正交 + 用户故事 3-5 条 + P0/P1/P2 需求池)/ 完整 PRD(加 5-7 竞品 + Mermaid 象限图);**默认简单,避免冗余** |
| 架构师 | 设计 + 拆任务一份文档输出;任务分解**硬上限 5 个**,每任务 ≥3 文件,按模块分组不按单文件;T01 必须是"项目基础设施";输出类图/时序图(Mermaid)、依赖包、共享约定、依赖图 |
| 工程师 | **ALL-AT-ONCE 批量写码**:1-2 个 turn 写完全部文件;禁 mkdir/npm 脚手架,直接写文件;代码零占位(无 TODO/pass/...);写完做**一次**全局一致性审查,输出 `IS_PASS: YES/NO`,不过最多修 2 轮 |
| QA | 测试**最多 2 轮**(第 1 轮发现→反馈修复,第 2 轮回归;仍不过则记"已知问题"退出);每轮做**智能路由判定**:源码 Bug→送工程师 / 测试自身 Bug→自己修 / 全过→报告成功 |

### 4.4 增量开发模式

已有项目上的变更:PM 出**增量 PRD**(只写变更)→ 架构师出增量设计+增量任务 → 工程师**最小变更原则**修改 → QA 全量回归 + 新功能测试。

### 4.5 默认约定

- 技术栈默认 **Vite + React + MUI + Tailwind CSS**(前端)、Python FastAPI/Flask(后端)、SQLite(原型);
- 输出语言跟随用户语言;
- 中间产物 Markdown 落盘项目目录,关键输出结构化(JSON schema / Mermaid / 表格)。

---

## 五、同类软件团队对比

| 团队 | 插件 | 主理人 | 成员数 | 分工 |
|---|---|---|---|---|
| 软件开发团队 | software-company | 交付总监 | 4 | PM → 架构师 → 工程师 → QA(交付流水线) |
| 软件工坊 | gstack | 船长(CEO) | 5 | 产品官 / 代码审查+安全卫士(OWASP+STRIDE)/ 质量门神(QA+发布)/ 设计师(设计系统)/ 排障手(根因分析)——偏"评审与质检" |
| MVP 开发专家团 | mvp-dev-expert-team | 项目总监 | 7 | PM / UI-UX / 首席架构师 / 前端 / 后端 / QA / DevOps——角色按职能切分更细 |

同一个 Harness,不同团队只是**换 manifest + 换一组 agents/*.md**,编排逻辑全部写在主理人提示词里,平台不做任何流程硬编码。

---

## 六、可复用的设计模式(如果你想自己做一个)

1. **插件即人格**:专家(单人或团队)统一为插件;`expertType` 区分 expert/team;团队用 `teamInfo` + `members[]` 声明结构。
2. **Lead 提示词 = 流程引擎**:路由表(需求分级)+ 流水线(SOP)+ 质量关卡(IS_PASS / 测试轮次上限)+ 反馈回路(打回路径)+ 交付模板,全部用自然语言+表格写进 lead 的 system prompt。
3. **Hub-and-Spoke 通信**:成员只与 lead 通信(SendMessage 回传 / shutdown_request 退出),lead 负责上下文装配——把"上游产出完整传给下游"作为硬规则,避免信息丢失与成员私聊。
4. **反失控量化约束**:任务数上限(5)、写码 turn 数(1-2)、审查/测试轮次上限(2)、回传必须结构化——多智能体系统里"限轮次、防循环"是最重要的工程约束。
5. **分级流程**:小需求走快速模式跳过前期阶段("宁快勿重"),大需求才走全 SOP;支持部分工作流(只要 PRD/只要测试)。
6. **统一底座**:所有专家共享一套通用系统提示词模板(内容安全、文件安全、agent loop、产物呈现、任务管理),人格只占一个槽位。

## 七、本仓库归档文件

- `software-company-原版提示词/` — 软件开发团队 5 个角色的原始提示词(从官方 CDN 下载)
- `expert_center.json` — 远程专家市场全量清单(429 个专家/团队)
- `product-strategy-team-plugin.json` — 产品战略团队 manifest 样例(本地缓存原件)

关键本地路径备忘:
- 内置推荐索引:`/Applications/WorkBuddy.app/Contents/Resources/app.asar.unpacked/resources/builtin-expert-recommendations/curated-experts.json`
- 系统提示词模板:`…/app.asar.unpacked/resources/templates/workbuddy-expert-prompt.tpl`
- 已启用专家缓存:`~/.workbuddy/plugins/cache/experts/`、映射 `~/.workbuddy/app/cache/experts/expert-bundle-map.json`
