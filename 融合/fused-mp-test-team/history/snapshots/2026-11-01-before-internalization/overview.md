# WorkBuddy 专家与专家团逆向介绍

> **逆向对象**:腾讯 WorkBuddy 桌面版(v5.9.3,Electron 应用,底层为 CodeBuddy Agent Harness)
> **方法**:解包 `app.asar`、分析 `~/.workbuddy/` 用户数据目录、从应用自身的专家市场 CDN 拉取完整团队定义
> **原始档案日期**:2026-10-28(完整技术报告见 [专家团/WorkBuddy专家团设计逆向报告.md](专家团/WorkBuddy专家团设计逆向报告.md))
> **本文整理日期**:2026-10-29

---

## 一、总体结论(TL;DR)

WorkBuddy 的「专家体系」本质是**插件化的提示词人格 + Hub-and-Spoke 多智能体编排**:

- 每个专家(单人)和每个专家团(多人)都是一个**独立插件**,从远程专家市场 CDN 统一下发;
- 市场全量清单 `expert_center.json` 共 **429 个条目 = 376 个单专家(expertType=agent)+ 53 个专家团(expertType=team)**;
- **单专家 = 一个人格插件**:一份 Markdown 提示词填入通用系统提示词模板的"人格槽"即成;
- **专家团 = 一个主理人(Lead)+ N 个成员**:主理人的提示词本身就是"编排器"(工作流路由、阶段流转、质量关卡、反馈回路全部写在里面),成员提示词只定义"专业技能 + 回传协议",成员之间不直连,所有信息经主理人中转;
- 底层由 CodeBuddy Agent Harness 提供通用能力:系统提示词模板渲染、`TeamCreate`/`Agent`/`SendMessage` 工具、子代理(subagent)加载 `agents/*.md`。

其设计思想源自 **MetaGPT 的 "Code = SOP(Team)"**(软件开发团队主理人提示词中原话即此)。

---

## 二、专家(单专家)是什么

### 2.1 形态:一个人格插件

单专家在市场清单中 `expertType: "agent"`。以「文博凯 · 内容创作专家」(`ContentCreator`)为例,其市场条目字段:

| 字段 | 含义 | 示例 |
|---|---|---|
| `id` / `plugin` / `agentName` | 市场ID / 插件 slug / 激活的 agent | `ContentCreator` / `content-creator` / `content-creator` |
| `displayName` / `profession` | 双语人名 / 双语职称 | 文博凯 / 内容创作专家 |
| `description` | 双语简介 | 擅长创作引人入胜的多平台内容… |
| `promptFile` | **人格提示词文件**(唯一实质内容) | `/plugins/content-creator/agents/content-creator.md` |
| `defaultInitPrompt` / `quickPrompts` | 默认开场白 / 三条快捷指令 | "帮我制定内容策略" 等 |
| `tags` / `categoryId` / `isOPC` | 标签 / 15 个市场分类之一 / 官方出品标记 | 内容策略… / `06-ContentCreative` / `true` |

本地安装后就是一个标准插件 bundle:`~/.workbuddy/plugins/cache/experts/<slug>/<version>/` 下的 `.codebuddy-plugin/plugin.json` + `agents/<agent>.md`(+ 头像)。

### 2.2 运行机制

选中专家后,其 `agents/*.md` 提示词被填入通用系统提示词模板 `workbuddy-expert-prompt.tpl` 的 `{{ PluginAgentPrompt }}` 槽位。也就是说:**专家与普通助手共用同一套系统提示词底座**(内容安全、个人文件保护、Agent/Plan/Ask 工作模式、推理-行动-观察循环、产物呈现、任务管理、技能系统…),只是把"人格槽"换成了这位专家的提示词。专家不会获得任何额外的流程能力——一个专家就是一段人格 + 专业技能描述。

### 2.3 规模与分布

- 376 个单专家,覆盖 15 个分类(分布见第七章表格);
- 官方出品(`isOPC: true`)95 个,第三方 329 个(40 显式标记 false,294 未标记);
- 应用内置一份精选推荐索引(`curated-experts.json`,60 个候选:50 专家 + 10 团队),用于离线快速推荐;完整元数据以远程市场为准。

---

## 三、专家团是什么

### 3.1 形态:一个多人插件

