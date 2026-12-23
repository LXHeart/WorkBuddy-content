# 2026-11-28 二次复核与优化实施方案

评审对象：`fused-android-team-dsh` 当前工作区，以及 [原优化建议](2026-11-28-review.md)。本次按主理人 + 两个子 agent、总并发 3 完成审查。交付为复核结论、分批实施方案和最小复现；`bundle/` 80 个文件复核前后哈希一致。

## 1. 结论

建议保留现有角色细分、工作包冻结、队列 fencing、版本 CAS、可信停止证明等核心设计，先补齐权限和业务验收入口，再打通配置、升级及 Android 实际开发流程。

原建议多数问题成立，但不宜按原文直接修改。最需要纠正的是：终态不能无条件释放写域；权限修复不能只改一个静态 deny 列表；基线配置文件不能独自解决旧项目升级；路由默认回退不能绕过显式选择或角色要求；候选文案格式检查不能替代固定案例验证。

本次新增了原报告没有覆盖的实质问题：不完整的独立 QA 可以给目标签 PASS，旧 attempt 的迟到失败会污染最新任务状态，删除/重命名不能完成报告与验收，迟到工具和递归搜索会穿过权限边界，以及空配置首次初始化后缺少迁移入口。

应把“能稳定完成一个 Android 切片”作为下一阶段结果。当前单进程检查不能运行常规 Gradle/ADB，实际运行时也没有接入 GUI 证据验证器；只完善技能自我演进，仍不能得到 Android 开发闭环。

## 2. 本次证据与验证边界

| 验证 | 结果 | 证明范围 |
|---|---|---|
| 隔离副本整包测试 | 191/191，fail/skipped/cancelled=0，exit 0，约 187.74 秒 | 当前 Node v22.23.2 下现有测试通过 |
| 角色校验 | 39 角色、39 技能、86 链接，冻结哈希匹配 | 内容与包结构一致 |
| preset 重建 | 与源文件字节相同，SHA-256 `c6090d621b6ae059b765fd8e4082452ae9a269e54fd204472915378eb4a5e8ee` | 生成器与提交内容一致 |
| 官方服务隔离探针 | 权限、scope 继承和 dispose 问题复现 | DSH 0.2.2-rc.5 / Cordis 4.1.0 的真实服务行为 |
| Controller / Adapter 最小探针 | 租约、验收、报告、配置、状态体积等问题复现 | 真实核心代码；部分宿主身份和派发使用替身 |

宿主探针使用本机 CLI 的官方服务，并核对其 Cordis、ToolsService、dsh-scope 编译入口与桌面 `app.asar` 字节相同；不是桌面当前挂载 profile 的端到端模型冒烟。搜索探针使用真实路径守卫和实际 `rg`，没有将假 registry 当成最终工具权限。

本轮没有重载活体插件、调用真实模型或执行 Android GUI/产品验收。历史日志继续作为历史证据，不能用本次测试结果替换其时间与验证范围。首次在仅复制 `bundle/` 的临时副本运行角色校验，因缺少外围 `docs/implementation/roles.md` 失败；随后在原项目执行只读校验通过，前者是复核夹具不完整。

证据入口：[验证汇总](2026-11-28-recheck/verification-summary.json)、[整包测试日志](2026-11-28-recheck/baseline-tests.log)、[宿主实现元数据](2026-11-28-recheck/host-metadata.json)、[Controller 复现](2026-11-28-recheck/controller-probes.json)、[Adapter 复现](2026-11-28-recheck/runtime-review-probes.json)。这些通过结果与以下缺陷同时成立，说明现有覆盖不完整。

## 3. 优先修正的行为

### A. 权限要在真实 agent 作用域生效

定位：`bundle/scope.mjs:33–51,57–61`；`bundle/tooling/build-presets.mjs:11`。证据：[工具清单探针](2026-11-28-recheck/host-probe.log)、[搜索与卸载探针](2026-11-28-recheck/host-guards-lifecycle.log)、[allow 作用域探针](2026-11-28-recheck/host-allow-scope.log)。

实测结果：

- lead 可见 `write/edit`，`write(src/file.txt)` 的 guard 允许。
- lead preset 挂了 `ask_user`，最终 agent 却看不到它；现有测试还将 deny 它写成正确断言。
- scope 初始化后新增全局 `late_shell`，agent 可见且 guard 允许，说明静态 deny 快照不能覆盖新工具。
- `read:['src/']`、`forbid:['src/private/']` 时，直接 read 被拒，但从 `src` 搜索可以返回禁止子树内容。
- lead 从 `.dsh` 搜索可读取内部控制账本，`android_list` 也能列出内部状态目录。

