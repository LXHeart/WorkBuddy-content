# DSH 宿主适配独立审查

审查者：core-engineer；日期：2026-11-26。仅对 Host 适配器做只读检查，没有修改被审源码。本文记录发现时的代码行号；root 可继续修复，需用回归测试核对最终状态。

审查范围：[入口](/Users/LXH/claude/WorkBuddy-content/融合/fused-android-team-dsh/bundle/index.mjs)、[工具与职责边界](/Users/LXH/claude/WorkBuddy-content/融合/fused-android-team-dsh/bundle/scope.mjs)、[适配器](/Users/LXH/claude/WorkBuddy-content/融合/fused-android-team-dsh/bundle/runtime/adapter.mjs)、[证据投影](/Users/LXH/claude/WorkBuddy-content/融合/fused-android-team-dsh/bundle/runtime/evidence.mjs)、[冻结命令执行](/Users/LXH/claude/WorkBuddy-content/融合/fused-android-team-dsh/bundle/runtime/commands.mjs)、[preset 构建脚本](/Users/LXH/claude/WorkBuddy-content/融合/fused-android-team-dsh/bundle/tooling/build-presets.mjs)。新候选验证桥接由另一位成员独立实现，本次不对其签审。

## 已证实发现

### H-01 / P1：证据读取可越过 attempt 冻结窗口

