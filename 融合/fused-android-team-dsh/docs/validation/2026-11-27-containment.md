# 固定检查监管与资源隔离续接记录

日期：2026-11-27（Asia/Shanghai）。本次续接 session-89ce2a60-6956-4425-828d-425ab1c5a901，前序为 session-b5f17758-477c-4a38-b8c5-30af4b395254 与 session-bb511815-e20d-4c84-b554-7f3ac1f7b0ad。授权范围仅本 Android DSH 团队；不修改冻结角色、原版档案、其他团队或运行 profile，不请求审批。

## 修复内容

1. 固定检查同时要求完整 DSH 文件效果沙箱和 macOS 单进程约束。内核禁止 process-fork、Mach 服务查询、网络和进程信号；普通派生、detached、原生 fork/posix_spawn 与 setsid/exec 继承路径均有回归。没有可靠后端时启动前拒绝，绝不退回普通 PGID 清理。
2. 独立 Python 监管器是叶子进程的唯一 waitpid 回收者。Node 只经管道取消，不对缓存 PID/PGID 发信号。叶子关闭私有证明 fd 3，stdin 使用可跨 exec 继承的 /dev/null。取消、超时和宿主 stdin EOF 先 TERM，1 秒后 KILL；无法确认回收时报告失败并继续持有原进程身份。
3. 停止证明必须来自私有通道，并等到监管器 exit 0。stdout 伪造、缺失/损坏证明、管道错误、异常退出、无退出及 EMFILE/ENFILE 等路径均保持 unknown。无法确认停止抛出 CHECK_CLEANUP_FAILED。
4. beginCheck 在能力探测启动前持久登记；endCheck 由可信 Host 证明结算。检查未确认停止时，文件写域、共享缓存域和设备资源保持隔离。finishRun、resourcesSafe、recover 和超时不能越过该屏障；终态尝试仍需单独的可信资源交接。
5. 历史进程组结果不作为新版全树证明。包括旧 descendantsStopped:true 在内，缺少关联检查租约或可识别单进程/未启动证明的旧记录均迁移为 unknown，保留原证据。无法恢复写域时保守隔离整个 workspace。已迁移记录、冷恢复、共享 build 根与显式交接均有回归。

## 本次实际捕获的集成缺陷

- 上次留下的真实 EOF 回归先复现 EBADF：Python os.open('/dev/null') 复用 fd 0 时默认 close-on-exec。增加 os.set_inheritable(0, True) 后真实叶子能读到 EOF，私有 fd 3 不可访问。
- 实际安装版 DSH LocalSandboxProvider 联测发现，原实现把 no-fork 的 sandbox-exec 套在文件沙箱 sandbox-exec 外，macOS 返回 sandbox_apply: Operation not permitted；此前裸 argv 的 full fixture 漏掉了这一问题。
- 修复为严格识别官方 inline Seatbelt wrapper，完整保留其原 SBPL，换行追加限制，仅执行一次系统 /usr/bin/sandbox-exec。能力探测和目标使用同一合并策略，记录 composition、原文件策略与合并策略哈希。未知 wrapper、-f 或 partial 均预执行拒绝；测试 fixture 同步使用真实文件拒写策略形状。
- 当前 Electron 入口复验又捕获环境和输出差异：最小化环境需要显式保留 ELECTRON_RUN_AS_NODE；Electron 的 SecCodeCheckValidity 诊断写入 stderr，原合并日志不能直接用作 JSON stdout。修复保留 combined output，同时在共享 80000 字符预算内单独记录 stdout/stderr；新 JSON 断言读取 stdout，旧证据无 stdout 时保留原解析方式，不静默过滤诊断。capture 协议身份纳入冻结环境，已有环境会失配拒绝。

## 已获得的验证证据