专家团在市场清单中 `expertType: "team"`。团队插件的 manifest(`plugin.json`)比单专家多出团队结构声明:

```jsonc
{
  "name": "product-strategy-team",
  "expertType": "team",              // agent | team
  "agentName": "product-director",   // 默认激活的 agent = 主理人
  "teamInfo": {
    "leadAgent": "product-director",          // 主理人
    "memberAgents": ["requirement-analyst", "..."]  // 成员
  },
  "members": [                       // 每成员:id、双语姓名、职称、头像、role: lead|member、promptFile
    { "id": "product-director", "name": {"zh": "方向明"}, "profession": {"zh": "产品舵手"}, "role": "lead" },
    ...
  ]
}
```

团队 bundle 目录结构:

```
<team-slug>/<version>/
├── .codebuddy-plugin/plugin.json   ← 团队清单(manifest)
├── agents/
│   ├── <lead>.md                   ← 主理人提示词(= 编排器)
│   └── <member>.md …               ← 成员提示词 ×N
├── avatars/                        ← 每个成员 + 团队头像
└── skills/                         ← 可选附加技能
```

### 3.2 运行机制(Hub-and-Spoke)

1. 用户选中团队后,**主理人提示词**填入系统提示词人格槽(与单专家同一机制),主理人即成为对话入口;
2. Harness 向主理人开放协作工具:`Agent`(派生子代理)、`TeamCreate`/`TeamDelete`(建/解散团队)、`SendMessage`(成员回传消息);
3. manifest 的 `agents/` 目录把每个成员 `.md` 的 frontmatter(`name` + `description`)注册为一个**子代理类型**,主理人用 `Agent(name, subagent_type=…)` 派活;
4. 成员完成后通过 `SendMessage` 把结构化产出回传主理人,收到 `shutdown_request` 后退出。这套"回传机制"五段式协议被逐字复制在**每个成员提示词的结尾**;
5. **成员之间禁止直连**,所有跨成员信息流必须经主理人中转(把 PRD 转架构师、任务列表转工程师…)——主理人负责上下文装配,避免信息丢失与成员私聊。

### 3.3 核心设计:主理人提示词 = 编排器

平台不对任何团队流程做硬编码,全部编排逻辑用自然语言 + 表格写在主理人 system prompt 里,通常包含五类规则:

1. **铁律(团队协作机制)**:只能主理人建团队;成员产出不得由主理人代写;消息中转;结论以成员为准;
2. **工作流路由表**:按需求分级选择流程("宁选快速模式,不选过重流程");
3. **流水线(SOP)**:阶段化串行派发;
4. **反馈回路(逆向边)**:下游发现上游问题时的打回路径;
5. **交付规范**:TL;DR、交付概览、文件清单、下一步建议。

### 3.4 成员提示词 = 专业协议 + 统一回传协议

每个成员提示词结构:**身份三要素(名字/角色/目标/约束)→ 输入依赖 → 分步作业流程(含量化硬约束)→ 回传机制五段**。其中"量化硬约束"是多智能体反失控的关键:任务数上限、写码 turn 数上限、测试/审查轮次上限、回传必须结构化。

### 3.5 同一底座,不同团队只是换 manifest + 换一组 agents/*.md

53 个官方团队全靠"主理人提示词写编排"实现各自流程,平台零流程硬编码。这也是本仓库能够**逆向、移植、再融合**的根本前提:拿到提示词就拿到了全部设计。

---

## 四、案例解析:软件开发团队(SoftwareCompany · software-company)

> 完整原版提示词见 [专家团/software-company/原版提示词/](专家团/software-company/原版提示词/),移植产物见 [专家团/software-company/移植zcode/](专家团/software-company/移植zcode/)。

### 4.1 团队构成

| 角色 | Agent ID | 人设 | 职责 |
|---|---|---|---|
| 主理人(lead) | `software-team-lead` | 齐活林 · 交付总监 | 编排全流程,不亲自产出 |
| 产品经理 | `software-product-manager` | 许清楚 | PRD / 市场竞品调研 |
| 架构师 | `software-architect` | 高见远 | 系统设计 + 任务分解 |
| 工程师 | `software-engineer` | 寇豆码 | 批量写代码 |
| QA 工程师 | `software-qa-engineer` | 严过关 | 测试与质量判定 |

