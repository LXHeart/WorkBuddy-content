# WorkBuddy-content 工作规则

> **给新会话**:本仓库是「WorkBuddy 专家体系」的逆向档案库 + ZCode 移植工作区 + 融合实验区。
> 做任何操作前先读完本文;背景与原理详见《[专家与专家团逆向介绍](专家与专家团逆向介绍.md)》,不必重复向用户询问已有约定。
> 用户通常只会说"按规则逆向/移植/融合某个专家(团)",一切流程以本文为准。

---

## 一、项目定位与目录结构

```
WorkBuddy-content/
├── README.md                      ← 本规则文档
├── 专家与专家团逆向介绍.md         ← 背景知识总览(原理/机制/市场清单,一般只读、按需增补)
├── 专家/                          ← 单专家逆向档案区
├── 专家团/                        ← 专家团逆向档案区
│   ├── WorkBuddy专家团设计逆向报告.md   ← 原始逆向技术报告(只读)
│   ├── expert_center.json               ← 市场全量清单(429 条,只读,查元数据用)
│   ├── product-strategy-team-plugin.json ← manifest 样例(只读)
│   └── <team-slug>/…                    ← 各团队档案,一个团队一个文件夹
└── 融合/                          ← 融合实验区:组合出新专家团
```

## 二、归档规则(核心约定)

### 专家团/ 与 专家/ 统一的建档模板

每个专家(团)一个文件夹,**以市场插件 slug 命名**(如 `software-company`,纯 ASCII;中文名写进 README,不作文件夹名):

```
专家团/<team-slug>/            (专家/ 同构,为 <expert-slug>/)
├── README.md                  ← 身份卡:id/slug/中文名/分类/主理人/成员及人设/定位一两句
├── 原版提示词/                 ← 官方原始 .md,逐字保留,禁止任何改动
│   ├── <lead>.md
│   └── <member>.md …
├── plugin.json                ← (可选)manifest 原件,拿到就随档案归档
├── skills/<name>/             ← (可选)bundle 自带技能原文,与该团队/专家强相关时镜像
└── 移植zcode/                  ← 未移植时可暂缺;移植后必有
    ├── ZCode移植说明.md        ← 机制映射、安装位置、用法、验证状态
    ├── agents/…                ← ~/.zcode/agents/ 对应文件的快照
    └── skills/<skill>/SKILL.md ← ~/.zcode/skills/ 对应文件的快照
```

### 融合/

```
融合/<新团队名>/
├── README.md          ← 定位 / 主理人人选 / 成员名单及各自来源(../专家/ 或 ../专家团/ 中的哪个)
│                        / 编排规则(路由、SOP、质量关卡、轮次上限)
└── 提示词设计稿/       ← 仅当成员是"重新设计的新人格"时存在(内化式融合);
    └── *.md             可安装级提示词,WorkBuddy 风格 frontmatter,血统在 README 标注
```

成员提示词**引用**既有档案路径,不复制存放;例外:内化式融合(方法论吸收后重设计人格,如首例 miniprogram-requirements-prototype-team)在 `提示词设计稿/` 写新提示词,原版档案仍只引用不复制。

### 铁律

1. `原版提示词/`、各档案内原版文件(plugin.json、skills 原文等)与两个总档案(逆向报告、expert_center.json)**永不修改**;
2. `移植zcode/` 内是**快照**,仅供归档对照;实际生效文件在 `~/.zcode/agents/`、`~/.zcode/skills/`,两者要同步更新;
3. 新增团队档案后,在《专家与专家团逆向介绍》7.2 清单对应行加 `★` 标记(新专家则按需补充统计)。

## 三、逆向流程(新专家/新团队 → 建档)

