# 多智能体团队工程化实践

> 提示词构建管线 · 团队运行控制台 · DSH 原生运行时

这是一个在求职准备期间、以 AI 编程助手为主要协作方完成的个人实践项目（半成品 / 研究性质）。它围绕一个具体问题展开：**当「多角色 AI 团队」以提示词、规则和 SOP 的形式运行时，能不能像工程项目一样去构建、安装、观测、变更和约束它？**

仓库 `WorkBuddy-content` 是这段实践的完整工作区：6 套团队定义 + 3 个工程模块 + 过程记录与测试。

---

## 一、解决什么问题

| 痛点 | 做法 | 对应模块 |
|---|---|---|
| 同一套团队定义要在多种 Agent 宿主（ZCode / Claude Code / Codex / pi / DeepSeek Harness）上运行，手改安装文件必然漂移 | 把提示词当源码：单一真源 → 生成器 → 哈希清单 → 手改守卫 → 快照回滚 | 提示词工具链（`融合/fused-mp-tooling/` + 各团 `tooling/`） |
| 几十个席位各自用不同模型/思考档，出问题看不到用量、错误、派发流转；改配置又怕脚本直接写坏宿主文件 | 只读采集会话数据库 → 单文件面板（席位与模型 / 使用情况 / 派发流转 / 跨团交接）；所有变更必须走「确认闸门 + 构建管线」；额度耗尽按降级链切换并由新会话续跑 | 团队控制台 `fused-team-console` |
| 只有提示词约束不了真实权限、评估公正与长任务可靠性 | 把关键不变量下沉到代码：持久控制器、评估队列（去重 + 租约 fencing）、多模型并行评估、路由授权校验、脱敏边界、进程级沙箱与停止证明 | DSH 原生运行时 `fused-android-team-dsh` |

## 二、架构总览

```mermaid
flowchart LR
  A["团队真源<br/>提示词设计稿 / references / templates / scripts"] --> B["构建与校验<br/>team_package.py · build_package.py"]
  B -->|"manifest 哈希 · 漂移守卫 · 快照"| C["宿主安装件<br/>ZCode / Claude Code / Codex / pi"]
  C --> D["运行期会话<br/>SQLite · 派发 · 评估"]
  D -->|"只读采集 collect.py"| E["控制台面板<br/>panel-template.html"]
  E -->|"确认式变更请求 v2"| F["fallback_ops / unlock_drift"]
  F --> B
  C --> G["DSH 原生运行时<br/>controller · queue · routing · containment"]
  G --> D
```

- **数据流**：真源文件 → 纯函数渲染 → 安装件与快照 → 宿主运行 → SQLite 会话数据 → 面板与分析 →（经确认的）配置变更回到真源。
- **只读优先**：采集器以 `mode=ro` 打开 SQLite、只读配置非凭据字段；脚本默认只做检查，写操作必须显式 `--apply` 且带备份。

## 三、核心模块

### 1. 提示词工具链（`融合/fused-mp-tooling/` + 各团 `tooling/`）

- `team_package.py`（758 行，纯标准库）：把三套团队源稿渲染成 ZCode / Claude Code / Codex 三种产物；
  - frontmatter 校验、本地链接重写与运行时引用闭包校验；
  - `package-manifest.json` 记录生成器 / 配置 / 源文件 / 产物哈希；
  - 安装件「被手改」时拒绝覆盖，`--apply` 前先备份、快照滚动保留最近 N 份；
  - 三个宿主独立构建、错误汇总，一端失败不拖垮其他端。
- `check_handoff.py`（135 行）：校验交接报告里内嵌的结构化快照（基线一致、独立证据、修复计数、写域冲突）。
- 各团独立工具：`fused-android-team/tooling/`、`fused-wx-miniprogram-team/tooling/`（适配包构建 + 守卫式安装 + 测试）。
- 测试：4 个测试文件 **87 个用例**。

### 2. 团队控制台（`融合/fused-team-console/` + 插件快照 `融合/plugins/fused-team-console/`，v0.3.3）

| 文件 | 行数 | 作用 |
|---|---|---|
| `scripts/collect.py` | 1,502 | 只读采集：配置面、模型目录、席位用量与错误、派发流转、跨团交接 |
| `scripts/panel-template.html` | 1,707 | 单文件面板（原生 JS/CSS，零构建，可直接注入会话可视化容器） |
| `scripts/fallback_ops.py` | 404 | 席位降级链记账（主模型 + 最多 2 个备用），写前备份与日志 |
| `scripts/unlock_drift.py` | 263 | 一次性漂移解锁：以安装件现值合回配置并恢复生成器字节风格 |
| `scripts/check_sync.py` | ~280 | 真源 / 直装件 / 插件快照 / 版本 四方一致性守卫 |
| `tests/` | 4 个文件 | **70 个用例**（版本比对、推理档位、采集链、降级链） |

面板四个页签：席位与模型（五团页签、整团批量切换、降级链）、使用情况（时间窗 / 项目筛选 / 错误下钻，保守正则标「疑似额度」）、派发流转（会话内甘特时间线）、跨团交接（按用量发现项目并扫描交接工件）。

