# 微信小程序全流程专家团

标识：`fused-wx-miniprogram-team`。当前版本：`2026-12-01-user-concurrency-v4`。总主理人：**统得好**；专业成员：需求7席、开发19席、独立验收9席，共35席，加主理人共36种职责。

由用户于2026-11-21批准原融合方案并指定本目录和新名称。一个入口覆盖需求澄清、PRD、可走查原型、架构、三端开发、工程验证、独立业务验收和缺陷回归；支持只做某阶段或从现有产物续接。关键节点先呈现证据与选择，再核用户决定；已明确授权的范围直接沿用。生产上线、提审由用户执行。

本次交付位于此目录，原三个团的源稿、生成器、安装件和快照不作为写入目标。提供完整可读技能和Codex/ZCode/Claude Code适配包；ZCode与Codex已安装，具体状态见下方安装边界。初始建设的验证分层和具体结果见 [验证记录](docs/validation/report.md)。

## 入口与使用

完整入口：[SKILL.md](SKILL.md)。可向当前代理明确指定这个文件路径以读取和使用；是否支持真实专业成员调度按现场核验。各宿主的自动发现/角色注册须在正式安装后验证，本目录或适配包存在不等于已经注册。

示例请求：

> 使用本目录的 SKILL.md 处理我的小程序项目，总并发2；先梳理需求和原型，关键节点与我确认再进入开发、验收。

> 使用本技能修复这些验收缺陷；本批授权包含修复、工程复核和独立回归，发现需求冲突再问我。

每次执行前采用用户本次指定的总并发N；未指定就主动询问，不设默认值或固定上限。N包含主会话，最多同时运行N−1个子智能体，并受真实宿主容量与资源约束。同一次已确认执行内换席不重复问，新的执行/跨会话续跑未给值则询问。详见 [并发规则](references/concurrency.md)。

## 2026-12-01 质量与效率改造

基于 y-2 在11月25日至29日的真实会话及最新审查，保留35席，改为围绕可运行业务切片组织工作。本次技能维护按用户给定并发3执行，该数字不构成技能固定上限。详情见 [改造报告](docs/validation/2026-12-01-optimization.md)，原始依据见 [质量证据](docs/validation/2026-12-01-quality-evidence.md) 与 [效率证据](docs/validation/2026-12-01-efficiency-evidence.md)。

- [业务质量](references/business-quality.md)：按本批风险选择跨层例子、可信状态/金额/时间/身份、实际消费者和目标分支，首轮就核真实入口与后置。
- [交付闭环](references/delivery-loop.md)：实际生成物贯通实际消费者再扩展；区分产品、工具、方法与环境故障，按影响复用证据并返回业务验证。
- [工作包](references/task-slicing.md)：一业务作者与独立QA按依赖推进，复杂风险才补专席；当前检查点和冻结输入按差量维护，减少串行交接与重复阅读。

旧项目STOP、一次额度、有效失败次数和高风险独立复核继续有效。本次是技能及Codex安装更新，真实小程序质量/耗时改善仍需后续业务使用验证。

## 编排与质量关卡

- 主理人吸收问到底、办得成、验得真的阶段编排，直接派发35席；不创建三个阶段主理人子代理，不允许成员再委派。所有跨席消息经主理人。
- 需求、实现、独立验收和缺陷回流共用 [确认规则](references/control.md)。一般实现细节和同阶段批次在授权内自主推进；未答不默认批准，只暂停依赖该决定的工作。
- 按 [阶段流程](references/workflow.md) 加载专业规范。轻量任务裁剪席位和文档，标准/高风险保留对应审查；低并发保持独立角色与干净发现上下文。
- 需求/原型各最多自动返修2次；开发正常两轮后沿既有架构→用户裁决→终局核验升级，独立验收按同一修复ID接续，不因阶段切换重置。
- 工程QA与独立验收分别留证；缺陷由总主理人核适用决定后内部转开发，修复后独立回归。未验证、失败与阻塞如实保留，不由总主理人代签裁决。
- 一个项目沿用唯一工作共识和决定台账；需求、开发、测试专业产物各自维护，范围/基线/授权/状态及当前恢复指针互相引用。

