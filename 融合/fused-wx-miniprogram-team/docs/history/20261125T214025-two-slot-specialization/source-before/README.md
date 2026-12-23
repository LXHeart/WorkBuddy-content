# 微信小程序全流程专家团

标识：`fused-wx-miniprogram-team`。当前版本：`2026-11-21-unified-v1`。总主理人：**统得好**；专业成员：需求5席、开发9席、独立验收5席，共19席，加主理人共20席。

由用户于2026-11-21批准原融合方案并指定本目录和新名称。一个入口覆盖需求澄清、PRD、可走查原型、架构、三端开发、工程验证、独立业务验收和缺陷回归；支持只做某阶段或从现有产物续接。关键节点先呈现证据与选择，再核用户决定；已明确授权的范围直接沿用。生产上线、提审由用户执行。

本次交付位于此目录，原三个团的源稿、生成器、安装件和快照不作为写入目标。提供完整可读技能和Codex/ZCode/Claude Code适配包；ZCode与Codex已安装，具体状态见下方安装边界。初始建设的验证分层和具体结果见 [验证记录](docs/validation/report.md)。

## 入口与使用

完整入口：[SKILL.md](SKILL.md)。可向当前代理明确指定这个文件路径以读取和使用；是否支持真实专业成员调度按现场核验。各宿主的自动发现/角色注册须在正式安装后验证，本目录或适配包存在不等于已经注册。

示例请求：

> 使用本目录的 SKILL.md 处理我的小程序项目，总并发2；先梳理需求和原型，关键节点与我确认再进入开发、验收。

> 使用本技能修复这些验收缺陷；本批授权包含修复、工程复核和独立回归，发现需求冲突再问我。

本次建设任务已明确N=2，即主会话加最多一个活动子代理。技能复用现有按任务确定预算的规则，不把本次约定写成所有未来任务的永久配置；同一全流程任务切换阶段、压缩或跨会话续跑沿用有效N。

## 编排与质量关卡

- 主理人吸收问到底、办得成、验得真的阶段编排，直接派发19席；不创建三个阶段主理人子代理，不允许成员再委派。所有跨席消息经主理人。
- 需求、实现、独立验收和缺陷回流共用 [确认规则](references/control.md)。一般实现细节和同阶段批次在授权内自主推进；未答不默认批准，只暂停依赖该决定的工作。
- 按 [阶段流程](references/workflow.md) 加载专业规范。轻量任务裁剪席位和文档，标准/高风险保留对应审查；低并发保持独立角色与干净发现上下文。
- 需求/原型各最多自动返修2次；开发正常两轮后沿既有架构→用户裁决→终局核验升级，独立验收按同一修复ID接续，不因阶段切换重置。
- 工程QA与独立验收分别留证；缺陷由总主理人核适用决定后内部转开发，修复后独立回归。未验证、失败与阻塞如实保留，不由总主理人代签裁决。
- 一个项目沿用唯一工作共识和决定台账；需求、开发、测试专业产物各自维护，范围/基线/授权/状态及当前恢复指针互相引用。

## 成员与血统

总主理人的新源稿在 [wx-lead.md](提示词设计稿/wx-lead.md)，编排来源为 [问到底](../fused-mp-req-team/提示词设计稿/mp-req-lead.md)、[办得成](../fused-mp-dev-team/提示词设计稿/mp-dev-lead.md)、[验得真](../fused-mp-test-team/提示词设计稿/mp-test-lead.md)。对应原始专家谱系分别见三个来源团的 [需求来源](../fused-mp-req-team/references/sources.md)、[开发来源](../fused-mp-dev-team/references/sources.md)、[验收来源](../fused-mp-test-team/references/sources.md)。它们是只读血统依据，不是运行时需要启动的技能。

专业源稿只引用；下面的新ID和 `members/` 正文由构建器生成，不是另起一套手工维护源稿。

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

## 文件组织

