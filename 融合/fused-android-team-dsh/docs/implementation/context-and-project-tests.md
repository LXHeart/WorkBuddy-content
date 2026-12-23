# 上下文与普通项目测试（Host 0.5.0）

## 入口与恢复

`android_init` 每个会话初始化一次，返回固定主控方法、精简角色索引和持久任务摘要。执行前不再弹模型团确认；Session 授权、禁用路由、角色范围、模型配置竞态检查不变。

六组 Android preset 都显式挂载官方 `dsh-compaction-basic`、`dsh-compaction-tool-result-pruner` 和 `dsh-command-compact`。DSH Desktop 在 host 层禁用了这三项，必须由 preset 自己提供。自动压缩阈值为模型上下文的 35%，摘要上限 4096 tokens，保留近期 12,000 tokens，溢出重试上限一次。模型容量元数据和摘要模型仍须可用。另在请求估算达到 60,000 tokens 时先调用官方 pruner，提前削减大工具结果；达到 90,000 tokens 时使用官方配对安全压缩路径生成摘要，失败后退避，不直接编辑原始历史文件。

压缩组件和提前裁剪组件必须放入同一个 `cordis:group`，设置 `group:true` 和 `isolate:{compaction:true,toolResultPruner:true}`。服务提供者与消费者共享该私有 realm；preset scope 本身不隔离服务。0.4.0 将它们平铺时被官方 registry 拒绝，0.4.1 修复并增加真实 Loader 回归门禁。

压缩后依据持久任务继续：先读取 `android_status`，再用 `android_task({attemptId,view:"contract"|"report"})` 查看需要处理的项。不重复派发已完成任务，不将子任务 completed 当作独立验收通过。旧会话的宿主日志不由插件批量改写。已安装旧代码的进程需要重载后才能使用新增能力。

## 查询与证据预算

- `android_status` 默认 10 个任务摘要，最多 25 个；不重复附带模型目录、完整方法和证据。配置诊断使用 `details:true`。
- `android_task` 用一个 attempt ID 读取摘要、合同或分页报告。
- `android_wait` 最长等待 30 秒，后续调用传上次 `cursor`。只在业务任务/测试状态变化时返回差异，账本心跳不唤醒；没有活动业务时立即返回 `idle:true`，不再回传全部旧任务。
- `android_search({path,query,mode})` 在授权路径搜索字面文本或文件名，分页返回行号，跳过控制目录、依赖和构建产物；上限为 5,000 文件/命中、16 MiB 扫描，超限明确标记。
- `android_evidence` 默认只返回证据索引；明确 `view:"events"` 才返回至多 40 个事件、约 12 KB 事件体。使用 `nextStart` 翻页，null 表示读完；超过已知终点返回空页或裁到边界。
- 大观察正文留在账本中，评估输入只带观察索引；用 `observationIndex`、`offset` 获取正文。`view:"report"` 获取报告正文。评估师始终读取其冻结修订，不越过该修订取用后来的结果。
- 省略可选字段后再计算 JSON 哈希，防止 `undefined` 导致整个评估派发失败。

## 派发与报告

AC 支持稳定 ID 字符串或 `{id:"AC-01",text:"验收行为"}`。`resources` 仅表示独占资源 ID，普通源码、报告和测试文件应写入 scope；无需独占资源时填写空数组。scope 是字面路径，禁止把“不要修改配置”之类行为指令当成路径。

派发前验证角色写权限、输入是否被 forbid 完全覆盖，以及活动写域冲突；失败不创建工作包、不请求模型。`forbid` 同时禁止读写，只读输入通过省略 write 表达。工作包写清真正输入文件，成员直接读输入，避免从被禁止的项目根逐层试探。编辑失败后先回读相关行；同类错误最多尝试两次，然后换方法或给出具体阻塞。报告 `changedPaths` 可直接填写路径字符串，由宿主计算增删改及前后哈希。成功后不重新提交修改过的报告；最终回复保持简短，验收仍由独立角色完成。

## 普通项目测试

`android_tests({workdir:"cc_helper_app"})` 从指定目录的 pubspec、package.json 或 gradlew 发现检查。`android_test({workdir,checkId,target?,targets?,timeoutMs?})` 执行固定参数的 Flutter/Dart analyze、test，Gradle test/lint，或 npm test/lint/typecheck；Dart 测试可指定文件、目录或最多 100 个路径的 `targets` 数组，`target` 与 `targets` 互斥。默认超时 5 分钟，默认只等待 1 秒即返回 running 和运行 ID，原生任务继续在后台。`waitMs` 最多 30 秒；必须读取最终结果。新增 Flutter build-debug/device-test 和 Gradle gradle-build-debug；设备测试用法见 [设备说明](android-device-testing.md)。

主控、工程、QA 可以使用；其他角色不能执行。子任务须属于该项目的读写范围；QA 可写有项目清单的子模块常规测试目录，但仍受精确写域约束。工具使用现有 DSH `shell`、`shellEnv` 和 Session `sandboxPolicy`，不请求额外权限、不修改初始化时冻结的验证命令。

