# Android DSH 0.1.3：整体审查 R1–R5 修复

日期：2026-11-29，Asia/Shanghai。用户在整体审查后授权“直接帮我修吧”。本轮修复审查中已复现的五类缺陷；原始审查、0.1.2 探针与日志保留为历史证据。

## 已修复行为

| 问题 | 当前行为 | 主要代码与回归 |
| --- | --- | --- |
| R1 JSON 敏感字段泄漏 | 结构化 JSON/数组/转义文本、认证头、普通及截断日志净化；报告、错误、检查和评估结果在入账前净化；历史读取使用显式脱敏投影 | `lib/redaction.mjs`、`runtime/evidence.mjs`、`commands.mjs`；`redaction.test.mjs`、真实受限命令回归、验证桥回归 |
| R2 无子会话的启动失败耗尽评估重试 | 使用持久终态/诊断/冻结证据生成输入，无法读取会话时附 gap，Evaluator 仍可处理；未知 actor/资源保持隔离 | `runtime/adapter.mjs`；启动失败→环境归因→结果落账→未知槽仍保留 |
| R3 旧修订混入新证据 | 入队保存带哈希的快照描述，固定报告/验收/任务/事件截止位置与证据引用；按 hash/revision 重建，不读取最新报告 | `lib/evaluation-input.mjs`、`controller.mjs`；新报告/证据/验收与后续会话事件隔离、冷恢复、快照篡改拒绝 |
| R4 主控无法发现评估结果与新候选 | 新增按 root 授权的 `android_evaluations` / `android_candidates`，分页和 ID 详情，status 返回摘要；落账原子登记通知，非唤醒注入主控上下文 | `runtime/results.mjs`、`scope.mjs`、`queue.mjs`；记录后未 ack、冷恢复、跨 root 拒绝、通知失败重试及去重 |
| R5 schema 暗示支持的字段被丢弃 | 从模型派发 schema 移除 kind/meta/coverage/parentId/bugId/fixAttemptId，运行时在 provider/slot/task 副作用前拒绝 | `runtime/input-schemas.mjs`、`adapter.mjs`；逐字段反例、零供应商调用/槽位/任务 |

修复同时保持以下边界：

- JSON 过滤不会重写验收断言名、changedPaths 工件哈希、租约/队列标识和不可变角色字节。输出被过滤的检查带 `outputRedacted:true`，JSON 相等断言全部失败关闭，包括“期望值刚好是 [REDACTED]”的反例；退出码和真实停止证据保留。
- 新证据先净化后算哈希。历史账本不就地改写；模型投影带 `redactedProjection:true`，其中 hash 仍指向原始存储记录，不能把投影文本当作原字节重新验 hash。过滤只覆盖已识别模式，不能识别任意未标注秘密；不批量清理上游 DSH 原会话日志或源码。
- 旧队列没有历史快照时返回 `legacy-summary`，只使用当时保存的状态摘要及按修订限定的证据，明确报告/验收/错误/截止位置缺失，不用当前值补成历史事实。
- Evaluator 的证据查询仅限当前活动租约的 attempt 与冻结 cutoff。输入变化、租约 fence、会话归属和重新授权仍独立核验。会话缺失不会证明进程停止。
- 结果持久查询按 `sourceAttemptId → parentSessionId` 归属；候选验证、发布也校验源尝试归属。相同候选字节从另一源尝试重提会拒绝，避免返还他人的候选。候选仍须先 propose 再 evaluation_report；报告提交关闭租约。
- 通知使用已核对官方 DSH 类型和实现的 `Agent.inject(UserMessage)`，source 为 `fused-android-evaluation`；只把结果 key 注入下一步上下文，不自动唤醒空闲模型。稳定 message ID 检查已消费事件及待消费 inbox；初始化、对账、评估入口会重试 pending 通知。`injected` 仅表示 API 接收，取消/关闭可丢弃宿主上下文，持久查询仍有效；不承诺模型恰好消费一次。

## 验证

最终结果与命令见 [summary.json](2026-11-29-overall-fixes-evidence/summary.json)。

