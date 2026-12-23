# ZCode 移植与安装

2026-11-21已安装版本 `2026-11-21-zcode-model-v1`（当日起两步安装：`2026-11-21-parallel-v2` 全量安装，同日按 fused-team-console 类比表为 12 席写入模型/思考档配置）。此前只有仓库内的适配包，未写入ZCode生效目录，因此此前新开会话找不到技能。

## 当前安装（2026-11-23）

当前版本为 `2026-11-23-overall-review-v1`，本次整体优化已通过管线同步。37 个运行文件（25 个技能/规范/模板文件＋12 个成员）与 1 份安装清单逐字匹配快照；23 项工具测试通过，安装复查 0 变更，209 个其他安装文件哈希未变。12 席模型/思考档保留原配置。本次未做新会话全流程实测，详见 [整体优化记录](../docs/validation/2026-11-23-overall-review.md)。下文带日期的安装数量与结果为对应历史轮次记录。

## 安装位置与入口

- 主理人技能：`~/.zcode/skills/fused-android-team/SKILL.md`。
- 专业成员：`~/.zcode/agents/fused-android-*.md`，共12个。
- 配套资料：技能目录内的references与templates，包含同角色多实例并发规范。
- 安装清单：技能目录内的`package-manifest.json`，含源/产物SHA-256、安装根和时间。
- 本目录skills与agents为实际生效文件的逐字快照，包含安装清单。

安装后新建ZCode会话，输入 `/fused-android-team`；也可明确要求“使用 fused-android-team 安卓应用专家团”。若仍未显示，重启ZCode后再新建会话。此前已打开的会话不能作为安装后注册结果的证据。

## 机制映射

主理人通过skill在主会话编排，12个专业角色通过宿主Agent工具派发并回传；同一角色可以创建多个实例，实例任务、文件责任与资源分别登记。成员提示词携带name/description/tools与逐席`zcode_frontmatter`（model/thoughtLevel，2026-11-21起按小程序团类比表配置并随安装写入，后续经 fused-team-console 协议变更）；账户别名按本机现有配置保留，不含密钥，不从参考团复制。

skills与agents保留共同安装根下的相对目录结构，成员可读取技能内规范。安装不依赖另外三个小程序专家团。Android模拟器/MCP的既有安装与本次专家团安装分别记录，详见 [环境说明](../docs/environment/Android模拟器与MCP.md)。

## 本次验证与边界

35个运行文件（23个技能/规则/模板文件＋12个成员）及1份安装清单已写入，快照与实际文件一致；其他100个既有ZCode技能/成员文件哈希未变。检查结果见 [安装核验](../docs/validation/2026-11-21-zcode-install.json)。

已检查生成器6项测试、技能frontmatter、成员身份与工具字段、源稿/生成件/实际安装哈希、运行引用闭合和快照一致性。

尚未验证安装后的ZCode会话注册、真实成员派发、子席MCP可见性及完整业务流程，因此`runtime_verified`保持false。静态文件检查通过不代表需求、原型、开发或业务验收已经通过。

## 后续同步

合规安装入口是 `tooling/install_zcode.py`（2026-11-21 起）：先修改源稿或 package-config 并运行 `tooling/build_package.py --build` 重生成适配包，再 `python3 tooling/install_zcode.py`（只读检查，输出计划变更数）→ 确认后 `--apply`。它分别按生效目录与快照自身清单守卫同步：已有文件与对应清单不符且不等于新渲染时拒绝，清单身份/路径、符号链接和目录冲突也会阻断；须先调和手改。全部旧字节先备份到 `docs/history/<时间戳>-zcode-sync/{installed,snapshot}/`，备份完成后才逐文件原子写 `~/.zcode` 与本目录快照，最后更新清单并复核；整个同步不是事务，禁止并发安装，中断后先只读核对再接续。`build_package.py` 本身仍仅生成适配包，不写全局安装目录；不再手工 cp 安装。

席位模型/思考档变更走 fused-team-console 协议（改本 package-config 的 `roles[].zcode_frontmatter` → 上述 build→install 管线），与 fused-mp-tooling 的 team_package 管线互不相干。

安装前源稿与适配包保存在`docs/history/2026-11-21-before-zcode-install/`；首次写入模型配置的同步备份在 `docs/history/20261121T021903493633Z-zcode-sync/`。安装前无本团同名技能和成员，无需覆盖旧安装。Codex与Claude Code本次未全局安装。

## 技能使用回调钩子（2026-11-22 起）

ZCode 钩子没有"技能结束"事件，采用**加载时注册收尾回调**：每次 Skill 工具加载 fused-android-team 时，`tooling/skill_usage_callback.py`（由 `~/.zcode/cli/config.json` 的 `hooks` 配置以 `PostToolUse` + matcher `^Skill$` 调起，前提 `hooks.enabled: true`）向会话注入一段 additionalContext，要求主会话在本次工作流全部收尾后执行复盘优化——梳理本次运行问题、提出源文件修订建议、经用户确认后按上文 build→install 管线落地，复盘记录写入 `docs/validation/`。同时在 `docs/validation/skill-usage.log` 追加一行使用留痕作兜底（会话上下文被压缩丢失注入指令时仍可手动复盘）。