并行编辑完成后由主控统一运行项目检查。存在其他写者时返回 `deferred` 并持久登记请求，成员完成编辑、提交报告、结束运行；主控从 `android_status.deferredTests` 接手，不让两个持有写域的成员互等测试锁。已经运行或终止未知的测试继续保留互斥约束。开始运行前登记测试记录并排除冲突写入；结束后持久保存退出码、输出、项目清单哈希和通过状态。`android_test_result({id,view,offset?,limit?})` 默认返回摘要，`view:"failures"` 返回分页失败用例，`view:"output"` 返回完整日志的分页内容。Flutter/Dart 使用 JSON reporter，保留测试文件、用例名、错误和堆栈；原生捕获上限 16 MiB，必要时读取 Host 提供的完整 spill。输出脱敏后存为独立文件并校验哈希，账本只保留索引、计数和尾部摘要。截断、缺少 done 事件或 JSON 损坏会使 `testSummary.complete:false`，不能把已提取的部分失败当成全量。

主控可在工程/QA/审查任务中传 `testRunIds:[运行ID]`，授权成员读取同一主控已有结果；未授权成员或其他主控不能读取。旧版本运行记录没有失败索引时仍可用 `view:"output"` 查看留存内容；旧日志已丢弃的部分不能据此恢复。未能启动记为 `not_started`；普通非零退出记为失败；超时、取消或基础设施故障无法确认完整终止时记为 `unknown` 并保留隔离，不能伪造 PASS。宿主输出已被裁剪时会明确标记。

此通道提供工程测试证据。`android_check` 和候选比较继续使用原有冻结命令、单进程约束及独立停止证明；普通项目测试结果不会直接满足候选发布门禁。

## 评估失败处理

旧版可能在保存 packet 前预留评估槽，然后因 JSON 哈希异常失败。只有 `pending + reserved + 无 packetHash` 且不存在有效队列租约/当前活动批次时，才自动清理未启动占位。恢复按工作区检查，包含旧 root 的占位；旧失败记录和预算保留。运行中或 unknown 的 actor 不能据此释放。

后续队列只恢复占用槽所属的同一批次。遇到其他未确认 actor 返回 `blocked`，不会反复消耗无关任务重试预算。终止不明与预算耗尽都不应循环调用 evaluate，也不应通过 rollback 技能试图解锁；主控可继续无冲突业务工作。历史失败记录保留，不伪造已完成评估。

## Git 操作

主控 `android_git` 提供 status、diff、diff-staged、log 和 push，使用官方 shell 与当前 Session 策略，实际退出码与结果写入审计记录。push 要求用户已经授权该次推送，并明确给出现有远端名和分支；工具只生成普通单分支推送，不接受任意 shell、强推、删除或回退参数。子 Agent 不承担没有工具能力的 Git 工作包，主控负责执行并将结果纳入交接。


## 0.4.3：模型失败和工程诊断

- `android_models({roleId})` 返回当前角色的授权候选和已隔离原因；主控可直接选 routeId，不请求模型团确认。
- `android_retry({attemptId,routeId?})` 在真实供应商错误且零工具/零改动、停止与资源释放已证实时，沿用原合同和技能新建尝试。最多三次，不能用新 task ID 当作清零业务预算的方法。部分执行先检查工件再派发续接。
- 失败记忆按当前 root 与精确渠道/模型持久保存；压缩和重载不会重试坏模型，新的 root 重新观察。模型池授权、禁用和角色范围仍每次核验。
- 并行评估最多两次不同模型替换，保存 requestedRoute/history，不能把不完整的模型结果视为完整评估或晋升候选。
- `testRunIds` 也可显式授权工程角色读取同一主控的失败日志，以便直接修复。

精确语义与验证边界见[第三轮复盘](../validation/2026-11-30-round3.md)。

`android_test_control` 支持 inspect/cancel：取消仅作用于本工具持有的任务，历史 unknown 可读匹配项目 cwd 的进程快照。进程快照不是停止证明，不通过重启、改路径或广域 pkill 清锁。

## 0.5.1 跨 root 遗留测试占用

当前 root 的空任务列表不代表全项目空闲。先看 `android_status.workspaceTestBlockers`；活动跨 root 锁可由同工程主控 `android_test_control(operation="inspect")` 诊断，返回实际 owner/parent，不能读取其他 root 的原始输出或取消其活句柄。旧执行没有内存句柄时，回旧会话 cancel、反复运行、重启和等待都不能清锁。

可信操作者可使用 `bundle/tooling/recover-project-test.mjs --workspace <项目> --id <旧运行> --reason <明确修复授权及理由>` 只读检查。仅当工具确认符合窄范围历史 Flutter 测试条件，才携带返回的 `--expected-hash` 和 `--apply` 应用运维恢复。它会复核原会话、日志、进程现场和账本 revision，备份原运行，保留 `passed=false`，写成 `interrupted` 及独立审计记录。此操作不伪造进程树停止证明，不用于设备或固定对照资源。未通过检查就保持原锁并处理具体阻塞，不手工删账本。