建议实施：建立一份角色能力矩阵，统一生成工具显示限制与调用守卫。所有工具调用先按角色检查，未知工具默认拒绝；lead/review/evaluator 拒绝源码写入；`ask_user` 只给主控；`android_*` 保留身份、所有权与状态检查。

不能直接在 preset 层换成 `restrict({allow:[...]})`：实测会连该 preset 自己注册的 `android_status` 一起对其子 agent 隐藏，且把它加入 allow 会报 unknown global tool。可在 preset 已绑定后的 agent scope 安装 allow，再以全工具 guard 兜底；同 agent scope 的自行注册工具也需 guard 约束。落地时必须用真实 scope 契约测试验证。

搜索需要逐文件授权，或拒绝覆盖禁止子树的宽泛搜索；仅检查搜索根不够。`android_list` 应复用保护路径与结果过滤。`apply_patch` 首期明确拒绝；若以后开放，必须解析整段补丁涉及的新增、更新、删除、移动源和目标路径，不能套用单 `file_path` 的守卫。

验收：六组 preset 的实际 agent 工具清单与调用结果逐组核验；加入迟到全局工具、同 agent 新工具、禁止子树、`.dsh`、工作区外、符号链接及多文件补丁反例。允许项也要验证，避免修完后主控无法读取或澄清。

### B. 独立验收必须核验验收者本身的完整性

定位：`bundle/runtime/adapter.mjs:304–310`；`bundle/lib/controller.mjs:394–417`。

已复现：verifier 的报告有 `unfinished:['GUI was not observed']`，且仍有一个未停止检查，`AndroidRuntime.accept` 仍将目标标为 `passed`。当前只校验验收者运行 completed、报告 received、角色与目标关联；检查停止门只作用于被验目标。

修法：在同一受锁事务中核验目标与 verifier 的身份、目标绑定、冻结报告/证据版本、verifier 未完成项、检查清理及断言，再落目标验收。对通过结论，缺证或未完成必须保留 pending/blocked。适用的关键偏差也应进入决定，不以数组存在等同完整。不要只在 adapter 先读后验，留下竞态窗口。

同时修正两个已复现问题：

- 旧 attempt 的 `failed/blocked/pending` 只能追加历史，不能覆盖最新 attempt 对应的 task 当前状态。当前 latest 检查只在 passed 分支，旧失败能把新通过任务改回 failed。
- 相同目标、verifier、报告/证据哈希与决定必须幂等。本次相同验收重复两次，队列从 6 增到 8；每次增加修订会导致重复评估。

验收：未完成 verifier、未停检查、错误目标、旧证据、旧 attempt 迟到、重复请求、验收期间状态变化均覆盖；正常独立验收仍通过。

### C. 拆开租约状态，保留停止证明要求

定位：`bundle/lib/controller.mjs:185,201–204,214–227,254–261,347,448`。

已复现：带 `resources:['avd:pixel']` 的工作包结束后，另一个不申请设备但写同文件的任务也收到 `WRITE_CONFLICT`。资源隔离缺少产品恢复入口，导致常态工作流无法继续。

原建议“清空 writeDomains”或按 `!terminal || pendingChecks > 0` 判活跃不应采用。已复现 `finishRun(error) → endCheck(stopped:true)` 后 pending=0，但原操作者与资源交接仍未确认；该判据会提前解除写保护。`writeDomains` 也是历史授权记录，不应通过清空历史表示释放。

建议分别记录：执行者写租约、检查及共享缓存租约、命名设备/资源租约。正常完成且具备相应停止证据时只释放已证明安全的租约；未知检查、异常操作者和设备待交接分别保持隔离。历史状态按可证明信息迁移，信息不足保持隔离。

可信 Host 恢复入口应有 inspect、dry-run 和受控提交，绑定 workspace、attempt/check、状态 revision、操作者和真实停止证据。不要提供接受任意 JSON/布尔值的解锁器，更不能向模型开放强制释放。

恢复工具还需要可靠证据来源：当前监管器晚到的停止回执可能因私有管道已关闭而无法保存。自动恢复应先补持久运行身份与停止回执；其他恢复依据必须能由可信 Host 核验。超时或 PID 消失不等同全流程停止证明。