- 监管器、命令与内核约束定向回归：48/48，通过合并策略后的真实文件拒写、scratch 可写及 detached 拒绝用例。
- Controller core + lease 回归：59/59；历史共享写域新增回归在修前出现 6 个预期失败，历史 true 回归在修前 7/7 失败，修复后通过。
- [官方 provider 联测原始结果](2026-11-27-host-containment.json)：安装包与 provider 均为 0.2.2-rc.5，当前 Electron 44.7.0 / Node v24.21.0 / libuv 1.52.1；full enforcement，受保护路径拒写、scratch 可写、普通/detached 派生均被拒绝，监管器 waitpid 证明与 exit 0 成立。输出中的 Electron 签名诊断原样保留；它未改变上述断言与退出结果。
- [最终 Node 整包日志](2026-11-27-containment-stream-final-node-tests.log)：191/191，通过；fail/cancelled/skipped 均为 0，exit 0，耗时约 166 秒。运行环境为 macOS arm64、Node v22.22.3 / libuv 1.51.0。包含 stderr 诊断下 baseline/candidate/judge 比较→验证→发布、分路日志共享限额、监管器异常及历史隔离回归；旧格式仅 output 的 fixture 同时覆盖解析回退。
- [当前 Electron 回归日志](2026-11-27-containment-stream-final-electron-tests.log)：44/44，通过；fail/cancelled/skipped 均为 0、exit 0，耗时约 90 秒。DSH 0.2.2-rc.5 的 Electron 44.7.0 / Node v24.21.0 / libuv 1.52.1，包含完整 runtime-validation 16 条与 supervisor 28 条；JSON 诊断发布链、分路限额、私有证明、异常管道和真实 EOF 回收均通过。
- 上次会话的新 stderr 发布链回归已在旧 JSON.parse(result.output) 原生失败（1/1，exit 1，candidate.assertions['value-is-two'] 为 false）；本次补为 JSON.parse(result.stdout ?? result.output)，并明确核对 runnerRecord.stdout。该回归在最终 Node 整包通过，未通过过滤诊断或投影假数据规避问题。
- [阶段整包日志](2026-11-27-containment-tests.log) 173/173 与[分路捕获补修前日志](2026-11-27-containment-final-tests.log) 188/188 均为历史中间结果，不替代最终 191 条结果。
- preset 上次生成前后及本次复核 SHA-256 均为 c6090d621b6ae059b765fd8e4082452ae9a269e54fd204472915378eb4a5e8ee；7 条隔离条目保持一致。[本次角色静态校验](2026-11-27-containment-static-final.json)确认 39 个角色/技能、86 个本地链接、目录/执行契约/正文及引用资源哈希匹配；本次未重写生成文件。
- 独立只读复核确认输出分路不影响私有 fd 3 的停止证明、租约登记或资源交接屏障；该复核不替代动态测试。

本次命令在 bundle 目录执行，Node 整包结束后再运行 Electron 回归，均保留完整日志：

```sh
node --test test/*.test.mjs
ELECTRON_RUN_AS_NODE=1 "$DSH_NODE_EXECUTABLE" --test test/runtime-validation.test.mjs test/supervisor.test.mjs
node roles/validate.mjs
```

## 能力与升级边界

本实现提供受限单进程后端，不是任意进程树、VM 或设备环境的 containment。需要 /usr/bin/sandbox-exec 与 /usr/bin/python3；常规 Gradle、ADB、shell 构建流水线及需要派生/联网/服务访问的检查不受支持，必须另建经验证的更强后端，不能为了兼容而降级。

旧记录缺少证明时会阻止后续重叠写入，这是升级后的安全行为。必须由可信 Host 确认旧检查已停止，调用 endCheck 留存实际证据，并另行确认 actor 停止和资源可用后交接。没有提供模型侧强制释放接口；不能仅凭提示词声明或修改 JSON 绕过。

官方 provider 联测使用当前安装源码的新本地实例，未修改 profile、未重载现有插件实例、未运行真实模型或 Android 产品/GUI 验收。使用更新的宿主代码前仍需重新加载插件或重启 DSH，并在新会话验证。历史 headless 冒烟仅证明当时链路，不覆盖本轮新行为。