(提示词正文内部残留英文人名 Alice/Bob/Alex/Edward,说明该团队由英文模板——风格接近 MetaGPT 软件公司 SOP——汉化而来。)

### 4.2 主理人的工作流路由

| 场景 | 判定条件 | 工作流 |
|---|---|---|
| 小型需求 | 单页应用/小游戏/工具脚本,≤10 源文件 | ⚡ 快速模式 |
| Bug 修复 | 明确 Bug 报告 | 🔧 BugFix 快捷路径 |
| 中大型需求 | 多模块、前后端、>10 源文件 | 🏗️ 标准 SOP |
| 仅需分析 | 只要 PRD/评审/调研 | 📋 部分工作流 |

### 4.3 四条流水线

```
快速模式:  需求 → TeamCreate → 工程师(一次写完全部代码) → QA(验证)
BugFix:    Bug报告 → TeamCreate → 工程师(定位+修复) → QA(回归)
标准 SOP:  需求 → 产品经理(PRD) → 架构师(设计+拆任务) → 工程师(实现) → QA(测试)
部分工作流: 只调用所需成员(仅 PRD / 架构评审 / 仅实现 / 仅测试 / 市场调研)
```

### 4.4 反馈回路

- QA 发现源码 Bug → 打回工程师(附错误信息与失败用例);
- 架构师发现 PRD 歧义 → 打回产品经理澄清;
- 工程师发现设计问题 → 打回架构师修订。

### 4.5 各成员硬约束(反失控设计)

| 成员 | 关键硬约束 |
|---|---|
| 产品经理 | PRD 两档:简单 PRD(默认:目标 3 条正交 + 用户故事 3-5 条 + P0/P1/P2 需求池)/ 完整 PRD(加 5-7 竞品 + Mermaid 象限图);默认从简 |
| 架构师 | 设计 + 拆任务一份文档;任务分解硬上限 5 个,每任务 ≥3 文件,按模块分组;T01 必须是"项目基础设施";输出类图/时序图(Mermaid) |
| 工程师 | ALL-AT-ONCE 批量写码:1-2 turn 写完全部文件;禁 mkdir/npm 脚手架;代码零占位;写完做一次全局一致性审查输出 `IS_PASS`,不过最多修 2 轮 |
| QA | 测试最多 2 轮(发现→修复→回归,仍不过记"已知问题"退出);每轮智能路由判定:源码 Bug→送工程师 / 测试自身 Bug→自己修 / 全过→成功 |

### 4.6 其他约定

- **增量开发**:已有项目上 PM 出增量 PRD → 架构师出增量设计+任务 → 工程师最小变更修改 → QA 全量回归 + 新功能测试;
- 默认技术栈:Vite + React + MUI + Tailwind(前端)、Python FastAPI/Flask(后端)、SQLite(原型);
- 输出语言跟随用户;中间产物 Markdown 落盘,关键输出结构化(JSON schema / Mermaid / 表格)。

---

## 五、ZCode 移植方案(已完成的先例)

WorkBuddy 运行时(TeamCreate/SendMessage/插件机制)与 ZCode 不同,移植采用**机制等价替换**,设计本身(SOP、角色分工、质量关卡、轮次上限)原样保留:

| WorkBuddy | ZCode 移植 |
|---|---|
| 主理人 = 独立 agent(注入 `workbuddy-expert-prompt.tpl`) | 主会话加载 `/software-team` skill 后扮演主理人 |
| `TeamCreate` 建团队 | 不需要:主会话 + Agent 工具天然构成团队;TodoWrite 展示阶段 |
| `Agent` 工具按 `subagent_type` 派成员 | 相同:`subagent_type: software-pm/architect/engineer/qa` |
| 成员 `SendMessage` 回传产出 | 子代理最终消息自动返回派发者,输出契约写在成员 prompt 里 |
| `shutdown_request` 收尾退出 | 子代理任务结束自动退出 |
| 成员互不直连、信息经主理人中转 | 相同规则写在 skill 派发纪律里 |
| 快速模式 / BugFix / 标准 SOP / 部分工作流 | 原样保留在 skill 路由表 |
| IS_PASS、QA 2 轮上限、反馈回路 | 原样保留;QA 的路由判定由主会话执行 |