验收：正常文件交接、AVD 仍占用但无关文件可执行、共享构建目录冲突、迟到停止回执、崩溃/恢复、未知历史租约、证据过期与重复恢复均验证。

### D. 文件变更协议支持真实重构

定位：`bundle/lib/controller.mjs:80–97,369–373`；`bundle/runtime/adapter.mjs:297–300`。

已复现：删除文件后，报告旧 hash 得到 `ARTIFACT_MISMATCH`，报告 null hash 得到 `INVALID_REPORT`，省略删除又在验收时得到 `ARTIFACT_MISMATCH`。重命名包含同样的删除端问题。

建议版本化支持 `{operation:add|modify|delete, beforeHash, afterHash}`。删除校验冻结基线存在、beforeHash 匹配、当前不存在；新增/修改校验当前字节；重命名先用删除 + 新增表达即可。完整 diff 仍须与报告逐项一致。文件操作通道若继续禁止删除，应明确能力边界，不能只修报告后宣称已经能执行删除。

### E. 卸载是一个完整的关闭流程

定位：`bundle/index.mjs:26–31`；`bundle/runtime/adapter.mjs:251–252,336–339,378–387,417–424`。

官方 Cordis dispose 后，原监听没有清掉 runtime，也没有停止 heartbeat，原建议 P0-2 成立。

使用 effect disposer，并增加 closing/disposed 状态；追踪和清理重试 timeout、heartbeat、可取消 activation，阻止 settle/重试回调在关闭后重新 pump。等待 pending 必须有界；超时只代表关闭未完成，不可冒充检查已停止。资源账本与未完成恢复信息应保留。仅将原代码替换成 `Promise.allSettled(pending)` 仍可能无限等待或在关闭后重启评估。

## 4. 可用性、版本与产品闭环

### 配置应能生成、校验和迁移

原建议 P1-4 应扩展到完整配置生命周期。当前未配置便 `android_init` 会冻结空 commands/cases；实测随后同进程再次初始化静默复用旧 runtime，冷启动则拒绝修改 commands。用户按提示补好配置，也无法正常启用检查。

建议：

1. 增加配置 schema、示例与 doctor；区分未配置、仅派发可用、固定检查可用、候选验证可用、GUI 可用，不静默将空配置视作全部就绪。
2. 生成器负责内容哈希，环境描述必须从实际 DSH 检查执行环境导出。本机普通 Node 与 DSH Electron 的 runtime/libuv 不同，直接在任意 Node 下运行 freeze-cases 会再次产生不匹配。
3. 增加显式配置迁移：无活跃工作、恢复状态明确、保留旧 policy/hash、预览差异、CAS 提交并可恢复；热/冷路径对配置漂移给出一致诊断。
4. `android_dispatch.task`、`report`、`candidate` 也应有共享结构化 schema。当前 `additionalProperties:true` 不能教模型准确构造 contracts、scope、seams 等字段；光补 `.android-team.json` 不够。

### 模型池从机器快照转为可配置策略

原 P0-4 的可移植性问题成立：已授权当前路由只要不在三条 magpie 快照中就被拒绝。但这不意味着任意其他机器一定失败，也不应直接选择授权列表第一项。

建议优先保留显式 routeId 的严格语义；未请求具体路由时按配置质量偏好、角色要求与当前授权交集选择。是否允许回落到当前会话模型作为明确策略，降级要记录原因、实际路由和未验证能力。普通任务、Evaluator、固定对照应共享路由校验；固定对照绝不能中途换路由。

`android_init/status` 输出授权路由、策略匹配、拒绝原因与可用路径。`boundaries.multiModel` 应基于本会话可用路由，而非静态池条目数。静态校验器 `roles/validate.mjs:104–114` 对三条作者路由的写死断言也必须改成通用 schema 校验。

### v0002 需要完整迁移，不止一个 baseline.json

保留 v0001 冻结内容和历史发布，新增可版本化 baseline manifest、生成器、校验器及对应资源。

当前硬编码还包括 `groupPreset()`、prompt 内 `execution-v0001.md` 键、catalog/lock 验证及 materialize；只替换构造器中的版本号不能完成升级。旧 workspace 已有 active release 时不会重新 bootstrap，因而必须提供可信工程升级路径，在安全点 CAS 更新后续选择，保留旧 root/attempt 的固定 hash。不要为了更新基线绕过 ReleaseManager 的不可变保护。

