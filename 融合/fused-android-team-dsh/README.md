# fused-android-team-dsh：Android 专责开发系统

> 2026-12-21：Host **0.5.3** / 面板 **0.3.2** 适配 DSH 0.3.x。桌面应用自动升级到 0.3.0-rc.4 后，两个本地 bundle 因版本范围不覆盖被整包跳过，新建会话报 `agent-preset/not-found`。角色工具限制改经根注册表 `tools.getAll()`，模型目录改读 `modelController.catalog()`，`engines.dsh` 收窄为 `>=0.3.0-rc.4 <0.4.0-0`；只放宽版本范围时真实宿主门禁有 18 项失败，必须同时移植。见[适配验证](docs/validation/2026-12-21-dsh-0.3-port.md)。

> 2026-12-01：Host **0.5.2** 为低风险页面/状态切片增加快速工程集成通道，成功的 Host 项目测试可免逐包 Evaluator 等待；异常、失败和 strict 工作仍进入评估，独立验收与最终交付门不变。见[低风险快速集成](docs/implementation/method-baselines.md#低风险快速集成)。

> 2026-11-30：Host **0.5.1** 修复跨会话测试锁不可见、不可诊断的问题，新增受限 Host 运维恢复工具；本次遗留占用已恢复，旧测试仍为中断未通过。见[第五轮修复](docs/validation/2026-11-30-round5.md)。

> 2026-11-30：Host **0.5.0** 复盘第四轮主会话和 19 个子会话，新增 DSH 本机模拟器/USB 与已配对 Wi-Fi 真机测试桥、设备独占和可追溯图片/日志；长测试后台执行，修复父目录检索和报告读取，增加绝对上下文预算。见[本轮记录](docs/validation/2026-11-30-round4.md)和[设备测试操作说明](docs/implementation/android-device-testing.md)。

> 2026-11-30：Host **0.4.3** 根据第三轮主会话与 80 个子会话加入实际模型失败隔离、主控模型池查询与安全换模重试、评估师有界替换；修复工程成员读取授权测试结果的限制。详见[本轮复盘](docs/validation/2026-11-30-round3.md)。

> 2026-11-30：Host **0.4.2** 根据新会话及 14 个子 Agent 复盘，修复初始化服务访问、跨旧会话评估占位、派发权限预检和等待回传膨胀；新增有界搜索、主控 Git、完整测试失败索引及 QA 结果授权。详见[本轮复盘与验证](docs/validation/2026-11-30-round2.md)。

> 2026-11-30：Host **0.4.1** 修复 0.4.0 压缩服务缺少隔离声明导致的新建会话失败；真实原会话通过原生数据恢复与预设绑定检查，桌面重开仍需验证。详见[预设回归修复](docs/validation/2026-11-30-preset-regression.md)。

> 2026-11-30：Host **0.4.0** 根据真实 DSH 会话修复上下文膨胀、无效评估占位与测试能力缺口。取消执行前模型团确认；新增精简查询、证据游标、官方压缩和原生项目测试。详见[会话复盘与验证](docs/validation/2026-11-30-session-optimization.md)。

> 2026-11-29：Host / 面板 **0.3.0** 支持过程评估师多选模型：选 N 个模型并行启动 N 个独立 Agent，评估同一份冻结证据，再由主控分析整合。使用与验证见[多模型评估](docs/validation/2026-11-29-parallel-evaluation.md)。
> 2026-12-01：模型配置面板 **0.3.1** 默认折叠，日常只显示项目默认模型和一个可选备用；角色覆盖、额外备用、评估师与目录状态收进高级设置，全局并发限额单独配置。草稿冲突时需确认后才丢弃并重读。实现见[团队模型配置](docs/implementation/model-pool-panel.md)。

> 2026-11-29：Host **0.2.2** / 面板 **0.2.4** 新增按「渠道标识＋完整模型 ID」共享的请求并发上限；列表仍为 240px 独立滚动。入口与验证见[模型请求并发](docs/validation/2026-11-29-model-concurrency.md)。

> 2026-11-29：Host 0.2.1 / 面板 0.2.2 修复新会话模型为空、首次下拉选项缺失、角色英文显示和授权入口说明，见[首次选模修复](docs/validation/2026-11-29-model-options.md)。

> 2026-11-29：0.2.1 已将团队模型配置独立于工程初始化，支持默认模型、角色覆盖、有序备用、实际选模预览及后续任务即时生效。验证见[模型配置修复记录](docs/validation/2026-11-29-model-config.md)。0.1.3 的 R1–R5 修复保留，历史见[整体修复](docs/validation/2026-11-29-overall-fixes.md)。

本系统由主 Agent 拆分和组织 Android 工作包，以当前获准模型执行，由过程评估师分析成员方法和主控拆分、输入、路由及资源决定。显式选模时每模型独立评估，主控汇总全部报告；未选时保留默认单评估师流程。角色充分细分与单次任务范围分别控制；版本更新只供后续新工作包，在途尝试保留原包。

[跨会话上下文](docs/WORKING-CONTEXT.md)记录当前状态；[实施决定](docs/implementation/decisions.md)区分用户已确认方向、首期工程取舍和验证边界。实施前的完整设计入口保存在[设计历史](docs/history/README-v0.9-before-implementation.md)，原[首期边界设计](docs/design/first-release-boundaries.md)供追溯，不作为已运行证明。

## 当前实现

- [角色目录](bundle/roles/catalog.json)：39 个细分角色，覆盖需求规则/流程/AC、设计/原型、架构、Android 页面/状态/网络/持久化/平台/整合、必要后端/后台、QA、三审、裁决和评估。新项目默认一角色一份 v0003 技能和冻结执行契约，v0001 原件保留；[角色说明](docs/implementation/roles.md)及[哈希清单](bundle/roles/skills-v0001.lock.json)列出来源与校验。旧版本冻结内容未改，新版本与工程升级见[方法基线](docs/implementation/method-baselines.md)。
- [持久控制器](bundle/lib/controller.mjs)：粒度门、精确读写域、独立验收，以及文件、共享缓存、设备资源分别隔离。父 AC 聚合、BUG 预算仍为可信 Host 核心 API，未开放模型工具。运行终态、报告状态和独立验收分别记录。
- [评估队列](bundle/lib/queue.mjs)：按 task/attempt/策略/证据修订去重；入队冻结报告、验收、事件截止位置和证据引用，消费核验快照哈希。启动失败没有子会话时带明确 gap 评估。旧队列只返回可证明的历史摘要。顺序消费、租约 fencing、先落盘后确认、恢复和有界重试保持。
- [并行评估](bundle/runtime/parallel-evaluation.mjs)：`evaluatorRouteIds` 指定 N 个模型，创建独立会话与同一冻结输入；明确供应商失败且原执行已停止时，最多补选两个不同的授权池模型，保留原始失败和替换历史；无可用模型时保留不完整结果。主控 `android_evaluate` 有界等待，随后分析每份报告并 `android_evaluation_synthesize`；完整成功报告与整合结论齐备后才能 `android_propose_synthesized`。
- [结果交接](bundle/runtime/results.mjs)：主控使用 android_evaluations/android_candidates 按 root 分页或按 ID 读取；android_status 同步返回摘要。评估落账时原子登记通知，使用官方 Agent.inject 非唤醒注入提醒；通知失败保留待重试，结果始终可查询。
- [脱敏边界](bundle/lib/redaction.mjs)：会话投影、诊断、报告、检查输出和评估正文在持久化/模型输入边界净化。文件哈希、断言 ID、版本字节不改；被脱敏的检查输出不能证明 JSON 相等断言。
- [版本管理](bundle/lib/release.mjs)与[固定案例桥](bundle/runtime/validation.mjs)：不可变内容哈希、隔离 baseline/candidate/judge、多案例与重复次数完整覆盖。每次比较保留实际独立裁判及明确 acceptance；发布前复核报告、工件、工具证据与父版本 CAS。安装种子标为 baseline_only。
- [适配层](bundle/runtime/adapter.mjs)与[生命周期监听](bundle/index.mjs)：六组版本化 preset、真实 spawn 派发、Session 授权交叉校验、角色边界。Evaluator 按 root/版本恢复，回调 turn token 和事件窗口防止旧轮结算新租约。
- [检查执行器](bundle/runtime/commands.mjs)、[约束后端](bundle/runtime/process-containment.mjs)与[监管器](bundle/runtime/check-supervisor.py)：官方文件策略内追加单进程限制，启动前探测，私有 waitpid 停止证明；未知清理结果失败关闭。历史 PGID 结果不自动升级为全树证明。
- [团队模型配置](docs/implementation/model-pool-panel.md)：项目独立 `.android-models.json`，默认模型、角色覆盖、有序备用和 Host 实际选模预览。保存按独立版本 CAS，历史记录和活动任务不阻止保存，在途任务保持旧模型。
- [路由实现](bundle/runtime/routing.mjs)：派发前核验当前会话授权、状态和角色范围；按实际供应商失败在当前 root 内隔离渠道/模型；默认选模可以遍历已启用且授权的角色候选，主控用 android_models 自选路由，用 android_retry 为未执行工具的失败任务换模。显式派发不暗中换模型，固定对照不替换。旧优先级兼容，新项目跟随已授权会话；[旧模型策略](bundle/policy/model-pool.json)保留为历史快照，不再作为新项目默认模型目录。

当前查询、恢复与项目测试用法见[上下文与项目测试](docs/implementation/context-and-project-tests.md)。具体接口及证明语义见[核心与运行时 API](bundle/lib/API.md)。工具参数以当前 DSH 暴露 schema 为准，角色名不等于注册工具或额外权限。冻结 v0002 索引保留历史 `ask_user` 名称，当前官方名称为 `ask_user_question`；索引中的 `glob/grep` 只有宿主提供时才可用，本包提供内置 `android_search`，也可使用 `read/android_list`。

## 运行形态

[安装包](bundle/package.json)只新增 Android 专用 preset；[生成器](bundle/tooling/build-presets.mjs)不覆盖 Standard/Creator。Desktop 的本地 link 当前指向此 bundle，源码版本为 0.5.3（独立模型面板为 0.3.2），两者要求 DSH `>=0.3.0-rc.4 <0.4.0-0`。工具限制现在随 preset 作用域绑定与清理；切回 Standard/Creator 不再继承 Android 的角色限制。旧进程已有 agent mask 不会因修改源码而消失：本次应在当前任务结束后完整退出并重开 DSH，再打开原会话或建立新会话验证；只切换预设不足以清理旧实现的残留。

入口为“Android 主控”，调用 android_init 后直接使用已授权会话模型及面板配置，不再弹模型团确认。实际派发仍核验当前授权和精确路由，配置变化会拦截过期的派发。业务、默认单评估师和隔离对照共享最多两个子执行槽。显式选中的 N 个过程评估模型另有 N 个批次槽，并行启动；这批评估不占用业务槽，未知停止继续占槽并阻止下一批评估。模型请求另受用户设置的「渠道＋模型」上限约束，覆盖当前 Host 的主控、子角色及其他会话，满额排队。固定候选验证检查在初始化时冻结；普通项目检查由 android_tests 发现、android_test 直接执行。固定检查未配置不再阻止普通测试。配置说明见[配置生命周期](docs/implementation/project-setup.md)。角色方法、执行契约、路由和工具组在派发时固定；主控技能在安全检查点由新会话选择，在途版本不热切换。

普通项目测试使用官方 shell、当前 Session 文件策略和真实退出码，记录为工程证据；它不能替代候选验证的隔离证明。固定检查当前仅支持经探测的 macOS 单进程后端，需要系统 `/usr/bin/sandbox-exec` 和 `/usr/bin/python3`。完整 DSH 文件沙箱与进程限制合并到同一 Seatbelt profile；未知 wrapper、partial 或其他平台预执行拒绝。内核禁止派生子进程、网络、Mach 服务查询和信号，因此常规 Gradle、ADB 及 shell 构建流水线不在该后端能力内；需要独立开发并验证更强的 containment 后端。

审查与 Evaluator 没有任意 shell 或业务源码写工具；QA 写入允许 qaWriteRoots 登记的测试源集，以及有项目清单的子模块常规 test/integration_test/src/test 目录、docs/testing/cycles 与 reports 下的测试报告；仍须满足工作包精确写域，业务源码不因此开放。提示词与 writeScopes 本身不是系统权限隔离。检查未知时，即使运行结束或重启也保留资源；历史无证明记录无法还原共享根时会隔离整个 workspace。可信持久停止回执与自动恢复 CLI 尚未实现；不得直接编辑旧账本或用任意 JSON 冒充停止证明。可信 Host 必须先留存真实检查停止证明，再独立确认 actor 停止和资源可用后交接。没有模型侧强制释放入口。

候选不得自批，也不能修改模型授权、工具权限、验收门、修复上限或发布保护。缺少 acceptance 的旧观察仍拒绝验证，需要新候选/比较或显式工程迁移。

## 验证进度与边界

[预设修复记录](docs/validation/2026-11-29-preset-fix.md)区分当时整包测试、当前 Desktop 内置宿主服务测试与原会话未验证项。[上一轮修复](docs/validation/2026-11-28-fixes.md)及[约束验证](docs/validation/2026-11-27-containment.md)保留历史结果。[官方 provider 联测原始证据](docs/validation/2026-11-27-host-containment.json)覆盖真实文件拒写、scratch 可写、普通及 detached 派生拒绝和 waitpid 证明。两版共 78 个技能及 117 个本地链接静态校验通过。

历史 Desktop headless 机制冒烟见[第 2 轮](docs/validation/2026-11-26-smoke-run2-notes.md)及[第 3 轮](docs/validation/2026-11-26-smoke-run3-notes.md)，仅证明当时派发→执行→报告→评估落账链路。

尚未验证或未实现：Android 产品闭环与 GUI 验收、真实模型候选对照发布、多模型质量比较、当前挂载插件重载后的完整链路、支持任意进程树/设备环境的 containment。单进程约束不能证明独立协作的外部进程或设备已安全。失败比较观察尚无原地覆盖/重试入口。0.5.0 已接入并通过临时 APK 验证 Mobile MCP 与本机模拟器；真机尚未连接，用户业务 GUI 验收仍未执行。

## 开发检查

```sh
cd 融合/fused-android-team-dsh/bundle
node tooling/build-presets.mjs
node roles/validate.mjs
node --test test/*.test.mjs
```

修改预设后必须另外运行真实宿主门禁：设置 `DSH_PACKAGE_ROOT` 为已安装的 `@deepseek-ai/dsh` 包路径，执行 `node tooling/verify-host.mjs`（或 `npm run test:host`）。Desktop ASAR 使用应用的 Electron 可执行文件并设置 `ELECTRON_RUN_AS_NODE=1`。缺少宿主配置时该命令失败，不会将跳过算作通过。门禁加载实际生成的预设和所有子插件，验证隔离服务、创建/恢复绑定和 `/compact`，旧静态或模拟挂载测试不能替代它。

[机制冒烟输入](docs/validation/smoke-prompt.md)限定为隔离接口文档工作包，不能替代 Android 产品试点。生产部署、签名发布和商店提交不在首期范围。