## 成员与血统

总主理人的新源稿在 [wx-lead.md](提示词设计稿/wx-lead.md)，编排来源为 [问到底](../fused-mp-req-team/提示词设计稿/mp-req-lead.md)、[办得成](../fused-mp-dev-team/提示词设计稿/mp-dev-lead.md)、[验得真](../fused-mp-test-team/提示词设计稿/mp-test-lead.md)。对应原始专家谱系分别见三个来源团的 [需求来源](../fused-mp-req-team/references/sources.md)、[开发来源](../fused-mp-dev-team/references/sources.md)、[验收来源](../fused-mp-test-team/references/sources.md)。它们是只读血统依据，不是运行时需要启动的技能。

原19席专业源稿只引用；以下原角色及16个本团细分角色的 `members/` 均由构建器生成。新角色在 `提示词设计稿/` 写独立人格与边界，来源是本次会话复盘和原三团的方法论，不复制原档案正文。

| 阶段 | 专业席 | 新角色ID | 只读来源 |
|---|---|---|---|
| 需求 | 需求分析师 写明白 | `fused-wx-miniprogram-req-analyst` | [源稿](../fused-mp-req-team/提示词设计稿/mp-req-analyst.md) |
| 需求 | 视觉与交互设计专家 有格调 | `fused-wx-miniprogram-req-designer` | [源稿](../fused-mp-req-team/提示词设计稿/mp-req-designer.md) |
| 需求 | 小程序平台把关 守得住 | `fused-wx-miniprogram-req-platform` | [源稿](../fused-mp-req-team/提示词设计稿/mp-req-platform.md) |
| 需求 | 原型师 造得出 | `fused-wx-miniprogram-req-prototyper` | [源稿](../fused-mp-req-team/提示词设计稿/mp-req-prototyper.md) |
| 需求 | 评审官 挑得准 | `fused-wx-miniprogram-req-reviewer` | [源稿](../fused-mp-req-team/提示词设计稿/mp-req-reviewer.md) |
| 开发 | 评审官 裁得准 | `fused-wx-miniprogram-dev-adjudicator` | [源稿](../fused-mp-dev-team/提示词设计稿/mp-dev-adjudicator.md) |
| 开发 | 后台前端工程师 摆得平 | `fused-wx-miniprogram-dev-admin-frontend` | [源稿](../fused-mp-dev-team/提示词设计稿/mp-dev-admin-frontend.md) |
| 开发 | 系统架构师 立得住 | `fused-wx-miniprogram-dev-architect` | [源稿](../fused-mp-dev-team/提示词设计稿/mp-dev-architect.md) |
| 开发 | 后端工程师 撑得起 | `fused-wx-miniprogram-dev-backend` | [源稿](../fused-mp-dev-team/提示词设计稿/mp-dev-backend.md) |
| 开发 | 小程序前端工程师 跑得顺 | `fused-wx-miniprogram-dev-mini-frontend` | [源稿](../fused-mp-dev-team/提示词设计稿/mp-dev-mini-frontend.md) |
| 开发 | QA 工程师 测得全 | `fused-wx-miniprogram-dev-qa` | [源稿](../fused-mp-dev-team/提示词设计稿/mp-dev-qa.md) |
| 开发 | 正确性审查员 挑得细 | `fused-wx-miniprogram-dev-reviewer-correct` | [源稿](../fused-mp-dev-team/提示词设计稿/mp-dev-reviewer-correct.md) |
| 开发 | 安全合规审查员 守得牢 | `fused-wx-miniprogram-dev-reviewer-security` | [源稿](../fused-mp-dev-team/提示词设计稿/mp-dev-reviewer-security.md) |
| 开发 | 测试有效性审查员 疑得深 | `fused-wx-miniprogram-dev-reviewer-testing` | [源稿](../fused-mp-dev-team/提示词设计稿/mp-dev-reviewer-testing.md) |
| 独立验收 | 测试设计师 虑得周 | `fused-wx-miniprogram-test-designer` | [源稿](../fused-mp-test-team/提示词设计稿/mp-test-designer.md) |
| 独立验收 | 执行工程师(Web·API) 跑得遍 | `fused-wx-miniprogram-test-executor-web` | [源稿](../fused-mp-test-team/提示词设计稿/mp-test-executor-web.md) |
| 独立验收 | 执行工程师(小程序端) 摸得着 | `fused-wx-miniprogram-test-executor-mini` | [源稿](../fused-mp-test-team/提示词设计稿/mp-test-executor-mini.md) |
| 独立验收 | 裁决官 判得明 | `fused-wx-miniprogram-test-adjudicator` | [源稿](../fused-mp-test-team/提示词设计稿/mp-test-adjudicator.md) |
| 独立验收 | 视觉判定员 看得清 | `fused-wx-miniprogram-test-visual-judge` | [源稿](../fused-mp-test-team/提示词设计稿/mp-test-visual-judge.md) |