v0002 修正 Evaluator 的 `android_evaluation_report`、工具职责索引及已接线能力。39 个专业角色可保留；共用执行约束维护一处，角色正文集中说明自身决策、输入输出与具体方法。候选校验采用真实 frontmatter 解析、非空身份/描述、资源引用和控制面边界检查；不把“必须保留全部旧标题/字数超过阈值”作为质量证明，仍以行为案例验证方法变化。

### 业务闭环工具按需要接线

将聚合任务登记与执行任务分开，提供父 AC + 接缝收口；将 BUG-ID、fix-attempt、提交与独立回归接到主控可调用的受控入口；资源恢复留在可信 Host。`registerAttempt/bindChild` 等内部辅助 API 不必全部暴露。

`verifyResume` 未接线时只承诺“历史结果对账”，不承诺恢复执行。若支持继续执行，先校验实际 release/preset 哈希和准确事件边界，再开放 continuation。

无需增加更多角色或让所有角色常驻。保留按风险和依赖启动的小工作包，工具返回明确的缺字段/依赖阻塞原因，减少无效派发。

### 并发要统一计数

本次审查遵守了总并发 3、最多两个子 agent。插件当前不是同一上限：实测可启动 8 个未结束子任务，`Controller.maxActive` 默认 8，Evaluator 和独立 comparison controller 又不在同一计数器内。

若插件运行也沿用总并发 3，应在根运行时集中管理两个子执行槽，业务成员、Evaluator、baseline/candidate/judge 统一申请；等待工具、尚未收齐结果的实例仍占槽。长期 Evaluator 保留 session 身份，不必空闲时永久占执行槽。主控 + 两个业务子任务时先排队评估；主控 + 一个业务任务 + 一个活跃 Evaluator 时不再新派。仅把某个 Controller 的 maxActive 改成 2 不足以实现总限额。

### Android 构建与 GUI 属于必要产品能力

定位：`bundle/runtime/commands.mjs:28–87`、`bundle/runtime/adapter.mjs:81–82,221`、`bundle/runtime/validation.mjs:252–279`。

当前单进程后端的限制是明确设计，不能为跑 Gradle 而直接移除隔离。应另做可信构建执行后端，覆盖进程树、构建缓存、网络策略、取消/超时/崩溃和停止证明；仍向成员暴露固定检查 ID。

GUI 方面，Adapter 构造 ValidationBridge 时没有传 `verifyGuiEvidence`，也没有真实 GUI collector。这是尚未接入，不能仅靠配置 mobile MCP 就宣称 Android 固定案例可验收。需要受设备租约保护的动作、截图/读图事件采集、证据认证和交接。

QA 写路径也应由项目配置确定：实测明确授予 `app/src/test/Case.kt` 后，仍被当前只认 `test/`、`tests/`、`.android-test-output/` 的正则拒绝。应支持已登记的 Android 测试源集及夹具目录，同时继续拒绝业务源码。

## 5. 性能优化要减少读写与上下文复制

已复现 3 次 `getState()` 使 revision 从 14 变为 17，触发 12 次 fsync；锁票与状态各有文件及目录 fsync。增加 `read()` 时若仍走原 `_acquire()`，只减少状态写盘，锁票成本还在。可评估基于原子 rename 的完整快照读取，把迁移/恢复明确留在事务中，并验证并发一致性与路径安全。

`android_status` 除了 evidence，还返回每个 attempt 的完整 `release.files`、队列输入、comparison manifest 等。合成 8 个 attempt、追加一个 180 KB 证据项后，返回达到 311,509 bytes。应建立白名单摘要 DTO，默认分页，仅包含 id、状态、角色、版本 hash、资源与检查摘要、证据计数及最后修订；完整证据和技能按需读取。不能只删一个 evidence 字段就认为已解决。

重复验收幂等化也会减少评估工作。相同快照的重复 reconcile 已由证据内容哈希去重；不应把它误报为无限入队。正常 settle 后首次 reconcile 可能因 evidence kind 不同额外评估一次，可再统一身份。

路径/哈希统一放在稳定性修复之后。当前 `hash()` 与 `digest()` 的兼容转换是显式的；直接替换会改变既有 commands、setup、evidence 的身份。引入格式版本，保留历史验证，避免重算历史哈希。

## 6. 对原建议的逐项处理