位置：[适配器:123](/Users/LXH/claude/WorkBuddy-content/融合/fused-android-team-dsh/bundle/runtime/adapter.mjs#L123)，重点为发现时第 134 行。代码使用 `start ?? a.startSeq`、`end ?? a.endSeq`，直接用请求值替代登记边界。角色和 workspace/parent 校验并不能阻止读取同一 continuable Session 内其他工作包的早期或后期事件。

使用真实 `AndroidRuntime.prototype.evidence`、模拟只读 Session Service，登记窗口 `[10,20]`，源事件 seq 1 含 `OLD_ATTEMPT_SECRET`、seq 12 含本次工作包内容。默认调用仅返回 `[12]`；传 `{start:0,end:999}` 返回 `[1,12]`。命令退出码为 0，输出：

```json
{"registeredWindow":[10,20],"normalSeq":[12],"requestedWideSeq":[1,12]}
```

建议把请求范围限制在登记窗口内，越界拒绝或求交集；只有已绑定且校验过 lineage 的 child 可读。未结束 attempt 可使用可信当前 seq 作为临时上界，不能允许模型自行扩大上界。对于分页，应只改变当前授权窗口内的切片。

### H-02 / P1：Evaluator 租约过期后保留内存 lease，后续评估永久 busy

位置：[适配器:192](/Users/LXH/claude/WorkBuddy-content/融合/fused-android-team-dsh/bundle/runtime/adapter.mjs#L192)、[适配器:229](/Users/LXH/claude/WorkBuddy-content/融合/fused-android-team-dsh/bundle/runtime/adapter.mjs#L229)、[适配器:234](/Users/LXH/claude/WorkBuddy-content/融合/fused-android-team-dsh/bundle/runtime/adapter.mjs#L234)。租约固定 300000ms，没有续租。到期后 `queue.record` 抛 `STALE_LEASE`；`evaluatorEnded` 的 catch 再调用 `queue.fail`，同样因过期抛错，因此清理 `this.evaluationLease=null` 的语句不执行。`pumpEvaluation` 顶部因非空 lease 立即返回 busy。

用真实 `PersistentQueue`，可信测试时钟从 0 推到 2，租约 ttl=1。调用真实 `evaluatorEnded` 后得到：

```json
{"evaluationEndError":"STALE_LEASE","retainedLease":true,"nextPump":{"status":"busy"}}
```

建议执行中受控续租；所有结束/异常路径在 finally 清理本地 lease。若队列已由新 fence 接管，不得旧 worker 写入，应恢复队列后让新租约处理。不要靠清空持久队列伪造 no_change。

### H-03 / P1：共享构建/缓存 writableRoots 没有实际资源互斥检查

位置：[命令执行:16](/Users/LXH/claude/WorkBuddy-content/融合/fused-android-team-dsh/bundle/runtime/commands.mjs#L16)、[命令执行:21](/Users/LXH/claude/WorkBuddy-content/融合/fused-android-team-dsh/bundle/runtime/commands.mjs#L21)。代码校验 writableRoots 只能位于 build、.gradle 等目录，然后立即运行；没有校验 `attempt.resources` 或获取独占资源，也没有基于 writableRoot 的进程锁。两个精确写域不重叠且 resources 为空的 attempt 都能运行指向同一个 build/.gradle 的命令。Controller 的 attempt 资源锁无法保护没有登记的资源。文件注释写“leased”不代表已经实施。

建议冻结命令必须声明资源 ID，并由可信 Host 从命令配置推导，不能依赖模型主动填 task.resources。执行前原子 claim，进程确认退出后释放；超时/异常未确认退出时隔离资源。还需给多进程调用同一命令或交叉 writableRoots 增加互斥回归测试。

### H-04 / P1：其他合法并行任务的写入会被归因成检查命令改源码

位置：[命令执行:15](/Users/LXH/claude/WorkBuddy-content/融合/fused-android-team-dsh/bundle/runtime/commands.mjs#L15)、[命令执行:33](/Users/LXH/claude/WorkBuddy-content/融合/fused-android-team-dsh/bundle/runtime/commands.mjs#L33)、[适配器:78](/Users/LXH/claude/WorkBuddy-content/融合/fused-android-team-dsh/bundle/runtime/adapter.mjs#L78)。`sourceManifest()` 汇总工作区所有已登记任务的 write scope。`runCheck` 比较整个汇总的前后哈希，并把任何变化记为 `sourceChanged` 和检查失败。检查期间另一独立任务的合法写入也会被错误归因给该命令，破坏默认并发的语义。

复现使用真实 `runCheck`；Node 命令仅等待 150ms 然后打印 PASS，退出码 0，不写文件。测试侧模拟另一任务在 40ms 时更新独立文件。sandbox wrapper 用可信测试桩仅为隔离观察 manifest 行为，不用于证明实际沙箱。结果：

```json
{"code":0,"sourceChanged":true,"passed":false,"checkWritesNoFiles":true}
```

建议在冻结基线副本上检查，或明确获取本次读集合对应的写锁/快照后运行。若开发需要继续并行，记录检查所针对的基线并使验收绑定该基线；不能把所有任务的写域无差别地用作命令副作用证据。实际 sandbox 仍应承担写入禁止，manifest 是补充校验。

## 已核对的宿主契约与通过项

通过运行中的 Inspect 查询核对 `tools`、`sandbox`、`subagents` Service 以及 `subagent/end`、`session/event` Event：使用的 startActivation / sendMessage / listDescendants 和 readonly full confinement 形状与当前 DSH 契约一致；生命周期和 Session 事件均为 emit，不是事务 Hook。`tools.restrict` 只限制 global 工具，scope-local 注册继续可见，适配器的基本隔离方向与契约相符。

没有发现无约束 shell 工具直接挂给 review/evaluator 的代码。工程检查使用冻结 argv、要求 `enforcement:'full'`，不可用时拒绝执行；路径核验拒绝 workspace 外和 symlink 别名。业务 dispatch 禁止模型将普通执行标 meta 跳过评估；运行状态、报告完整性和独立验收分开保留。角色资源与技能正文以不可变 release pin 记录。

核心重复案例的证据重放问题已由 role-engineer 提出，并在 core scope 内补上重复 run 指纹/comparisonId 和 `context.repetition` 绑定；它不是上述 Host 代码修复。补丁后执行核心 19 项 + 候选桥接 22 项测试，共 41/41 PASS，0 FAIL，约 24.19 秒。此前核心与运行适配联调为 22/22 PASS；这两个测试集合不替代上述四项新 Host 回归。

## 边界

没有安装本 bundle、修改 profile、改旧团队或真实项目代码。没有执行真实 Android 构建或 mobile MCP GUI 操作，也没有验证 DSH 运行时的实际 preset 工具清单、截图图像通道、冷恢复或完整产品验收。因此不能把离线 Service 契约核对和机制测试写成 Android 运行试点通过。