| 路径 | 责任与用途 |
|---|---|
| `提示词设计稿/wx-lead.md` | 新主理人唯一源稿 |
| `references/control.md`、`workflow.md`、`runtime.md` | 新团阶段确认、按需流程和跨宿主调度源规则 |
| `templates/phase-checkpoint.md`、`dispatch-brief.md` | 新团检查点和派发简报源模板 |
| `package-config.json`、`sources.lock.json` | 新身份、19席来源映射和审阅后的来源哈希 |
| `SKILL.md`、`members/`、`phases/` | 可直接读取的完整生成技能、19个派生正文、分阶段规范/模板/脚本 |
| `references/members.md`、`concurrency.md`、`handoff-contract.md`、`runtime-evidence.md`、`scripts/` | 生成的成员表与共享约定/只读工具 |
| `适配包/{codex,zcode,claude}/` | 待安装宿主配置与完整技能，包内使用相对链接 |
| `tooling/` | 独立可重复构建器和机械验证；不调用旧团同步器 |
| `docs/WORKING-CONTEXT.md`、`docs/validation/` | 本技能建设记录与验证证据，不作为业务项目默认数据 |

源复用与运行自包含分开：构建时只读原三个团，显式改写新团派发限定、内部回流和路径；运行时入口可达引用全部落本包。源码历史/原版不复制修改，原三个团继续独立使用。

## 构建与维护

Python 3.11+，仅标准库。下列命令在本目录执行：

```sh
python3 tooling/build_package.py
python3 tooling/build_package.py --write
python3 tooling/install_zcode.py          # ZCode 守卫安装:只读检查
python3 tooling/install_zcode.py --apply  # 确认后写入 ~/.zcode 并同步移植zcode/ 快照
python3 -m unittest discover -s tooling -p 'test_*.py' -v
```

默认只读检查：来源锁定、运行引用闭合、19席宿主配置及产物差异。`--write` 只在本新团目录生成，四份清单记录来源与最终产物哈希，不修改原三团或宿主全局配置；用户级安装由 `tooling/install_zcode.py` 守卫入口单独执行(见下文安装边界)。已有生成件被手改/缺失、未知路径冲突、来源变更或引用越界时拒绝写入；所有目标预检后才开始写，文件逐个替换，不宣称跨文件原子事务。

更新本团源规则后运行构建；不要手改 `members/`、`phases/` 或适配包。上游来源变化时先审阅差异和显式语义转换，再执行 `python3 tooling/build_package.py --refresh-source-lock` 保存新来源锁，旧锁进入本团维护历史，之后重新构建验证。刷新锁只接受已审来源，不解决语义冲突。

## 安装边界

初始建档(2026-11-21)只提供三种适配包、不自动安装;Codex为 `skills/<新团>/` 加 `agents/*.toml`,Claude Code为含agents及插件信息的技能目录。Claude Code仍为待装评审件。

**Codex 宿主已于 2026-11-23 安装**(版本 `2026-11-22-console-v1`):完整技能位于 `~/.codex/skills/fused-wx-miniprogram-team/`，19份成员配置位于 `~/.codex/agents/fused-wx-miniprogram-*.toml`。安装前构建只读校验通过；安装后108个文件与适配包逐一一致，19份TOML可解析，499处本地引用闭合。安装清单与哈希见 [Codex安装记录](docs/validation/codex-installation.json)。本次只确认文件安装，角色自动发现、真实派发与业务闭环仍未验证；适配包自带清单保留构建时状态，实际安装状态以该安装记录为准。

**ZCode 宿主已于 2026-11-22 安装**(版本 `2026-11-22-console-v1`):席位模型与思考档改由本包 `package-config.json` 的 `members[].zcode_frontmatter` 逐席配置(初始=继承三团上游同款,未复制私有账号)并随构建注入;`tooling/install_zcode.py` 为守卫式安装入口(参照 fused-android-team:manifest 比对拒绝手改、备份到 `docs/history/<时间戳>-zcode-sync/`、原子写 `~/.zcode/{agents,skills}` 并同步 `移植zcode/` 快照)。变更流程:`build_package.py --write` 重产适配包 → `install_zcode.py` 只读检查 → 确认后 `--apply`。席位模型/思考档/降级链变更走 **fused-team-console** 协议(v0.3.0 起纳管本团);额度耗尽按其第七节降级续跑协议处理,总主理人自身模型不降级。

原三个团仍各自保留原成员与工作流；新团有独立标识，不借调用旧入口实现阶段切换。独立角色未注册时可按 [运行规则](references/runtime.md) 用通用代理显式加载新团正文，须如实登记且不能绕过容量或配额；能力不足保留缺口。