1. **查元数据**:在 `专家团/expert_center.json` 中按中文名或 slug 找到条目,取出:`plugin`(slug)、`displayName.zh`、`categoryId`、`agentName`(主理人)、`members[]`(每人 `id`/人设/`promptFile`)、`isOPC`。
2. **取原版提示词**,按优先级:
   - ① 本地市场镜像(最全,含 manifest 与 skills 附加技能):
     `~/.workbuddy/plugins/marketplaces/experts/plugins/<slug>/agents/*.md`;
   - ② 本地启用缓存:`~/.workbuddy/plugins/cache/experts/<slug>/<version>/agents/*.md`(版本号取目录下最新;ID→slug 映射见 `~/.workbuddy/app/cache/experts/expert-bundle-map.json`);
   - ③ **CDN 直拉(已验证可行,本地没有时的首选)**:
     `https://acc-1258344699.cos.accelerate.myqcloud.com/workbuddy/expert-marketplace/plugins/<slug>/agents/<agent>.md`,
     manifest 在同路径 `.codebuddy-plugin/plugin.json`;成员文件名取市场条目/manifest 中的 `promptFile`;
     ⚠️ **CDN 可能滞后于本地启用版本**(实测 we-chat-mini-program-developer CDN 停在 v1.0.0、本地已 v1.0.2)——多来源都有时**比对 manifest 版本号,以高者为准**;CDN 文件为 LF,本地缓存可能为 CRLF,比对内容需忽略行尾符;
   - ④ 以上都不行 → 请用户在 WorkBuddy 应用里启用一次该专家,缓存生成后回来取。
   - 截至 2026-10-29 本机市场镜像含 15 个 bundle:`code-review-team`、`content-writer`、`deep-research`、`design-engine`、`ex_kXnGMfUfWS6d`(=workspace-builder,非市场渠道启用时会以运行时 ID 命名目录)、`miniprogram-clouddev-expert`、`openspec-doc-team`、`product-strategy-team`、`senior-developer`、`software-architect`、`software-company`、`ui-design-fullstack-team`、`we-chat-mini-program-developer`、`workspace-builder`、`xhs-copywriting-team`。
3. **建档**:按第二节模板创建 `专家团/<slug>/`(单专家则 `专家/<slug>/`),原版提示词原样放入 `原版提示词/`,写 `README.md` 身份卡。
4. **更新清单**:介绍文档 7.2 加 `★`。

## 四、移植 ZCode 流程(以既有先例 software-company 为参照)

1. 通读该团队主理人提示词,把编排规则(路由表/SOP/质量关卡/反馈回路/轮次上限)**原样保留**,只做机制等价替换(完整映射表见介绍文档第五章):主理人→skill、成员→agents、`TeamCreate`/`SendMessage`→Agent 工具派发与自动回传。
2. **安装生效文件**:
   - 成员:`~/.zcode/agents/<agent>.md`(frontmatter 带 name/description/tools);
   - 主理人:`~/.zcode/skills/<skill-name>/SKILL.md`(入口 `/` 命令 + 自然语言触发词)。
   - 注意:agent/skill 在**会话启动时注册**,当个会话不可见,新会话才生效。
3. **快照回档案**:把安装的文件复制进 `移植zcode/agents/`、`移植zcode/skills/<skill-name>/`,并写 `ZCode移植说明.md`(机制映射、安装位置、用法、验证状态)。
4. 有条件时做冒烟验证(小需求实测一条工作流),把结果如实记入移植说明。

## 五、融合流程(组合新专家团)

1. 与用户确认:新团队定位、主理人人选、成员名单(各自来自 `专家/` 还是 `专家团/` 的哪个档案);
2. 在 `融合/` 下建文件夹,写 README(定位/主理人/成员来源/编排规则);
3. 编排规则照抄 WorkBuddy 设计模式:主理人=编排器、Hub-and-Spoke(成员不直连)、量化约束(任务数/轮次上限)、分级路由(宁快勿重);
4. 若要实际可用,按第四节流程为融合团队安装 ZCode 文件(建议加 `fused-` 前缀避免与官方 slug 冲突)。

## 六、关键路径速查

| 用途 | 路径 |
|---|---|
| 市场全量清单(429 条) | 本仓库 `专家团/expert_center.json` |
| WorkBuddy 本地市场镜像(最全) | `~/.workbuddy/plugins/marketplaces/experts/plugins/<slug>/`(manifest + agents + skills) |
| WorkBuddy 已启用专家缓存 | `~/.workbuddy/plugins/cache/experts/<slug>/<version>/agents/*.md` |
| ID → slug 映射 | `~/.workbuddy/app/cache/experts/expert-bundle-map.json` |
| WorkBuddy 内置推荐索引 | `/Applications/WorkBuddy.app/Contents/Resources/app.asar.unpacked/resources/builtin-expert-recommendations/curated-experts.json` |
| WorkBuddy 系统提示词模板 | `…/app.asar.unpacked/resources/templates/workbuddy-expert-prompt.tpl` |
| 远程市场清单 CDN | `https://acc-1258344699.cos.accelerate.myqcloud.com/workbuddy/expert-marketplace/expert_center.json` |
| 远程插件包 CDN(已验证) | 同上基础路径 + `plugins/<slug>/agents/<agent>.md`、`plugins/<slug>/.codebuddy-plugin/plugin.json` |
| ZCode 生效 agents | `~/.zcode/agents/`(现有:software-pm / software-architect / software-engineer / software-qa) |
| ZCode 生效 skills | `~/.zcode/skills/`(现有:software-team,入口 `/software-team`) |