| 原编号 | 处理意见 |
|---|---|
| P0-1 | 采纳问题，扩大为真实 scope 工具矩阵 + 全工具 guard；原伪码不是完整修复。 |
| P0-2 | 采纳，扩展为有界关闭、取消、timeout/heartbeat 清理及晚到回调 fencing。 |
| P0-3 | 采纳问题，否决直接清空 writeDomains/仅按终态判租约的修法。 |
| P0-4 | 采纳可移植性问题；“换机必然失败”改为授权路由不匹配时失败；回退受明确策略约束。 |
| P1-1 | 按产品承诺接线聚合/BUG/恢复，内部 API 无需全部变成模型工具。 |
| P1-2 | 采纳，v0002 修 Evaluator 工具名；工具索引由能力矩阵维护。 |
| P1-3 | 采纳，但需同时覆盖生成器、资源键、preset、旧 workspace 与 active 指针迁移。 |
| P1-4 | 采纳，扩展 schema、doctor、真实 DSH 环境导出、空配置与热/冷迁移；现有测试有完整对照发布链，不能说全仓从未跑通，真实模型试点仍未验证。 |
| P1-5 | 修当前入口和 locale；历史记录保留历史事实，可加后继链接，不把旧验证记录改成当前结论。 |
| P1-6 | 采纳，先定义可信持久恢复证据，再做工具；任意 JSON/操作者字符串不是停止证明。 |
| P1-7 | 空描述和无效 YAML 可通过已复现；加强语义解析。候选仍需独立验证，不能说仅通过该函数就能发布污染后续任务。 |
| P2-1 | 采纳；注意锁票也有 fsync，只读 API 应测真实写盘次数和 revision。 |
| P2-2 | 采纳并提高可用性优先级；状态投影同时去除完整 release、队列输入和比较工件。 |
| P2-3 | “成员恒被拒”不准确；显式授权 path 可用。保持默认未授权根拒绝，重点修递归禁止子树泄漏。 |
| P2-4 | 当前未注册，属于未来条件性风险；只在 preset 开启仍可能绕过全局 deny 快照，显式拒绝或完整解析补丁。 |
| P2-5 | 延后并版本化，不直接替换历史哈希和路径语义。 |
| P2-6 | 采纳明确上界 `>=0.2.2-rc.5 <0.3.0-0`；应以宿主 includePrerelease 方式测试。 |
| P2-7 | 采纳运行产物/可提交证据分离；运行所需 tooling 必须打包，开发测试文件是否打包按用途决定；敏感证据保持严格权限，不机械把 0600 统一放宽。 |
| P2-8 | 采纳真实 scope/lifecycle 契约测试；现有 containment 有真实 OS 测试，不应概括为全部 mock。 |

另：`eventAt()` 在本机宿主同样被标记 deprecated，不能作为 `snapshotEvents()` 的推荐替代；改用受支持的异步查询或订阅维护的有界窗口。

## 7. 推荐实施顺序和完成条件

| 批次 | 主要改动 | 完成条件 |
|---|---|---|
| 1：权限和结果可信 | scope/生命周期、独立验收完整性与幂等、旧 attempt 状态隔离、租约分离与可信恢复、删除报告协议 | 本报告对应反例全部变成回归测试并通过；现有检查停止、路径、CAS、历史迁移保护不退化；真实官方服务作用域测试通过。 |
| 2：可配置、可升级、可持续运行 | 配置 schema/doctor/迁移、路由策略、v0002 工程升级、聚合/BUG 工具、状态摘要/只读、统一子执行槽 | 新项目与旧项目各完整走通一次；未配置时诊断明确；旧在途 hash 不变；相同验收不重复入队；若选总并发 3，任何业务/评估/对照组合均不超两个子槽。 |
| 3：Android 产品试点 | 构建后端、受租约保护的 GUI 通道与可信证据、Android QA 写域 | 一条小业务流程完成代码改动→真实构建→模拟器操作→独立 QA→缺陷修复回归→裁决；覆盖取消/恢复/设备交接。之后再验证真实候选对照发布。 |

第三批可以先形成最小后端可行性探针，与第二批无冲突部分并行；业务 PASS 仍依赖第一批的权限和验收修复。每批限定改动和测试，不再靠持续增加机制用例代替真实 Android 试点。

## 8. 复现材料

[复现目录说明](2026-11-28-recheck/README.md)给出脚本、环境及执行方式。归档只包含本次合成测试结果、脚本、源哈希和测试日志，没有复制历史模型思考或整套宿主源码。所有复现工作数据写临时目录；本轮新增材料不代表修复已落地。
