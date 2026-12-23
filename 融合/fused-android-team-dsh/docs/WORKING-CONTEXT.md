# 当前状态：0.5.3 DSH 0.3.0 适配（2026-12-21）

桌面应用自动升级到 DSH 0.3.0-rc.4 后，Host 0.5.2 与模型面板 0.3.1 声明的 `engines.dsh` 为 `>=0.2.2-rc.5 <0.3.0-0`，两个本地 bundle 被宿主整包跳过，新建会话报 `agent-preset/not-found: Unknown agent preset: fused-android-lead-v0001`。0.5.3 / 面板 0.3.2 把范围收窄为 `>=0.3.0-rc.4 <0.4.0-0` 并完成宿主接口移植。npm 全局 CLI 的 0.2.2-rc.5 不再在覆盖范围内，目前只有 `desktop` profile 链接这两个 bundle。

改动的宿主接口有三处，均由真实宿主测试约束：

1. 角色工具限制改经根注册表 `tools.getAll()` 读取可见工具再 `restrict({deny})`，0.3 已移除原来的 `tools.definitions()`；PTC 入口 `run_code` 不能出现在限制名单里。根注册表尚未选中时记录告警，并在 `tools/change` 时重试，不让宿主自身的注册失败。
2. 面板与 Host 的模型目录改读 `modelController.catalog()`；新增真实宿主契约用例并纳入门禁。
3. 测试夹具按官方 `dsh-base` 的顺序挂载 `dsh-tool-registry-native`；压缩夹具提供 `sessionProjections` 和 `agent.session.requestHeader()`。

只放宽版本范围而不移植时，真实宿主门禁有 18 项失败，版本范围不是完整修复。压缩服务隔离声明、预设生成器、冻结的 roles/skills/policy 和 `cordis.patch.yml` 均未改动。

证据、数字与边界见[适配验证](validation/2026-12-21-dsh-0.3-port.md)。桌面 profile 的默认预设已恢复为 `fused-android-lead-v0001`，需在空闲时完整退出并重开 DSH，再新建 Android 主控会话，并打开一个升级前的旧会话确认。重开前，桌面 GUI 行为、真实派发和旧会话在桌面列表中的恢复均未验证；本轮未启动任何服务、容器或业务项目测试，也未提交。

---

# 当前状态：0.5.2 低风险快速集成与队列恢复（2026-12-01）