### 3. DSH 原生运行时（`融合/fused-android-team-dsh/`，v0.5.3）

Node ESM 宿主插件（无第三方运行时依赖）+ 独立模型配置面板（v0.3.2，React 19 / jsdom 仅开发依赖）：

- **角色与版本**：39 个细分角色 × 3 个不可变版本（117 个版本化技能目录，内容哈希锁定）；
- **持久控制器**（`bundle/lib/controller.mjs`）：粒度门、精确读写域、独立验收，文件 / 共享缓存 / 设备资源隔离；
- **评估队列**（`bundle/lib/queue.mjs`）：按 task / attempt / 策略 / 证据修订去重，租约 fencing，先落盘后确认，有界重试；
- **并行评估**（`bundle/runtime/parallel-evaluation.mjs`）：同一份冻结证据由 N 个模型独立评估，再由主控综合；
- **路由与配额**（`runtime/routing.mjs`、`runtime/model-concurrency.mjs`）：每次执行校验会话授权与角色范围；按「渠道 + 模型」限制请求并发；
- **脱敏边界**（`bundle/lib/redaction.mjs`）：在持久化与模型输入边界净化凭据类内容；
- **进程约束**（`runtime/process-containment.mjs`、`runtime/check-supervisor.py`）：macOS Seatbelt + waitpid 停止证明，未知清理结果 fail-closed；
- **模型池面板**（`model-pool-panel/`）：项目级默认模型、角色覆盖、有序备用、实际选模预览，版本 CAS 保存。
- 测试：34 个测试文件 / **417 个用例**。

### 4. 团队定义资产（`融合/`）

| 团队目录 | 角色规模 | 定位 |
|---|---|---|
| `fused-mp-req-team` | 主理人 + 5 席 | 需求与原型：需求澄清、PRD、可走查原型、开发前评审 |
| `fused-mp-dev-team` | 主理人 + 9 席 | 开发：架构选型 → 契约先行 → 多端开发 → 三审盲审 + 评审官裁定 → ≤2 轮升级梯子 |
| `fused-mp-test-team` | 主理人 + 5 席 | 独立验收：三档重验、证据分列、双端 GUI 串行、缺陷回流 |
| `fused-android-team` | 13 个角色 | Android 优先的跨平台应用：需求 → 原型 → 开发 → 审查 → 测试 → 缺陷闭环 |
| `fused-wx-miniprogram-team` | 35 个成员配置 | 微信小程序全流程：统一需求/原型、开发与独立验收 |
| `fused-android-team-dsh` | 39 个角色 | DSH 原生 Android 开发系统（见上节） |

每个团队都带 `README.md`、`提示词设计稿/`、`references/`、`templates/`、`history/`；三套小程序团队另有共享构建配置 `融合/fused-mp-tooling/package-config.json`。

## 四、真实测试数据（2026-12-23 实测）

| 检查 | 结果 |
|---|---|
| `融合/fused-mp-tooling`（`unittest discover`） | **87 通过 / 0 失败** |
| `融合/fused-team-console/tests` | **70 通过 / 0 失败** |
| `融合/fused-android-team/tooling` | **54 通过 / 0 失败** |
| `融合/fused-wx-miniprogram-team/tooling` | **29 通过 / 0 失败** |
| Python 合计 | **240 通过 / 0 失败** |
| `scripts/check_portability.py` | 当前源码/文档/配置 0 处写死本机路径；生成快照与历史证据分类保留 |
| `scripts/check_sync.py`（空主目录模拟全新 clone） | 全部通过（真源与插件快照 scripts 一致、三方版本一致、无写死版本号） |
| `collect.py --drift` → `build_panel.py`（空主目录模拟） | 生成约 42 KB JSON 与约 137 KB 单文件 HTML 片段 |
| dsh `node --test test/*.test.mjs`（拷贝到 `/tmp` 干净副本运行，约 174s） | **417 个用例：368 通过 / 22 失败 / 27 跳过**（失败集中在进程沙箱约束、验证-发布链路、配额/模型配置，见「边界」） |
| `team_package.py` 默认只读检查（本机已安装环境） | 退出码 1：2 条历史参考链接（`融合/fused-mp-req-team/references/sources.md:8`）指向本机 `~/.claude/skills`，在全新 clone 上报 broken link（见「边界」） |

## 五、如何运行与演示

环境：Python 3.11+（Codex 目标用到标准库 `tomllib`）、Node 22（仅 dsh 测试需要）。Python 侧**零第三方依赖**。

```sh
git clone https://github.com/LXHeart/WorkBuddy-content.git
cd WorkBuddy-content

# 1) 一键跑核心检查（4 个 Python 套件 + 可移植性检查；只读、不联网）
bash scripts/test_all.sh

# 2) 控制台：只读采集 → 生成单文件面板片段
python3 融合/fused-team-console/scripts/collect.py --drift \
  --out /tmp/ftc-data.json --package-config 融合/fused-mp-tooling/package-config.json
python3 融合/fused-team-console/scripts/build_panel.py \
  --data /tmp/ftc-data.json --out /tmp/ftc-panel.html

# 3) 同步守卫（全新 clone / 未安装直装件时直接通过）
python3 融合/fused-team-console/scripts/check_sync.py

# 4) 可移植性检查
python3 scripts/check_portability.py

# 5) dsh 运行时测试（可选，较慢，且当前存在已知失败项）
cd 融合/fused-android-team-dsh/bundle && node --test test/*.test.mjs
```