**实际生效文件**(已安装,新会话可用 `/software-team` 或自然语言"用软件开发团队做个 X"触发):

| 位置 | 作用 |
|---|---|
| `~/.zcode/skills/software-team/SKILL.md` | 主理人手册(路由 + 编排规则) |
| `~/.zcode/agents/software-pm.md` | 产品经理 许清楚 |
| `~/.zcode/agents/software-architect.md` | 架构师 高见远 |
| `~/.zcode/agents/software-engineer.md` | 工程师 寇豆码 |
| `~/.zcode/agents/software-qa.md` | QA 严过关 |

仓库 `专家团/software-company/移植zcode/` 内是上述文件的**快照副本**(仅供归档对照;实际生效文件在 `~/.zcode/`)。

---

## 六、本仓库结构与归档约定

```
WorkBuddy-content/
├── 专家与专家团逆向介绍.md          ← 本文档
├── 专家/                            ← 单专家逆向档案区
│   ├── senior-developer/                ← 已逆向专家①:高级开发工程师 吴八哥
│   │   ├── README.md                    ← 身份卡(id/人设/提示词要点/内置技能)
│   │   └── 原版提示词/senior-developer.md ← 官方原始提示词(未改动)
│   ├── we-chat-mini-program-developer/  ← 已逆向专家②:微信小程序开发者 小程达
│   │   ├── README.md
│   │   └── 原版提示词/we-chat-mini-program-developer.md
│   ├── ui-designer/                     ← 已逆向专家③:UI设计师 像素君(CDN 下载)
│   │   ├── README.md
│   │   └── 原版提示词/ui-designer.md
│   ├── miniprogram-clouddev-expert/     ← 已逆向专家④:微信云开发工程师(市场外,应用内启用取得)
│   │   ├── README.md                      ← 身份卡(含与小程达对比)
│   │   ├── plugin.json + 原版README.md
│   │   ├── 原版提示词/miniprogram-clouddev-expert.md
│   │   ├── skills/(4 个技能,含 wechatide 内嵌 9 子技能)
│   │   └── references/(虚拟支付 playbook + 部署协议)
│   ├── content-writer/                 ← 已逆向专家⑤:自媒体内容写作专家(第三方,本地启用取得)
│   │   ├── README.md                      ← 身份卡(含与 xhs 团队轻/重对比)
│   │   ├── plugin.json + 原版README.md
│   │   └── 原版提示词/content-writer.md
│   ├── workspace-builder/              ← 已逆向专家⑥:工作台搭建师 小台 DeskCraft(v1.5.1,市场内)
│   │   ├── README.md                      ← 身份卡(资料库双路径/10 铁律/规模闸门/运行时ID目录修正)
│   │   ├── plugin.json
│   │   └── 原版提示词/workspace-builder.md ← 官方原始提示词(23KB 厚提示词,未改动)
│   ├── code-review-expert/             ← 已逆向专家⑦:代码审查专家 火眼眼(v1.0.3,第三方开源改编)
│   │   ├── README.md                      ← 身份卡(开源致谢溯源/技能清单漂移/与审查团对照)
│   │   ├── plugin.json + 原版README.md + license/
│   │   ├── 原版提示词/code-review-expert.md
│   │   └── skills/github/SKILL.md         ← 声明的唯一技能(gh CLI 速查,镜像)
│   └── product-pm-expert/              ← 已逆向专家⑧:资深产品经理 司南(v1.19.25,市场外,zip 自分发)
│       ├── README.md                      ← 身份卡(能力0路由/四重防线/三处包内出入/横向对照)
│       ├── plugin.json + 原版README.md    ← manifest + zip 导入指南(自述 v1.19.15,版本漂移)
│       ├── 原版提示词/product-pm-expert.md ← 68KB,本库最大单专家提示词(未改动)
│       ├── skills/product-pm/SKILL.md     ← 40KB 技能(manifest 未声明,漂移第 2 例)
│       └── assets/                        ← 10 个资产 md(场景模板/评审语料/指标口径/路由矩阵等)
├── 专家团/                          ← 专家团逆向档案
│   ├── WorkBuddy专家团设计逆向报告.md     ← 总体设计逆向技术报告(原始档案)
│   ├── expert_center.json                 ← 远程专家市场全量清单(429 个,version 1.0.0,2026-08-18)
│   ├── software-company/                ← 已逆向团队①:软件开发团队(官方)
│   │   ├── README.md                      ← 团队身份卡(id/成员/定位)
│   │   ├── 原版提示词/                    ← 官方 CDN 原始提示词(5 个角色,未改动)
│   │   └── 移植zcode/                     ← 移植说明 + 已装 ~/.zcode 的文件快照
│   │       ├── ZCode移植说明.md
│   │       ├── agents/(software-pm / software-architect / software-engineer / software-qa)
│   │       └── skills/software-team/SKILL.md
│   ├── gpt-researcher-team/             ← 已逆向团队②:深度研究团队(第三方,CDN 下载)
│   │   ├── README.md                      ← 身份卡(含与 software-company 机制对比)
│   │   └── 原版提示词/(7 个角色,未改动)
│   ├── product-strategy-team/           ← 已逆向团队③:产品战略团队(官方;manifest 已归位至此)
│   │   ├── README.md                      ← 身份卡(含三团队主理人风格谱系)
│   │   ├── plugin.json                    ← 团队 manifest 原件
│   │   ├── 原版提示词/                     ← 6 个角色,未改动
│   │   └── skills/product-playbook/SKILL.md ← 团队手册 skill(bundle 附带,manifest 未声明)
│   ├── design-engine/                   ← 已逆向团队④:设计原型专家团(官方)
│   │   ├── README.md                      ← 身份卡(含四团队横向速览)
│   │   ├── plugin.json                    ← manifest 原件(v1.0.1)
│   │   ├── 原版提示词/                     ← 6 个角色,未改动
│   │   └── skills/                        ← 3 个团队专属技能完整镜像(含 71 套设计系统库)
│   ├── code-review-team/               ← 已逆向团队⑤:软件测试专家团(不在市场清单,本地独有)
│   │   ├── README.md                      ← 身份卡(六大机制:记忆/双档/门禁/防注入)
│   │   ├── plugin.json + agent_spec.yaml + CHANGELOG.md + 原版README.md
│   │   ├── 原版提示词/                     ← 9 个角色(最大团队),未改动
│   │   ├── tools/                         ← 5 个 Python 工具 + 自测(镜像)
│   │   └── skills/references/memory-loop.md ← 记忆闭环规范
│   ├── ai-content-creator-team/        ← 已逆向团队⑥:内容创作专家团(官方,CDN 下载)
│   │   ├── README.md                      ← 身份卡(多模态工具清单/误派预检/6 工作流)
│   │   ├── plugin.json                    ← manifest 原件(v1.0.0)
│   │   ├── 原版提示词/                     ← 6 个角色(市场多列 1 人,以 manifest 为准)
│   │   └── skills/ai-content-production/SKILL.md ← 声明的团队技能(镜像)
│   └── xhs-copywriting-team/           ← 已逆向团队⑦:小红书文案专家团(市场外,应用内启用取得)
│       ├── README.md                      ← 身份卡(可插拔行业包/两层合规/落盘纪律)
│       ├── plugin.json + LICENSE + setting.json + 原版README.md
│       ├── 原版提示词/                     ← 5 个角色,未改动
│       ├── skills/                        ← 4 技能完整镜像(含金融卡片生成器)
│       ├── assets/                        ← 证券行业配置包 + 笔记模板
│       └── styles/                        ← 3 套风格包
└── 融合/                            ← 实验区:从专家×专家团组合出新专家团
    ├── fused-mp-req-team/ ← 融合①:小程序需求与原型专家团(5 成员+主理人)
    │   ├── README.md                  ← 团队档案(入口路由/质量门/包导航/安装边界)
    │   ├── WORKING-CONTEXT.md         ← 工作共识(当前偏好/决定索引/恢复指针)
    │   ├── 提示词设计稿/               ← 6 份可安装级提示词(问到底/写明白/有格调/造得出/守得住/挑得准)
    │   ├── references/                ← 8 份配套规范(沟通/文档/连续性/调研/原型/评审/运行适配/来源取舍)
    │   ├── templates/                 ← 5 份模板(PRD 主/子文档/交接/历史记录/工作共识)
    │   ├── 移植zcode/                  ← ZCode 安装快照(入口技能 SKILL.md + 5 agents + 安装说明)
    │   └── history/                   ← 决策台账+沟通摘要+设计变更+初稿快照(SHA-256)+两轮评审
    ├── fused-mp-dev-team/             ← 融合②:小程序开发专家团(9 成员+主理人,grill 三轮定案+F01~F10 修正,已装 ZCode)
    │   ├── README.md                  ← 团队档案(13 项决策记录/血统表/编排摘要/移植指引)
    │   ├── WORKING-CONTEXT.md         ← 工作共识
    │   ├── 提示词设计稿/               ← 10 份提示词(办得成/立得住/跑得顺/摆得平/撑得起/挑得细/守得牢/疑得深/裁得准/测得全)
    │   ├── references/                ← 10 份规范(编排/文档/选型grill/开发/评审/测试/运行/视觉/协作交接/来源取舍)
    │   ├── templates/                 ← 9 份模板(架构/契约/数据模型/任务书/评审轮次/开发交接/派发简报/测试记录/视觉检查)
    │   ├── 移植zcode/                  ← ZCode 安装快照(入口技能 SKILL.md + 9 agents + 安装说明)
    │   └── history/                   ← 决策台账(21 条)+grill/修正沟通+两批快照(27/32 份)
    └── fused-mp-test-team/            ← 融合③:小程序测试专家团(4 成员+复用视觉判定+主理人，共6席；2026-10-31整体审查优化后已装 ZCode,待实跑)
        ├── README.md                  ← 当前定位/三维证据/采信与门禁/编排/安装边界
        ├── WORKING-CONTEXT.md         ← 工作共识
        ├── 提示词设计稿/               ← 5 份提示词(验得真/虑得周/跑得遍/摸得着/判得明;视觉判定复用 e2e-visual-judge)
        ├── references/                ← 9 份规范(编排/文档/证据/执行/缺陷/运行/来源/讨论/自验)
        ├── templates/                 ← 8 份模板(计划/用例/覆盖/缺陷单/报告/状态/执行记录/派发)
        ├── dependencies/              ← 共享视觉agent说明与当前快照，已同步生效文件；非团队安装
        ├── 移植zcode/                  ← ZCode 安装快照(入口技能 SKILL.md + 4 agents + 安装说明)
        └── history/                   ← 决策台账+grill/优化/安装沟通+预研/审查/检查/安装记录+优化前快照
```