| 验证层 | 结果 | 证据 |
| --- | --- | --- |
| 最终 Node 整包，官方宿主测试启用 | **303/303 PASS**，fail/cancelled/skipped 均 0，exit 0，147.777 秒；Node 24.14.1 | [full-suite.log](2026-11-29-overall-fixes-evidence/full-suite.log) |
| Desktop Electron 内置宿主与定向回归 | **46/46 PASS**，fail/cancelled/skipped 均 0，exit 0，137.892 秒；Electron 44.7.0 / Node 24.21.0 | [desktop-runtime.log](2026-11-29-overall-fixes-evidence/desktop-runtime.log) |
| 最终适配器/真实检查验证桥定向 | **45/45 PASS**，exit 0 | [final-adapter-regression.log](2026-11-29-overall-fixes-evidence/final-adapter-regression.log) |
| 冻结资产与链接 | 两版各 39 角色，共 78 技能、117 本地链接通过；91 个 manifest 覆盖资产/清单无差异 | [static-validation.json](2026-11-29-overall-fixes-evidence/static-validation.json)、[integrity.json](2026-11-29-overall-fixes-evidence/integrity.json) |
| 语法与安装包 | 19 个新增/变动 MJS 语法通过；npm pack dry-run 成功，0.1.3 含新增模块 | [syntax-checks.json](2026-11-29-overall-fixes-evidence/syntax-checks.json)、[package-dry-run.json](2026-11-29-overall-fixes-evidence/package-dry-run.json) |

[逐问题回归覆盖](2026-11-29-overall-fixes-evidence/regressions.json)记录 R1–R5 的反例与边界。相比审查时 289 项，最终新增 14 项；既有回归随契约变动更新，未跳过原失败场景。

测试使用真实插件模块与临时账本；生命周期和失败供应商会话为合成夹具。工程检查用例实际运行 macOS Seatbelt / Python waitpid 受限进程；官方宿主服务用例实际加载已安装 DSH registry/scopes/guards/preset。Desktop 可执行文件以 Electron-as-Node 运行，未启动业务 profile、调用真实模型或设备。

过程记录保留：首轮整包唯一失败是冻结能力索引旧断言未包含两个新增查询工具；已更新为“冻结索引 + 显式主控扩展”核对，未改冻结索引原件。首次 Desktop 命令误把 ASAR 根当宿主包根，两个宿主测试文件导入失败；`desktop-path-attempt.log` 保留该失败，随后改用 `app.asar/dsh/node_modules/@deepseek-ai/dsh`。以最终日志和退出码为结论，不把中间阶段日志计为通过。

## 安装、备份与使用

源码版本从 0.1.2 调整为 0.1.3。Desktop 的 `~/.dsh/profiles/desktop/node_modules/@local/fused-android-team-dsh` 已复核为指向本仓库 `bundle` 的 symlink。当前进程没有被重启，不能据此断言活体会话已加载；在业务空闲后完整退出并重开 DSH，再进入同一 root 会话或初始化新项目。新独立 root 不会获得旧 root 的结果权限。

修复前完整备份路径和文件哈希位于 [before.json](2026-11-29-overall-fixes-evidence/before.json)。[integrity.json](2026-11-29-overall-fixes-evidence/integrity.json) 与 [source-hashes.json](2026-11-29-overall-fixes-evidence/source-hashes.json) 记录最终差异和复验快照。冻结 v0001/v0002、原版档案、preset YAML、模型池面板、其他团队、ZCode 安装与业务账本未作修改。该团队原本整体为 Git 未跟踪目录，因此以修复前备份和逐文件哈希记录本轮差异，没有以 Git diff 冒充完整基线。

## 仍需独立实施的范围

常规 Gradle/ADB 及设备进程树后端、GUI collector/verifier、可信资源恢复 CLI、模型侧父任务/BUG 流程、失败比较重试、真实模型候选发布与 Android 产品闭环没有被本轮五项修复替代。现有单进程执行器继续拒绝 fork/网络/Mach，不宣称已具备完整 Android 构建和设备验收能力。性能归档和更大规模 adapter 拆分仍按原审查建议独立规划。
