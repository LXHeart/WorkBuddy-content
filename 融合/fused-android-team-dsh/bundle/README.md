# 0.5.3 运行时更新

> 2026-12-21：Host **0.5.3** 适配 DSH 0.3.x：角色工具限制改经根注册表 `tools.getAll()`，模型目录改读 `modelController.catalog()`，`engines.dsh` 收窄为 `>=0.3.0-rc.4 <0.4.0-0`。只放宽版本范围时真实宿主门禁有 18 项失败，必须同时移植。见[适配验证](../docs/validation/2026-12-21-dsh-0.3-port.md)。

> 2026-12-01：Host **0.5.2** 增加低风险页面/状态快速工程集成通道，成功的 Host 项目测试跳过逐包 Evaluator 等待；失败和 strict 路径保留，最终独立验收不变。详细条件见[方法基线](../docs/implementation/method-baselines.md#低风险快速集成)。

> 2026-11-30：Host **0.5.1** 修复跨会话测试锁不可见、不可诊断的问题，新增受限 Host 运维恢复工具；本次遗留占用已恢复，旧测试仍为中断未通过。见[第五轮修复](../docs/validation/2026-11-30-round5.md)。

Android 主控/工程/QA 新增 android_device、android_mobile、android_test_control；android_device_result 支持授权证据读取。复用本机 SDK 与 Mobile MCP，支持本地模拟器和已授权 USB/已配对 Wi-Fi Android 手机。完整使用说明见 ../docs/implementation/android-device-testing.md。长工程测试默认后台运行，必须查询结果后交报告。

# Android 专责开发团队

0.4.3 新增实际模型失败隔离、`android_models`、`android_retry` 和评估师有界替换；失败记忆跨压缩/重载保留，主控可直接选择授权池替代模型，无须用户再确认。只在确认原 actor 停止后换模；业务部分执行不能盲目重放。详见[第三轮复盘](../docs/validation/2026-11-30-round3.md)。

0.4.2 修复初始化服务访问与跨旧会话的未启动评估占位，派发前校验角色和读写域。等待改为 cursor 差异回传，新增 `android_search`、主控 `android_git`、目录/多文件测试、完整测试日志与失败索引、QA 的 `testRunIds` 结果授权。并行写任务完成后由主控接手 deferred 检查。详见[本轮复盘](../docs/validation/2026-11-30-round2.md)与[操作说明](../docs/implementation/context-and-project-tests.md)。

0.4.1 修复压缩服务隔离声明，解除 0.4.0 引入的新建会话失败。压缩引擎、结果裁剪和 `/compact` 同属每个 preset 的私有 Cordis group；`npm run test:host` 必须使用真实宿主完成加载验证。详见[预设回归修复](../docs/validation/2026-11-30-preset-regression.md)。

保留 0.4.0 的优化：取消执行前模型团确认，常用状态改为精简分页；`android_task` 读取单项合同/报告，`android_wait` 等待进度，`android_evidence` 通过游标按需取证。`android_tests` / `android_test` 使用原生 shell 执行项目检查。详见[会话复盘与验证](../docs/validation/2026-11-30-session-optimization.md)。

0.3.0 支持过程评估师多选模型：选 N 个模型并行启动 N 个独立 Agent，由主控整合报告再决定是否提出方法候选。详见[多模型评估验证](../docs/validation/2026-11-29-parallel-evaluation.md)。

0.2.0 将模型配置迁到独立 `.android-models.json`，支持默认模型、角色覆盖、有序备用与实际选模预览；保存供后续任务使用，无需重启，在途和历史记录保留。升级插件代码仍需在业务空闲时重载一次。详见上级 docs/validation/2026-11-29-model-config.md。

0.1.3 在 0.1.2 基础上修复证据脱敏、无子会话启动失败评估、评估修订冻结、结果交接和派发字段不一致。已补回归反例，证据见上级 docs/validation/2026-11-29-overall-fixes.md。

0.1.2 修复了 Android 预设切换到 Standard/Creator 后遗留角色工具限制的问题。限制现属于 preset 作用域，切换和卸载随宿主作用域生效；全工具守卫继续检查角色和文件授权。已加载旧版的 Desktop 需在当前任务结束后完整退出并重开，仅切换预设不会清除旧 agent mask。恢复原会话时沿用已持久化的当前预设。

官方提问工具名为 `ask_user_question`。冻结 v0002 能力索引中的 `ask_user` 保持原件；`glob/grep` 是可选的宿主继承工具，本包没有挂载搜索插件，缺少时使用内置 `android_search`，必要时使用 `read/android_list`。实际可调用名称以当前 schema 为准。

在新会话选择“Android 主控”，调用 android_init 初始化当前工作区并加载本 root 固定版本的主控技能。不再要求模型团确认，直接使用当前授权和配置；所有启动前的授权校验仍保留。主控使用 android_dispatch 登记并派发细工作包，39 个角色按职责复用六组工具 preset。新项目默认 v0003 方法基线；现有 active、root 和 attempt 的旧哈希保留，升级使用 tooling/upgrade-baseline.mjs 的 plan/apply。

工作包必须给出冻结输入/输出、AC、依赖、精确读写域、必要作者自测、专业整合负责人和接缝断言。普通页面/状态按有用边界组成少量任务；只有 Host 校验通过的低风险小改动才使用 fast 并进入 integration_ready，详见 v0003 执行契约。成员通过 android_report 提交报告；正常运行结束不代表报告完整或独立验收通过。

业务、默认单 Evaluator 活跃轮次和候选对照共享两个持久子槽；空闲 Evaluator 不占槽，未知停止保留槽。配置非空 evaluatorRouteIds 时，所选 N 个模型各用独立评估槽和新会话并行检查相同冻结证据，主控等待并分析整合全部报告。每次业务执行尝试进入持久队列，批次间仍顺序消费。未配置所选评估模型时，同一 root 保留长期单 Evaluator 流程。只有出现候选才启动固定案例的独立隔离对照；候选不能修改权限、模型授权、验收门、修复上限或发布保护。发布要求精确哈希、可信工具证据和父版本 CAS；后续任务选择新版本，在途任务继续原包。

项目可在 .android-team.json 中配置初始化时冻结的检查 ID、命令、固定验证案例与 qaWriteRoots；旧 routing 兼容读取，新偏好通过面板独立保存。tooling/doctor.mjs 只读诊断；freeze-cases.mjs 必须使用 android_status({details:true}).environmentExport 导出的实际 DSH 环境，不能用外部 Node 环境替代。首次空配置可显式升级，暖冷初始化均拒绝未授权漂移。普通项目检查无需提前冻结：使用 `android_tests({workdir:"cc_helper_app"})` 发现 Flutter/Dart/Gradle/npm 检查，再用 `android_test` 执行；真实退出码与分页输出可用于工程证据。该通道不提供固定候选验证的进程树证明。固定检查当前仅支持经启动前探测的 macOS 单进程后端，并同时要求完整 DSH 文件效果沙箱；需要系统 `/usr/bin/sandbox-exec` 与 `/usr/bin/python3`。内核禁止派生子进程、网络、Mach 服务查询和进程信号，因此常规 Gradle、ADB、shell 构建流水线不在该后端能力内。缺少能力即拒绝启动，不降级为普通进程组清理。

检查启动前持久登记租约，独立监管器通过私有通道提供 waitpid 停止证明。取消、超时或宿主断联均等待真实停止；无法确认时保留文件、共享缓存和设备资源隔离，运行结束或恢复不会自动释放。具体契约与历史记录边界见 [API](lib/API.md)。没有完整独立证据时验证门拒绝发布。初始角色包标为 baseline_only，不表示已经做完 Android 产品验收。

模型偏好可配置；派发前始终核验当前会话授权。无匹配可按策略回退当前授权会话，显式 routeId 不替换，已禁用或角色排除的路由不绕过。没有多模型效果比较结论。0.5.0 已接入带设备租约和证据文件的 Mobile MCP 桥并完成临时 APK 本机验证；独立产品验收与固定候选 GUI verifier 仍须区分，不能凭安装 MCP 或操作回执宣称业务通过。

安装包只新增独立 Android preset，不覆盖已有 Standard/Creator。安装和注册成功不等于实际行为验证通过；当前活体检查结果在上级团队文档中记录。

本包没有安装脚本或第三方运行依赖。构建预设使用 `node tooling/build-presets.mjs`，机制测试使用 `node --test test/*.test.mjs`。核心导出及状态约定见 [API](lib/API.md)。

父 AC 聚合、BUG 修复预算、成员续跑与强制资源交接没有模型侧入口；相关核心 API 只供可信 Host 集成。android_reconcile 对账实际终态与证据，不能冒充恢复执行。只读状态分页返回摘要，完整证据按需用 android_evidence 读取。

0.1.3 新增主控工具 `android_evaluations({key?,offset?,limit?})`、`android_candidates({id?,offset?,limit?})`；状态提供同样的分页摘要，当前 root 只能读取自己派发尝试关联的结果和候选。候选必须在 `android_evaluation_report` 之前提交，报告会关闭租约。评估结果原子登记通知，通过宿主 Agent.inject 注入当前主控上下文，不自动唤醒空闲模型；取消可能丢弃已注入提醒，持久查询始终有效。初始化、对账和下次评估会重试未注入通知。

派发不再接受 `kind/meta/coverage/parentId/bugId/fixAttemptId`；Host 分配 leaf/meta，聚合和 BUG 仍是可信 Host 核心 API。历史评估输入缺少快照时明确标记 legacy-summary，不使用后来报告/验收冒充旧版本。不从证据缺失推断 actor 停止。

脱敏是针对已识别敏感字段、认证头和日志格式的过滤，不能识别任意未标注秘密。历史账本和原宿主会话日志不批量改写；模型读取使用标记的脱敏投影，原哈希继续指向原记录。受保护的策略、路径标识、源码工件和不可变技能不经过通用对象脱敏。


0.2.2 新增按精确 provider/model 共享的模型请求并发调度，通过官方 `llm/stream` 接口覆盖主控、成员、Evaluator 和辅助请求。限额由 `storageDomain` 持久化，由人类在模型面板使用「保存并发上限」修改；范围是同一 Host，跨项目共享，外部进程不计入。空值不限，满额排队，取消清理后释放，工具执行不占名额。业务和固定对照仍受两个子槽约束；0.3.0 显式多模型评估采用独立批次槽。实现和验证见[并发记录](../docs/validation/2026-11-29-model-concurrency.md)。

0.4.0 操作约定：AC 可用 `{id:"AC-01",text:"可观察的验收行为"}`；resources 只放真实独占资源 ID，普通文件工作用空数组；scope 均为字面路径。changedPaths 可直接填写路径字符串，Host 计算增删改与哈希。编辑失败先回读；同类错误两次后换策略。后台评估 blocked/unknown 不循环轮询，也不通过 rollback 释放资源。未启动的旧评估占位可自动回收，未知运行者仍须真实停止证据。