钩子脚本在 `tooling/` 下，不属于 `build_package.py` 渲染范围，改动它无需重装技能；仅当脚本改路径或 config 关闭 `hooks.enabled` 时钩子失效。脚本全程防御式：非本技能调用或任何异常一律静默通过，不阻塞技能加载。

**输出 schema（2026-11-22 修复）**：ZCode 只采纳嵌套格式 `{"hookSpecificOutput":{"hookEventName":"PostToolUse","additionalContext":"…"}}`；顶层裸 `{"additionalContext":…}` 是 Copilot CLI 的 SDK 格式，会被严格校验静默丢弃（首版即因此"脚本跑了但会话收不到指令"，sess_5d791790 实测模型 IO 0 次出现注入内容；对照 superpowers/design 官方插件 hook 脚本改为嵌套格式后，本会话实测注入成功）。

## 会话切片与交付复盘快报（2026-11-23，版本 `2026-11-23-session-boundary-v2`）

起因：超长会话因上下文裁剪丢失回调注入的收尾指令（注入送达无保障）。经用户确认落地两组条款：

- **会话切片**：SKILL.md「调度、收口与暂停」新增交付门定义——一次用户确认范围（本期或限定任务）全部必需验收满足并完成交付的关账点；单会话至多承载一个交付门，达到即完整收尾（交付报告与交接记录齐备），跨门续跑开新会话按工作共识承接，不在同一会话续跑下一门。runtime.md「等待、错误与恢复」同步该边界，并规定上下文裁剪丢失收尾指令时按此边界恢复：新会话重载技能即重新注入回调，其余宿主按 documents.md 复盘快报条款直接执行。
- **交付复盘快报**：documents.md「编号与版本」新增——达到交付门时主理人出具交付报告，归档到该门验收 cycle 的 docs/testing/cycles/{cycle}/，末尾必含复盘快报（顺利环节、暴露问题、源文件修订建议，无问题一句话留痕）。runtime.md 同步明确：skill-usage.log 新增留痕仅证明钩子已运行、不证明注入送达，会话内未收到回调指令时直接执行复盘快报。

同步 10 个文件经 build→install 管线落地，备份 `docs/history/20261122T173410667023Z-zcode-sync/`。

## 席位来源边界（2026-11-23，版本 `2026-11-23-seat-boundary-v1`）

起因：批 3 会话（sess_4357de59）做视觉验收时自行借用共享席位 e2e-visual-judge（宿主对所有会话可见、无访问控制，而本团规范此前未设席位来源边界）。经用户确认在 runtime.md 角色调度节加条款：默认只派本团席位（`fused-android-*`）；宿主注册的其他 agent（其他团席位、共享判定席等）未经用户对本次使用的明确确认不得派发。已按 build→install 管线落地。同日已将 e2e-visual-judge 失效模型供应商（`minimax-m-plan-cn` 已下架）修正为 `magpie/minimax-cn/MiniMax-M3.1-Flash`（无管线管辖，直接改生效文件）。

## 批2复盘修订（2026-11-22，版本 `2026-11-22-retro-b2-v1`）

复盘回调钩子修复后首次执行的复盘（对象：CC-Helper-Android 批2 L1 续轮会话），四条修订经用户确认后经 build→install 管线落地：android-mcp.md 增「集成测试实测后重建产物并核对构建指纹再走查」与「中文注入/点按 ref 配方」；engineering.md 增「并行切片接缝落跨边界用例＋验收走查默认含重启后新操作」；quality.md 增「行为口径变更时各层断言同步修订」。复盘记录见 [2026-11-22-retro](../docs/validation/2026-11-22-retro.md)；备份 `docs/history/20261122T113759097133Z-zcode-sync/`。新条款实效待下个项目验证。

## 需求阶段默认 grill 深谈（2026-11-22 起，版本 `2026-11-22-requirements-grill-v1`）

用户指定：本团完成需求时必须以 grill 方式与用户详细沟通。新增包内规范 `references/requirements-grill.md`（方法内化自 requirements-workshop 的 Grill 模式，与 req-team discussion 规范同源；不依赖外部技能——宿主真实注册且适用的 grill 类技能可用时优先调用并说明，否则执行包内流程并如实称为 grill 访谈）。同步接线：SKILL 入口（核心约定＋按阶段读取表）、workflow P1（grill 收敛后才请求版本确认）、product-design 澄清与需求、分析师源稿（未决问题按依赖/选项/推荐整理供主理人组轮）。范围控制：缺陷修复、仅测试、状态查询、续跑不触发；已有有效确认沿用，只深谈新增/变更/冲突部分。

经 build→install 管线同步 14 个文件至生效目录与本快照，备份在 `docs/history/20261121T170656853139Z-zcode-sync/`（UTC 时间戳）。与小程序需求团不同，本团 grill 为**默认启用**而非显式触发。运行实测待新会话验证。