## 本团新增细分成员

新增职责与调度原因见 [会话复盘](docs/validation/2026-11-25-session-optimization.md)。完整运行映射见 [成员表](references/members.md)。

| 阶段 | 专席 | 本团唯一源稿 |
|---|---|---|
| req | 业务流程分析师 理得清 | [源稿](提示词设计稿/fused-wx-miniprogram-req-flow-analyst.md) |
| req | 验收定义分析师 定得明 | [源稿](提示词设计稿/fused-wx-miniprogram-req-acceptance-analyst.md) |
| dev | 接口契约工程师 对得齐 | [源稿](提示词设计稿/fused-wx-miniprogram-dev-contract.md) |
| dev | 数据关系工程师 理得全 | [源稿](提示词设计稿/fused-wx-miniprogram-dev-data-model.md) |
| dev | 身份权限工程师 核得准 | [源稿](提示词设计稿/fused-wx-miniprogram-dev-identity.md) |
| dev | 测试数据工程师 造得真 | [源稿](提示词设计稿/fused-wx-miniprogram-dev-fixture.md) |
| dev | 数据恢复工程师 收得净 | [源稿](提示词设计稿/fused-wx-miniprogram-dev-recovery.md) |
| dev | 运行配置工程师 接得实 | [源稿](提示词设计稿/fused-wx-miniprogram-dev-runtime.md) |
| dev | 小程序状态工程师 续得上 | [源稿](提示词设计稿/fused-wx-miniprogram-dev-mini-state.md) |
| dev | 集成工程师 合得拢 | [源稿](提示词设计稿/fused-wx-miniprogram-dev-integrator.md) |
| dev | 反例测试工程师 戳得破 | [源稿](提示词设计稿/fused-wx-miniprogram-dev-qa-adversarial.md) |
| dev | 集成验证工程师 验得实 | [源稿](提示词设计稿/fused-wx-miniprogram-dev-qa-integration.md) |
| test | 接口验收工程师 跑得通 | [源稿](提示词设计稿/fused-wx-miniprogram-test-executor-api.md) |
| test | 数据核验工程师 查得明 | [源稿](提示词设计稿/fused-wx-miniprogram-test-data-observer.md) |
| test | 恢复核验工程师 对得回 | [源稿](提示词设计稿/fused-wx-miniprogram-test-recovery-verifier.md) |
| test | 证据对账工程师 对得全 | [源稿](提示词设计稿/fused-wx-miniprogram-test-evidence-auditor.md) |

## 文件组织

| 路径 | 责任与用途 |
|---|---|
| `提示词设计稿/` | 主理人和16个细分角色唯一源稿；原19席保持只读上游引用 |
| `references/control.md`、`workflow.md`、`runtime.md` | 新团阶段确认、按需流程和跨宿主调度源规则 |
| `templates/phase-checkpoint.md`、`dispatch-brief.md` | 新团检查点和派发简报源模板 |
| `package-config.json`、`sources.lock.json` | 35席身份、19席上游来源及16席本团源稿映射和来源哈希 |
| `SKILL.md`、`members/`、`phases/` | 可直接读取的完整生成技能、35个成员正文、分阶段规范/模板/脚本 |
| `references/members.md`、`concurrency.md`、`task-slicing.md`、`evidence-boundaries.md`、`business-quality.md`、`delivery-loop.md` | 生成成员表；本团维护的按次询问并发、职责拆分与证据规则 |
| `适配包/{codex,zcode,claude}/` | 待安装宿主配置与完整技能，包内使用相对链接 |
| `tooling/` | 独立可重复构建器和机械验证；不调用旧团同步器 |
| `docs/WORKING-CONTEXT.md`、`docs/validation/` | 本技能建设记录与验证证据，不作为业务项目默认数据 |