在 0.5.1 基础上，v0003 Android 页面/状态细分现在支持显式低风险 Fast 集成：Host 验证小范围变更、完整报告与成功项目测试后记为 `integration_ready`，避免正常小任务逐包等待 Evaluator；失败、异常、strict 和证据不足仍保留评估。该状态不等于独立验收，最终 QA、父 AC 和接缝验收不变。使用条件见[方法基线](implementation/method-baselines.md#低风险快速集成)。

复测期间另外修复两个队列边界：重启时先修复已持久记录、但确认步骤中断的并行评估批次；遇到 `needs_attention` 批次时返回实际阻塞摘要，避免因无可执行队列项误报 `empty`。证据与本轮门禁结果见[0.5.2 验证记录](validation/2026-12-01-fast-integration.md)。

修改限定在本 Android DSH 插件包。v0001/v0002 冻结哈希仍分别为 `0220baee...6316d523` 与 `cd610012...1deba`；v0003 manifest 为 `41e21d7b...bd7bcb`。Desktop 插件 link 指向源码 bundle；未重启当前 DSH 进程、未更改任何 Android 业务项目、账本或模型偏好。静态包校验、Node 全量测试与 Desktop 宿主门禁的当前结果以验证记录为准；插件行为只有在 DSH 重载后的真实 Android 业务试点中才能确认。

---

# 当前状态：0.5.1 跨会话测试占用恢复（2026-11-30）

复盘 session-da9eeb0d-07c0-4848-af7f-3d1003fbb1d6。旧 run fb2d3ba0 的所有者实际属于 session-8e8d60c1，不是主控误猜的 session-73a914e8。已按用户修复授权经可信维护工具核验、备份并运维释放：旧结果仍为 interrupted / passed=false，不生成历史停止证明。运行中的 DSH 读取持久账本即可继续，插件新提示重载后可用。

修复 status 全工程阻塞摘要和同工程主控跨 root inspect，保留日志读取与取消的所有权限制；遗留无句柄不再建议回旧会话 cancel。Desktop 实际 analyze 和原被阻塞的定向测试已通过（1 例，完整 reporter）。没有修改业务代码或补写业务验收结论。详见[第五轮修复](validation/2026-11-30-round5.md)。

最终验证：专项 48/48，全量 410/410，Desktop 91/91，均零失败、零跳过。97 冻结文件不变。

以下为历史记录；旧 unknown 未处理的说明已由本轮有据运维恢复取代。

---

# 当前状态：0.5.0 第四轮会话与设备测试（2026-11-30）

复盘 session-8e8d60c1-0b05-41d6-8a3b-f1a468cfb625 及 19 个子会话。0.4.3 换模已实证成功；本轮解决长测试受单次调用中断、重复原始证据读取、祖先目录检索和授权报告读取，接入 DSH 自有 Mobile MCP 设备桥。详见 [第四轮复盘](validation/2026-11-30-round4.md) 与 [设备测试说明](implementation/android-device-testing.md)。

源码改动前备份 `/tmp/android-dsh-round4-review/before/bundle`，原会话只读解压分析在同级目录。冻结 skills/roles/policy 不改；Desktop link 仍指向本 bundle，未重启用户 DSH、未修改业务项目和原会话。设备桥使用 DSH 官方 shell 和当前 Session 策略，非 Codex MCP 转接。

长测试默认后台运行，结果以完整 reporter 和真实退出码为准。历史 unknown 无停止凭据不能自动清锁。模拟器真实测试使用独立临时 APK；真实手机尚未连接，不能声称实机或业务应用验收通过。设备互斥是持久 serial 租约，写操作状态未知时不自动释放。

最终全量 405/405、Desktop 宿主门禁 87/87，零失败、零跳过。真实模拟器点击闭环和 65 秒后台执行已通过；临时 APK 已卸载、本轮模拟器已关闭。证据见 [verification.json](validation/2026-11-30-round4/verification.json)。

下面内容为历史记录，测试数字不能替代本轮验证。

---

# 当前状态：0.4.3 模型失败换模（2026-11-30）

对象 `session-73a914e8-c3bd-4975-bdee-ca7239985e4d`，初次 80 个子会话（28 个业务、52 个评估），运行中追加的 4 个评估也已补读，共 84 个。授权池内自行换模已经由用户明确授权。实际渠道/模型失败按 root 持久隔离；主控用 android_models 查看候选，零工具失败用 android_retry 沿用原任务/技能；部分执行先检查再派发续接。评估师最多两次替换，保留原始失败/实际路由/独立报告，不替换固定对照。

当前代码已升 0.4.3，Desktop 安装 link 指向 bundle；未重启 DSH、未修改业务项目/原会话/用户模型配置。97 个冻结文件保持。全量 391/391、真实 Desktop 门禁 74/74，零失败、零跳过。证据见[本轮复盘](validation/2026-11-30-round3.md)和 verification.json，不能使用下方历史统计。临时备份与私有会话分析在 `/tmp/android-dsh-round3-review`。

---

# 当前状态：0.4.2 新会话复盘优化（2026-11-30）

对象为 `session-660c79b6-7593-4b30-9f49-5a69cd89f031` 和其 14 个子会话。当前行为以[本轮记录](validation/2026-11-30-round2.md)及[工具用法](implementation/context-and-project-tests.md)为准。修复初始化 Cordis 服务访问、跨旧 root 的未启动评估占位恢复、角色/读写域派发预检；等待返回差异并提前裁剪上下文。新增有界搜索、主控 Git 操作、JSON 测试失败索引与完整日志文件、目录/多文件测试、QA 的 testRunIds 授权。并行写者互斥时将检查持久登记为 deferred，主控在写者结束后接手。

Desktop 已安装 link 指向源码 bundle，Host 为 0.4.2，独立面板仍为 0.3.0。未重启用户应用、未改业务账本/源码及原始会话，97 个冻结文件不变。真实 Desktop 专项 30/30、Host 加载门禁 32/32、全量回归 379/379 已通过，均零失败、零跳过；最终证据见本轮 verification.json。真实 Flutter 故障用例和临时 Git 推送均已执行；不代表用户业务项目通过验收或当前桌面进程已经热更新。

本轮前备份 `/tmp/android-dsh-round2-review/before/bundle`，会话只读解压与分析在 `/tmp/android-dsh-round2-review`。日志 `docs/validation/2026-11-30-round2/`。继续修改后需要重跑相应专项与 Host 门禁，不能拿旧统计替代当前结果。

---

# 当前状态：0.4.1 预设加载修复（2026-11-30）

0.4.0 新增压缩服务时遗漏 Cordis service realm，真实新建会话报 `Preset services require isolate realms: compaction, toolResultPruner`。0.4.1 将压缩、裁剪及 `/compact` 放入同一个隔离 group，生成器与实际安装 bundle 已同步。复现、验证和边界见[本次修复](validation/2026-11-30-preset-regression.md)。后续改预设必须执行 `tooling/verify-host.mjs`，不能只用模拟挂载测试。

原会话 `session-4ae2a6c4-403a-458c-ace4-909eba58bc1f` 的压缩日志、项目登记和 projection cache 均在；2,346 条事件通过 Desktop 原生恢复及修复后预设绑定检查。没有修改原日志或业务账本。桌面 CUA 因 macOS ScreenCaptureKit `-3811` 无法连接，未重启用户应用，也未声称原会话已在 UI 重新显示；仍需空闲后完整退出并重开 DSH。真实供应商的历史摘要尚未验证。

以下是历史记录；历史通过数不能替代本次真实加载测试。

# 过程评估师多模型（2026-11-29）

2026-11-30 当前 Host **0.4.0**，面板仍为 **0.3.0**。已复盘 session-4ae2a6c4-403a-458c-ace4-909eba58bc1f 的主会话及 23 个子会话，修复执行前确认、精简状态/证据游标、缺失的 preset 压缩、评估 JSON 投影/幽灵槽与项目测试入口。当前行为以 [本次复盘](validation/2026-11-30-session-optimization.md) 和运行时工具 schema 为准；下方为历史版本记录。冻结 v0001/v0002 保持原哈希，运行时补充明确覆盖旧的流程限制。本次完整包 364/364、Desktop 服务 19/19、最终上下文专项 3/3 通过；97 个冻结文件哈希一致。Desktop 安装仍 link 到 bundle；未替用户重启 DSH，也未篡改原会话或业务账本。


Host / UI **0.3.0**：用户要求选择 N 个模型就并行派出 N 个评估 Agent，最后由主 Agent 分析整合。已新增 evaluatorRouteIds 多选配置、独立批次槽、同一冻结证据、逐成员绑定/实际模型与停止核验、重启和租约恢复、主控有界等待与整合/候选工具。默认空选择保留原单 Evaluator；显式选 1 个也使用新流程。每批新建独立会话，跨批顺序处理。

多模型评估不占业务两个子槽，所选 N 模型各有一槽；所有调用继续受现有 provider/model 请求限额约束。未确认停止不释放；失败模型不自动替换；不完整结果可整合说明，但不得创建方法更新候选。主控保存综合结论后再创建候选，独立验证和 CAS 发布保持。

证据入口：[实现与验证](validation/2026-11-29-parallel-evaluation.md)。未修改冻结技能/角色/policy，未重启真实 Desktop、未改业务配置或调用真实模型。两个已安装 Desktop link 直接指向此源码；空闲后完整退出重开一次加载。通知是非唤醒注入，当前轮主控以 android_evaluate 等待；中断后需同一 root 续跑整合。

---

# 模型请求并发（2026-11-29）

Host 0.2.2 / UI 0.2.4：用户确认限额为某渠道的某个模型，并要求检查实现。本轮已实现独立人类命令 `concurrency-save`、每个模型旁「并发上限」和底部「保存并发上限」。留空不限，1–1000 为正整数；配置由官方 storageDomain 持久化，所有项目共用，并非 `.android-models.json` 的路由字段。

运行时通过官方 `llm/stream` 按精确 provider/model 排队，覆盖当前 Host 普通、prepared 及辅助调用，主控和子角色共用名额；已有的两个子执行槽保持不变。FIFO、排队取消、流清理后释放、未知清理占用、降低上限自然排空、热重挂计数保留和 CAS 均有测试。外部进程/应用不计入，不跨 provider 别名自动合并，也不按角色数量占用请求名额。

验证与限制见[本轮记录](validation/2026-11-29-model-concurrency.md)。未重启用户 DSH、未改真实限额/授权/业务配置，也未发送真实供应商请求；Desktop 本地 link 直接指向源码，业务空闲后完整退出重开一次加载新代码。以后保存限额立即供后续请求使用。

---

# 大列表独立滚动（2026-11-29）

面板 0.2.3 / Host 0.2.1：模型和角色列表各 240px 独立滚动，7/7 交互回归及 32 模型/38 角色真实浏览器滚轮与保存验证通过。渠道请求并发没有配置入口，DSH 子智能体总上限不等同渠道共享限额；本轮仅核对说明，未新增限流调度。详见[滚动与并发核对](validation/2026-11-29-panel-scroll.md)。

---

# 首次选模修复（2026-11-29）

Host 0.2.1 / UI 0.2.2 已修复空白新会话读取当前模型、授权候选直接选用、中文角色及授权提示。当前源码由 Desktop link 安装，代码升级需重载一次。模型偏好保存继续即时供后续派发使用。原始复现、Host 契约、回归及验证边界见[本轮记录](validation/2026-11-29-model-options.md)。未修改用户授权清单或业务项目模型偏好；冻结目录与技能完整性校验通过。

---

# 0.2.0 模型配置重构（2026-11-29）

用户已授权“按建议来，并修复所有问题”。本轮范围是 Android 团队模型配置：独立 `.android-models.json`、角色默认/覆盖/备用、同步候选不落盘、Host 选模预览、后续任务热读、启动前回退与竞态防护、Evaluator 模型更新、保存即确认。首次读兼容旧 routing，工程 setup 和历史账本不迁移，冻结技能和 policy 原件保留。

入口见 [本轮验证](validation/2026-11-29-model-config.md)、[模型配置设计](implementation/model-pool-panel.md)。整包测试与 React 交互均在临时项目运行。Desktop 与 panel link 指向本地源码；没有主动重启应用或修改业务项目配置。升级代码需在空闲时重载一次，升级后的模型偏好保存无需重启。真实模型质量、Android GUI 和真实业务验收不在本轮证明范围。

---

以下为前轮上下文，保留用于追溯：

# Android DSH 当前工作上下文

> 更新：2026-11-29（Asia/Shanghai）。用户在整体审查后要求“直接帮我修吧”。当前源码 **0.1.3**，修复范围为审查 R1–R5。事实入口：[修复与验证](validation/2026-11-29-overall-fixes.md)，[原始审查](validation/2026-11-29-overall-review.md)。

- R1：共享脱敏覆盖 JSON/转义/数组/日志/认证头/错误、报告、检查和评估；历史账本按脱敏投影读取。新证据先净化再计算哈希，检查输出改动标记 outputRedacted；JSON 相等断言失败关闭。身份、断言 ID、工件哈希与不可变技能字节保留。
- R2：未建立子会话的启动失败也能由 Evaluator 分析，返回持久错误及明确 gap；不因会话缺失释放 actor/检查/资源租约。
- R3：入队时保存带哈希的输入描述，固定报告/验收/任务/截止位置与证据 hash+revision；后续新证据不污染旧修订。legacy-summary 明示旧队列缺少历史字段，不伪造快照。
- R4：新增主控 android_evaluations/android_candidates 分页与详情查询，status 有摘要；以 sourceAttemptId/root 授权。结果与提醒原子落账，官方 Agent.inject 非唤醒注入，失败保留待重试，稳定 ID 检查已消费及待消费消息。候选先 propose 后 report；验证/发布复核归属。
- R5：kind/meta/coverage/parentId/bugId/fixAttemptId 从派发 schema 移除；运行时在调用供应商、预约槽位和建任务前明确拒绝。核心聚合/BUG API 保留为可信 Host 能力。

新模块为 bundle/lib/redaction.mjs、bundle/lib/evaluation-input.mjs、bundle/runtime/results.mjs；原 adapter 保留生命周期控制。冻结 v0001/v0002、preset YAML、模型池面板未改。备份位置、源码差异和精确验证次数见本轮证据目录 before.json / integrity.json / summary.json。

Desktop 安装 link 已复核指向当前 bundle。运行中的应用没有被重启，真实会话未重载验证；应在业务空闲后完整退出并重开。不要改业务账本或 profile 以冒充恢复。测试使用临时项目、合成宿主会话、真实受限命令及官方服务；真实模型、Android GUI/产品验收、Gradle/ADB 后端、资源恢复 CLI 仍未完成。

继续工作时先读根 README 和本轮修复报告；原审查记录及反例脚本是 **0.1.2 历史证据**，不能原样作为当前通过测试。跨会话读取必须使用同一 root，新的独立 root 不会获得旧 root 的记录权限。通知 injected 只表示宿主接收，不等于模型已阅读；持久查询是恢复依据。

---

以下保留 0.1.2 及更早上下文供追溯：

# Android DSH 当前工作上下文

> 更新：2026-11-29（Asia/Shanghai）。用户要求整体审查并根治预设切换缺陷，限制并发 3、最多两个子 agent。本轮遵守该上限。当前入口：[0.1.2 预设修复与审查记录](validation/2026-11-29-preset-fix.md)。

当前 0.1.2 保留 v0001/v0002 冻结正文、catalog、policy 和锁清单。实际权限已从 agent allow 改为 preset 作用域全局工具 deny + 全工具 guard，修复空白会话切换预设时 agent/created 不重发导致的限制残留；同步处理迟到和嵌套工具注册。主控使用官方 ask_user_question。验收在单一事务中核验独立 verifier、目标冻结绑定、报告完整性、检查停止、最新 attempt 与幂等重放。文件/检查/设备租约分别记录，未知停止不释放。

本轮还修复模型池错误 detail 丢失、启用路由空角色被理解为全角色、全角色状态把限定路由误报不可用，并减少状态查询重复扫描。Node 整包 289/289、Desktop Electron + ASAR 实际宿主定向 14/14，均无跳过；旧 scope 在相同生命周期测试中 9 项失败，修复后 11/11 通过。两版 78 技能与 117 本地链接静态校验通过。

Desktop link 直接指向源码 bundle。当前进程尚未重启，原 session-e737bcdd-4a3f-4605-9677-b9c472c8e556 恢复状态未验证；屏幕控制初始化失败，本地 API 返回 401。下一步应在业务空闲后完整退出并重开 DSH，再确认原会话的标准预设工具或新建会话往返切换。不要修改旧会话记录或把 isolated host 测试写成活体会话已恢复。

运行时业务、Evaluator 活跃轮次与隔离比较共享两个持久子槽；预留在异步前完成，重启未知占用仍需真实会话对账。只读状态不写盘，分页避免返回技能正文和完整证据。配置新增 schema、doctor、DSH 环境导出、freeze-cases 与显式空配置升级；模型策略可配置，QA 可登记 Android 测试源集。已有项目的方法升级走可信 plan/apply，已有 root/attempt/Evaluator 固定包不改变。

尚未实现或验证：真实 Gradle/ADB 进程树隔离、GUI collector/verifier、自动可信资源恢复 CLI、模型侧 BUG/聚合工具、执行 continuation、真实模型对照发布、多模型效果比较、桌面插件重载后端到端试点。本轮修改源码；bundle 是 link 安装源，未主动重载 profile、未改业务项目账本、未调用真实模型或设备。

继续工作时先读根 README、当前修复记录与 method-baselines/project-setup。不得以历史191/191或本轮机制绿灯宣称Android产品验收通过。未修改原版档案、其他团队、ZCode安装及旧验证记录。

---

以下保留上一轮上下文供追溯：

# Android DSH 适配工作上下文

> 更新：2026-11-27（Asia/Shanghai）。本次续接 session-89ce2a60-6956-4425-828d-425ab1c5a901，收尾固定检查的单进程约束、监管器停止证明与持久资源隔离，补齐 stderr 污染 JSON 断言修复。事实入口见[本轮验证记录](validation/2026-11-27-containment.md)；此前的 119/119 优化属于[上一阶段](validation/2026-11-27-optimization.md)，不能替代本轮验证。

## 用户授权与方向

用户先前已授权“那你开始完整的搭建吧”及“你继续帮我优化这个技能团”。本次给出上次会话 ID 并说“继续”，恢复其未完成目标。权限为 danger-full-access、approval=never；不请求审批。修改限定本 Android DSH 团队，不改原 Android 团、冻结角色、原版档案、ZCode 安装、其他团队或运行 profile。

既定方向：首版只做 Android；主控统一派发；子 Agent 充分细分；模型选择质量优先；每个业务尝试同时评估成员与主控；一个长期 Evaluator；先审过程结果，有候选才固定案例复现；验证后供后续新任务选择，在途任务固定原版本。

## 保留的既有实现

- 39 个细分角色、六组权限 preset、一角色一份 v0001 原生技能、冻结执行契约及哈希清单，见[角色说明](implementation/roles.md)。本轮未改冻结正文。
- [核心 API](../bundle/lib/API.md)：Controller、PersistentQueue、ReleaseManager、JSONStore，覆盖粒度、读写域、父 AC 接缝、BUG 预算、事务恢复、租约 fencing 和不可变/CAS 发布。
- [运行时](../bundle/runtime/adapter.mjs)、[专用工具](../bundle/scope.mjs)及[生命周期](../bundle/index.mjs)：DSH Service 派发、角色边界、证据、主控版本固定与长期 Evaluator。
- [候选桥](../bundle/runtime/validation.mjs)：独立 baseline/candidate/judge，多案例独立裁判、明确 acceptance、发布前工件与证据重验。
- 上阶段 Evaluator 多 root/版本会话复用、turn token、回调 fencing、事件窗口和冷恢复修复保持不变。

## 本轮已实现

1. [固定检查](../bundle/runtime/commands.mjs)启动前登记持久检查租约，包括能力探测；独立检查的 writableRoots 纳入共享写域冲突控制。
2. [约束后端](../bundle/runtime/process-containment.mjs)仅接受完整官方 inline Seatbelt wrapper，把限制追加到原文件策略内，避免真实 macOS 拒绝嵌套 sandbox-exec。探测与目标使用同一策略；普通/detached 创建均被内核拒绝，记录 composition 与策略哈希。
3. [Python 监管器](../bundle/runtime/check-supervisor.py)唯一持有 waitpid 回收权，私有 fd 3 返回停止证明，叶子不能访问。Node 只通过 stdin 管道取消；宿主断联 EOF 触发清理。修复 fd 0 默认 close-on-exec 导致的 EBADF。
4. 缺失/损坏证明、异常监管器退出、管道错误与无法确认回收均失败关闭。finishRun、resourcesSafe、recover 和超时不能自动释放未知检查；终态尝试需单独可信交接。
5. 历史进程组 true/false 或其他无证明检查均保留原证据并按 unknown/cleanup_failed 隔离；无法恢复旧共享根则保守隔离整个 workspace。已关联新版 checkRuns 或完整可信单进程/未启动证明不会误迁移。
6. 保留 combined output，并在同一 80000 字符预算内分别留存 stdout/stderr；JSON 断言优先解析 stdout，无该字段的旧结果回退 output。Electron-as-Node 显式保留环境标记；捕获协议身份纳入冻结环境。上次原生失败的 stderr 发布链回归已在本次 Node 整包通过。

## 验证与未完成边界

- [最终 Node 整包](validation/2026-11-27-containment-stream-final-node-tests.log) 191/191，通过；fail/cancelled/skipped 均为 0、exit 0，Node v22.22.3 / libuv 1.51.0，约 166 秒。定向 48/48、core + lease 59/59、整包 173/173 与 188/188 均为此前阶段结果。准确边界见[本轮验证记录](validation/2026-11-27-containment.md)。
- [当前 Electron 定向回归](validation/2026-11-27-containment-stream-final-electron-tests.log) 44/44，通过；fail/cancelled/skipped 均为 0、exit 0，约 90 秒。覆盖 runtime-validation 16 条与 supervisor 28 条，包含 stderr 诊断下的完整比较发布链及真实 EOF 回收。
- [官方 provider 联测](validation/2026-11-27-host-containment.json)通过：安装 0.2.2-rc.5，Electron 44.7.0 / Node v24.21.0 / libuv 1.52.1。真实文件拒写、scratch 可写、普通及 detached 派生拒绝、waitpid 停止证明均成立。使用全新本地 provider 实例，不代表当前挂载插件已重载。
- preset 7 条隔离条目重建前后字节一致；39 个角色与冻结资源哈希、86 个本地链接静态校验通过。
- 2026-11-26 Desktop headless 机制冒烟是历史证据，见[第 3 轮](validation/2026-11-26-smoke-run3-notes.md)及[第 2 轮](validation/2026-11-26-smoke-run2-notes.md)。本轮未重跑真实模型、comparison 业务试点或 Android GUI。

## 运行与升级限制

- 当前单进程后端需要 macOS 系统 sandbox-exec 与 python3；禁止派生、联网、Mach 服务查询和信号。常规 Gradle、ADB、shell 构建流水线不能在该后端运行。其他平台或未知 wrapper 启动前拒绝，不能降级为 PGID 清理。
- 这不是任意全树/设备/VM 隔离，也不能证明独立协作外部进程已停。资源可用性仍需可信 Host 独立确认。
- 历史无证明检查可能阻止整个 workspace 写入；先用实际停止证据 endCheck，再走显式安全交接。没有模型侧强制释放入口，不可修改旧状态冒充证明。
- 失败比较观察保持不可覆盖；没有 acceptance 的旧观察需要新候选/比较或显式工程迁移。
- 真实 Android 产品闭环、mobile MCP、独立 QA/裁决、模型候选真实对照与多模型质量比较仍未执行；本轮未探测或改动设备环境。

## 安装与下次续接

2026-11-26 已安装 @local/fused-android-team-dsh 0.1.0 到 desktop，当时返回 applied、无 warnings。本轮不重装、不改 profile、不宣称模块缓存已刷新。使用更新代码前重新加载插件或重启 DSH，再建立新会话检查 Android 主控入口。

本轮固定检查隔离与 stderr/JSON 收尾已完成：最终 Node 191/191、当前 Electron 44/44、冻结资源与链接静态校验通过，独立只读审查无新增阻断项。完成状态仅覆盖本轮工程范围，持续目标在最终读回后结清。后续工作从“运行与升级限制”中尚未验证的产品试点、真实模型或设备闭环选择；不将本轮结果当作已重载插件或 Android 业务验收证明。不要修改旧会话数据或将阶段日志当作当前版本结果。