**归档约定**(后续每个新逆向的专家/专家团都遵循):

1. **专家团/**:每个团队一个文件夹,以市场插件 slug 命名(如 `software-company`,中文名写进该文件夹 README);内部固定两个子文件夹——`原版提示词/`(官方原始 .md,保持未改动)+ `移植zcode/`(移植说明与移植产物快照;未移植时可暂缺)。
2. **专家/**:每个单专家一个文件夹,同样以插件 slug 命名,内部同样 `原版提示词/` + `移植zcode/` 两个子文件夹。
3. **融合/**:每个融合出的新团队一个文件夹,README 注明定位、主理人、成员及其来源(来自哪个专家/专家团)、编排规则;成员提示词引用既有档案,不重复存放。若为**内化式融合**(吸收方法论后重设计新人格,首例:fused-mp-req-team 内化 requirements-workshop 技能),则在该文件夹 `提示词设计稿/` 存放新写提示词,并在 README 标注各成员血统;方法论细则与产出模板可另设 `references/`、`templates/`,过程与决定记录入 `history/`(初稿做 SHA-256 快照),当前摘要与恢复指针用 `WORKING-CONTEXT.md`——完整结构先例见融合①。

---

## 七、专家市场总览

数据源:`expert_center.json`(远程市场全量清单,共 429 条)。

### 7.1 分类分布(15 类,376 个单专家)

| 分类 | 名称 | 单专家数 |
|---|---|---|
| 01-ProductDesign | 产品设计 | 17 |
| 02-Engineering | 技术工程 | 37 |
| 03-GameSpatial | 游戏空间 | 24 |
| 04-DataAI | 数据智能 | 38 |
| 05-MarketingGrowth | 营销增长 | 31 |
| 06-ContentCreative | 内容创作 | 40 |
| 07-SalesCommerce | 销售商务 | 16 |
| 08-FinanceInvestment | 金融投资 | 31 |
| 09-OperationsHR | 运营人力 | 14 |
| 10-ProjectQuality | 项目质量 | 22 |
| 11-SecurityCompliance | 法务安全 | 23 |
| 12-IndustryConsultant | 行业顾问 | 28 |
| 13-TencentZone | 腾讯专区 | 23 |
| 14-GlobalDevelopment | 全球发展 | 21 |
| 15-BackToSchool | 开学季 | 11 |

已逆向建档的单专家:`senior-developer`(吴八哥 · 高级开发工程师,02-技术工程)、`we-chat-mini-program-developer`(小程达 · 微信小程序开发者,02-技术工程)、`ui-designer`(像素君 · UI设计师,01-产品设计)、`miniprogram-clouddev-expert`(微信云开发工程师 · 微信小程序全栈开发专家,02-技术工程,**不在市场清单**——市场外单专家实例,经应用内启用后从本地镜像取得)、`content-writer`(自媒体内容写作专家,06-内容创作,第三方"鹏城信息"——该发布者以品牌名作所有条目 displayName,检索需按 profession)、`workspace-builder`(小台 DeskCraft · 工作台搭建师,02-技术工程,v1.5.1,市场内;单文件 HTML 个人工作台,48 案例沉淀的 10 铁律 23KB 厚提示词)、`code-review-expert`(火眼眼 Kim · 代码审查专家,02-技术工程,v1.0.3,市场内;**首个带开源致谢的第三方专家**——改编自 agency-agents 仓库 MIT 许可并随包分发 LICENSE,提示词列 4 技能而包内仅 1 个,又一例技能清单漂移)、`product-pm-expert`(司南 Compass · 资深产品经理,01-产品设计,v1.19.25,**市场外第 4 例**——zip 自分发渠道(my-experts + register_expert.py),429 清单查无;68KB 本库最大单专家提示词 + assets 10 件 + 40KB 技能;三处包内出入:README 版本 1.19.15≠manifest 1.19.25、manifest 未声明技能、README 提及的 run_regression.py 未随包)。

### 7.2 全部 53 个专家团清单

(人数含主理人;★ = 本仓库已逆向建档)

| 插件 slug | 中文名 | 主理人 agent | 人数 |
|---|---|---|---|
| software-company ★ | 软件开发团队 | software-team-lead | 5 |
| gstack | 软件工坊 | gstack-lead | 6 |
| mvp-dev-expert-team | MVP开发专家团 | mvp-dev-expert-team-team-lead | 8 |
| cloud-ops-team | 腾讯云技术支持 | cloud-ops-team-lead | 4 |
| trading-agent | 交易分析团队 | trading-team-lead | 13 |
| openspec-doc-team | 专业文档生成团队 | doc-team-lead | 4 |
| gpt-researcher-team ★ | 深度研究团队 | research-chief-editor | 7 |
| stock-partner-team | 腾讯自选股股票投研专家团 | stock-partner-lead | 7 |
| investment-masters-team | 投资大师专家团 | hedge-fund-lead | 22 |
| engineering-assurance-team | 工程保障团队 | engineering-director | 6 |
| hr-operations-team | HR 运营团队 | hr-director | 5 |
| marketing-campaign-team | 营销战役团队 | marketing-director | 5 |
| product-strategy-team ★ | 产品战略团队 | product-director | 6 |
| sales-battle-team | 销售作战团队 | sales-director | 5 |
| chatlaw-team | 中文法律咨询团 | chatlaw-team-lead | 6 |
| a-share-analysis | A股研究团队 | a-share-advisor | 8 |
| rum-fullstack-team | 腾讯云 RUM 全链路专家团 | rum-team-lead | 3 |
| design-engine ★ | 设计原型专家团 | design-engine-team-lead | 6 |
| ai-data-copilot | 智数分析专家团 | copilot-team-lead | 6 |
| ai-content-creator-team ★ | 内容创作专家团 | ai-content-creator-team-lead | 7→实为 6 |
| content-monetization-team | 内容变现商业化专家团 | content-monetization-team-lead | 5 |
| content-distribution-team | 全域内容分发专家团 | content-distribution-team-lead | 5 |
| social-engagement-team | 社媒互动增长专家团 | social-engagement-team-lead | 5 |
| seo-content-team | SEO 内容营销团队 | seo-content-team-lead | 7 |
| tax-compliance-team | 财税合规专家团 | tax-compliance-team-lead | 6 |
| opc-team | 一人公司专家团 | opc-team-lead | 9 |
| huashu-data-pro | 花叔数据分析专家团 | huashu-data-pro-team-lead | 4 |
| video-gen-team | 苍何视频生成团队 | video-gen-team-lead | 4 |
| video-dissection | 苍何视频解剖 | video-dissection-team-lead | 3 |
| promo-creator-team | 袋鼠帝宣传片创作团队 | promo-team-lead | 6 |
| enterprise-legal-team | 企业法务专家团 | enterprise-legal-lead | 9 |
| humanize-ppt-team | PPT大纲、生成、视频、演示与交付专家团 | humanize-ppt-team-lead | 7 |
| industry-sre-team | 腾讯云行业 SRE | industry-sre-team-lead | 13 |
| smb-team | 小企业经营团队 | smb-team-lead | 5 |
| citongshuopro | 刺桐说Pro-投资社群嘉宾团 | citongshuopro-team-lead | 5 |
| invoice-verify-workbuddy | 智能发票专家团 | invoice-verify-team-lead | 5 |
| ncre-expert | 计算机等级考试专家团 | ncre-expert-team-lead | 5 |
| academic-journal-selector | 万方数据 | academic-journal-selector-team-lead | 6 |
| ket-prep-team | KET备考专家团 | ket-prep-team-team-lead | 6 |
| edgeone-makers-experts | Makers 开发专家团 | edgeone-makers-team-lead | 4 |
| migraq-team | 腾讯云上云迁移专家团 | migraq-team-lead | 7 |
| content-creation-expert-prod | 汽车行业内容创作专家团 | content-creation-expert-prod-team-lead | 5 |
| game-development-studio | 鹏城信息AI专家 | game-development-studio-team-lead | 7 |
| nges-healthcare-marketing-team | 腾讯健康NGES医药营销专家团 | nges-team-lead | 6 |
| paper-topic-selection | 选题顾问(WANFANG TOPIC) | zhuge-consultant | 7 |
| fbsir-eight-seat-board | 独董会 | board-convener | 9 |
| skillhub-charity-expert-team | 技术公益专家团 | skillhub-manager | 7 |
| believe-in-light | 相信光么 | believe-in-light-team-lead | 7 |
| roadshow-research-team | 资本市场路演研究团 | roadshow-team-lead | 11 |
| job-companion-team | 求职陪跑团 | job-companion-team-lead | 5 |
| empirical-research-team | 科研专家团 | empirical-research-team-team-lead | 8 |
| marketing-growth-team | 营销增长专家团 | marketing-growth-team-lead | 5 |
| dd-due-diligence-team | AI尽调专家团 | dd-due-diligence-lead | 9 |

另有**不在市场清单**的团队(市场外/应用内渠道分发,均已建档 ★):`code-review-team`(软件测试专家团,主理人 `code-review-team-team-lead` 陆谨,9 人)、`xhs-copywriting-team`(小红书文案专家团,主理人 `xhs-copywriting-lead` 沈知衡,5 人,v1.8.0,第三方)——bundle map 与本机镜像均有完整包,但 expert_center.json 429 条目中无此项。市场外**单专家**同理:`miniprogram-clouddev-expert`(微信云开发工程师,应用内渠道)、`product-pm-expert`(资深产品经理 司南,zip 自分发渠道——README 即导入指南,注册进 my-experts marketplace,与前两者构成市场外三种形态)。

### 7.3 关键路径备忘(本机)

| 内容 | 路径 |
|---|---|
| 内置推荐索引 | `/Applications/WorkBuddy.app/Contents/Resources/app.asar.unpacked/resources/builtin-expert-recommendations/curated-experts.json` |
| 系统提示词模板 | `…/app.asar.unpacked/resources/templates/workbuddy-expert-prompt.tpl` |
| 已启用专家缓存 | `~/.workbuddy/plugins/cache/experts/`(映射:`~/.workbuddy/app/cache/experts/expert-bundle-map.json`) |
| 远程市场清单 | `https://acc-1258344699.cos.accelerate.myqcloud.com/workbuddy/expert-marketplace/expert_center.json` |