源复用与运行自包含分开：构建时只读原三个团，显式改写新团派发限定、内部回流和路径；运行时入口可达引用全部落本包。源码历史/原版不复制修改，原三个团继续独立使用。

## 构建与维护

Python 3.11+，仅标准库。下列命令在本目录执行：

```sh
python3 tooling/build_package.py
python3 tooling/build_package.py --write
python3 tooling/install_codex.py          # Codex守卫安装：只读检查
python3 tooling/install_codex.py --apply  # 同步本团Codex技能和35个角色
python3 tooling/install_zcode.py          # ZCode 守卫安装:只读检查
python3 tooling/install_zcode.py --apply  # 确认后写入 ~/.zcode 并同步移植zcode/ 快照
python3 -m unittest discover -s tooling -p 'test_*.py' -v
```

默认只读检查：来源锁定、运行引用闭合、35席宿主配置及产物差异。`--write` 只在本新团目录生成，四份清单记录来源与最终产物哈希，不修改原三团或宿主全局配置；用户级安装由 `tooling/install_codex.py` 或 `tooling/install_zcode.py` 守卫入口按目标单独执行(见下文安装边界)。已有生成件被手改/缺失、未知路径冲突、来源变更或引用越界时拒绝写入；所有目标预检后才开始写，文件逐个替换，不宣称跨文件原子事务。

更新本团源规则后运行构建；不要手改 `members/`、`phases/` 或适配包。上游来源变化时先审阅差异和显式语义转换，再执行 `python3 tooling/build_package.py --refresh-source-lock` 保存新来源锁，旧锁进入本团维护历史，之后重新构建验证。刷新锁只接受已审来源，不解决语义冲突。

## 安装边界

初始建档(2026-11-21)只提供三种适配包、不自动安装;Codex为 `skills/<新团>/` 加 `agents/*.toml`,Claude Code为含agents及插件信息的技能目录。Claude Code仍为待装评审件。

**Codex 本次更新**：以 [Codex安装记录](docs/validation/codex-installation.json) 的版本、哈希及时间为准；目标为 `~/.codex/skills/fused-wx-miniprogram-team/` 和35份 `~/.codex/agents/fused-wx-miniprogram-*.toml`。安装器先校验适配包与已记录安装基线，拒绝手改、缺失与未知冲突，备份后同步；不修改全局配置。新配置的真实自动注册需新会话核验，文件安装与行为推演不冒充真实业务运行。

**ZCode 宿主已于 2026-11-22 安装**(版本 `2026-11-22-console-v1`):席位模型与思考档改由本包 `package-config.json` 的 `members[].zcode_frontmatter` 逐席配置(初始=继承三团上游同款,未复制私有账号)并随构建注入;`tooling/install_zcode.py` 为守卫式安装入口(参照 fused-android-team:manifest 比对拒绝手改、备份到 `docs/history/<时间戳>-zcode-sync/`、原子写 `~/.zcode/{agents,skills}` 并同步 `移植zcode/` 快照)。变更流程:`build_package.py --write` 重产适配包 → `install_zcode.py` 只读检查 → 确认后 `--apply`。席位模型/思考档/降级链变更走 **fused-team-console** 协议(v0.3.0 起纳管本团);额度耗尽按其第七节降级续跑协议处理,总主理人自身模型不降级。

本次只同步Codex；ZCode实际安装及 `移植zcode/` 保持2026-11-22版本，两者仍相互一致。三宿主适配包可重建，但待安装包版本不代表该宿主已更新。

原三个团仍各自保留原成员与工作流；新团有独立标识，不借调用旧入口实现阶段切换。独立角色未注册时可按 [运行规则](references/runtime.md) 用通用代理显式加载新团正文，须如实登记且不能绕过容量或配额；能力不足保留缺口。