> 说明：`--drift` 模式不需要宿主数据库；用量 / 派发流转页签需要本机有 ZCode 会话数据库（`~/.zcode/cli/db/db.sqlite`，缺失时优雅降级）。`融合/fused-team-console/preview/` 保留了旧版本（2026-11-05）的预览页面，仅作历史参考。

## 六、AI 辅助开发的方法与个人贡献

**这是一个「AI 辅助编程」实践项目**：我负责目标、设计、约束、审查与验收，AI 编程助手（多种模型与宿主）承担了大量代码 / 文档初稿与迭代执行。仓库里的过程记录本身就是方法的一部分。

- **我的工作**：选题与问题定义；机制与规则设计（单一真源 + 生成物不可手改 + 哈希守卫 + 快照回滚；只读采集 + 确认式变更；评估队列 / 授权 / fail-closed 约束）；任务拆分与任务书；测试口径与验收；逐轮审查取舍与文档复核。
- **协作方法**：
  1. **以文件为状态**：决策表（`decisions.md` / README 决策点）、交接文档、检查点与 `WORKING-CONTEXT`，让新会话可续跑；
  2. **单一真源 + 生成物只读**：配置改在 `package-config.json`，安装件只由生成器产出，手改会被守卫拒绝；
  3. **可回滚**：每次同步前备份、快照滚动保留；解锁漂移有独立脚本与预览；
  4. **测试当门禁**：240 个 Python 用例 + 417 个 Node 用例 + 可移植性检查；
  5. **复盘驱动迭代**：`OPTIMIZATION-*.md` 与各团 `history/*/report.md` 记录「会话证据 → 问题清单 → 方案 → 实施 → 回归」的多轮循环。
- **可以追问的细节**：可见 `融合/fused-mp-tooling/README.md`、`融合/fused-team-console/SKILL.md`、`融合/fused-android-team-dsh/bundle/lib/API.md` 与各模块测试。

## 七、目录导航

```
WorkBuddy-content/
├── README.md                     ← 本文件
├── scripts/                      ← 一键测试 test_all.sh、可移植性检查 check_portability.py
├── docs/PORTABILITY.md           ← 本机路径处理约定、剩余风险与隐私提示
└── 融合/
    ├── README.md                 ← 六个团队与工具链索引
    ├── fused-mp-req-team/        ← 需求与原型团队
    ├── fused-mp-dev-team/        ← 开发团队
    ├── fused-mp-test-team/       ← 测试与验收团队
    ├── fused-android-team/       ← Android 优先的跨平台团队
    ├── fused-wx-miniprogram-team/← 微信小程序全流程团队
    ├── fused-mp-tooling/         ← 三团共享构建/安装/校验工具
    ├── fused-team-console/       ← 团队控制台（源码真源）
    ├── plugins/fused-team-console/ ← 控制台插件市场快照（v0.3.3）
    └── fused-android-team-dsh/   ← DSH 原生 Android 运行时（bundle + 面板 + 文档 + 测试）
```

仓库根下另有早期只读归档资料目录，与本文主线无关，未列入导航。

## 八、完成度边界（诚实说明）

- **半成品 / 研究性质**：项目持续迭代中；最新几个团队（Android、微信小程序全流程、DSH 运行时）还没有完成真实业务的端到端试点；DSH 的 Android GUI 验收与候选对照发布尚未执行。
- **dsh 测试未全绿**：干净副本上 417 个用例中 368 通过、22 失败、27 跳过；失败集中在 macOS 进程沙箱约束、验证-发布链路与配额 / 模型配置相关用例，尚未定位修复。
- **提示词质量缺少量化对照**：目前只有案例级复盘（轮次、缺陷、交接记录），没有固定任务集上的大规模 A/B 与统计显著性；下一步计划补「单 Agent vs 多角色团队」的对照与指标。
- **`team_package.py` 默认检查依赖已安装环境**：本机上因 `融合/fused-mp-req-team/references/sources.md:8` 的 2 条本机技能链接失败；修改该生成源需配合 `--apply` 刷新安装件与快照，本工作区未执行。
- **控制台与宿主耦合**：采集依赖 ZCode 会话 SQLite 的表结构；`preview/` 为旧版数据快照；面板片段需要宿主可视化容器渲染。
- **本机路径与历史数据**：生成快照、历史证据与部分过程记录仍保留原始机器路径与个人会话记录（未删除）；处理约定、检查脚本与分享前建议见 `docs/PORTABILITY.md`。

## 九、许可与声明

- 本仓库中自写的工具代码、脚本与文档用于个人学习与求职作品展示；如需复用请先联系作者确认。
- 仓库内早期归档的第三方提示词、元数据与插件素材版权归原作者 / 原厂商所有，仅作个人研究记录，不在本项目开源许可范围内。
