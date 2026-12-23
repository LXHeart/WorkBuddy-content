# DSH 会话复盘与插件优化（2026-11-30）

> 后续纠正：0.4.0 在真实新建会话中暴露预设服务隔离缺失，已由 0.4.1 修复。下方 364/364 和 19/19 是当时真实执行的历史结果，但未覆盖生成预设的真实 Loader 挂载，不构成端到端加载成功证明。原因、回归与会话数据核验见[预设回归修复](2026-11-30-preset-regression.md)。

## 结论

已将 Host 插件从 **0.3.0 更新到 0.4.0**，针对真实会话的上下文膨胀、评估派发失效和测试能力缺口修改运行时。独立模型面板保持 0.3.0。Desktop 的本地 link 指向本目录 bundle，重新加载插件代码后生效。

本轮直接优化插件，不修改业务项目、原会话日志、旧业务账本或冻结 v0001/v0002 角色包。测试和恢复回放使用临时项目、合成会话或真实账本的内存副本。没有把静态检查写成原会话已经恢复，也没有把原项目 Flutter 测试写成已执行。

## 实际审阅范围

- 主会话：`session-4ae2a6c4-403a-458c-ace4-909eba58bc1f`，2026-11-30 06:43:48 开始（Asia/Shanghai）。
- 解压后的主日志 2,346 条、8,910,933 字节；读取并分析全部 23 个子会话的工具调用、错误、报告和结束状态。
- 主控账本、评估批次和执行槽，以及实际安装的 DSH Desktop 内置插件源码。
- 数值统计见 [session-statistics.json](2026-11-30-session-optimization/session-statistics.json)。原始聊天和业务代码未复制到本仓库。

## 发现与修改

| 实际问题 | 证据与影响 | 0.4.0 修改 |
| --- | --- | --- |
| 重复确认模型团 | 初始化和派发存在独立确认门槛，与已有会话模型授权重复 | 取消人工确认；保留 Session 授权、禁用路由、角色限制和启动前竞态检查 |
| 压缩功能实际上没有挂载 | Desktop 的全局 compaction-basic、command-compact、tool-result-pruner 被禁用，标准预设自行提供；本插件旧预设没有提供。原日志无压缩事件，末尾 `/compact` 成为普通 user/message | 六组 preset 均显式接入官方自动压缩、工具结果裁剪与 `/compact` |
| 状态输出过大 | android_status 调用 35 次，共 1,053,664 字符，中位数 28,825；android_init 3 次共 130,794 字符 | 默认只给分页进度；完整配置改为显式 details；初始化仅给必要方法和角色 ID；新建 android_task 查询单个合同/报告 |
| 反复取证和越界猜测 | android_evidence 152 次，共 699,419 字符，61 次边界错误 | 默认约 12 KB、40 事件；提供 nextStart/bounds，裁切超出的终点；空页明确读完；android_wait 代替日志轮询 |
| 评估 JSON 投影失败 | 批次 `3b8b6ac0…` 的失败账本记有 Value must be JSON data；4 个成员停在 pending、4 个槽停在 reserved | 删除投影中的 undefined 后再哈希；大观察只传索引，正文按冻结修订分页读取 |
| 未启动占位堵塞后续批次 | 主控出现 67 次 previous evaluation batch 错误，android_evaluate 调用 93 次；账本有 34 条 needs_attention | 只回收可证明尚未启动的 pending/reserved/无 packetHash 占位；异常路径清理未启动槽；已有批次恢复具有队列亲和性，不消耗其他任务重试预算；unknown/blocked 不再提示热轮询 |
| 派发契约提示与校验不一致 | 67 次 dispatch 调用只形成 23 个实际子会话；7 次 Invalid ac、20 次 Invalid resources。另有把行为限制当 forbid 路径的情况 | AC 支持 {id,text} 并保留说明；resources 明确为独占资源 ID；scope 只用字面路径；调用 provider 前预检 |
| 测试能力缺失导致转交用户 | 子会话调用未知/未配置 android_check，任意 shell 又不可见；项目实际上是 Flutter | 新增 android_tests / android_test / android_test_result，以官方 shell 和当前权限执行普通 Flutter/Dart/Gradle/npm 检查并持久留证；固定候选验证维持原边界 |
| QA 误拦 Flutter 测试文件 | QA 子会话 `49adaa5f…` 对子模块测试文件的 edit/write 两次被拒绝 | 识别有项目清单的子模块 test/integration_test/src/test 等目录，仍受工作包精确写域控制 |
| 子任务浪费调用或错误提交报告 | `a1210231…` 有 61 次 edit；全体子日志累计 14 次 old_string not found、52 次读取范围错误；`4df53b6b…` 猜测增删改哈希后尝试改写报告 | 派发提示直接读输入，编辑失败先回读，同类错误两次后换策略；changedPaths 可仅传路径，由 Host 推导操作和哈希；报告回执精简，成功后不重复提交 |
| 重复对账制造新修订 | 相同终态日志可被多次追加为 recovered-process，并触发新的评估修订 | 同一结束边界的过程证据及同一报告诊断去重，增加连续对账回归 |

主会话在结束序号 1793、2255、2264 出现上下文超限；最后五轮均 max-tokens 且回复为空。最后 usage 记录 totalTokens=1,045,726，其中 cacheReadTokens=1,045,716。这是供应商记录的该次请求统计，不是本轮会话累计账单，也不与上表字符数混用。

23 个子会话中 22 个正常结束、1 个错误结束；“正常结束”只说明运行生命周期结束，不能当作测试或独立业务验收通过。原会话中也出现了供应商 502/网络错误，本插件没有将这类外部故障宣称为已修复。

## 回放结果

[ledger-replay.json](2026-11-30-session-optimization/ledger-replay.json) 来自真实账本的内存副本：

- 相同历史数据的新默认状态约 **5.1 千字符**；原实际 status 输出中位数约 **2.9 万字符**。二者分别是新投影回放值与原日志统计值，不是线上延迟测试。
- 三个大评估快照的投影由 **33,242 → 6,220**、**33,153 → 6,131**、**21,131 → 6,289** 字符；正文仍保留并可按需读取。
- 符合“从未启动”条件的评估槽 **4 → 0**，队列内容保持不变。历史失败没有被伪装成已完成，正在运行或终止不明的 actor 不会被释放。

## 验证

- 完整包回归：**364/364 通过**，0 失败、0 跳过。使用安装的 CLI Host 原生库和 Node 24.14.1。
- DSH Desktop 原生服务回归：**19/19 通过**。直接使用应用内 Electron/Node 和 ASAR 内的官方库，覆盖作用域、角色工具、预设切换、压缩挂载、命令注册和实际 shell 执行。
- 最终精简状态与对账专项：**3/3 通过**。
- 汇总见 [test-results.json](2026-11-30-session-optimization/test-results.json)；原始 TAP：[完整包](2026-11-30-session-optimization/bundle-tests.tap)、[Desktop](2026-11-30-session-optimization/desktop-host-tests.tap)、[上下文专项](2026-11-30-session-optimization/context-tests.tap)。
- 首轮完整回归出现 4 个旧契约断言失败，均仍要求人工确认或未包含新工具。已按新契约更新，并保留/补强真实授权检查；上列结果为后续通过的回归。

新增回归覆盖：零人工确认、授权撤销/变更仍拦截、真实可选事件字段、超大观察分页、未启动占位恢复与 unknown 保留、重试批次亲和性、精简结果、证据游标、AC 说明、路径报告哈希、嵌套 Flutter QA 目录、连续对账幂等、真实 shell 退出码以及 Desktop 压缩服务挂载。

官方 shell 冒烟使用临时 npm 项目，实际打印标记并以退出码 7 结束，确认工具正确记录失败；Flutter 命令参数和权限传递通过回归验证。本轮没有运行原业务项目的 Flutter 测试。

冻结文件逐项 SHA-256 比较保持一致；角色校验为 78 个技能、117 个本地链接。变更文件索引见 [files.json](2026-11-30-session-optimization/files.json)。

## 使用与仍需验证的边界

当前 Desktop 安装已链接此源码，无需重复安装。运行中的进程可能缓存旧模块，需在业务空闲后完整退出并重开 DSH。原会话可在重新加载后使用 `/compact`，再从 `android_init` / `android_status` 的持久记录继续。这里给出恢复路径，但不声称旧会话已在 Desktop 中成功恢复。

自动压缩依赖实际模型容量元数据与可用的摘要请求；宿主服务挂载和命令分派已测，真实供应商对原百万 token 历史的摘要成功率尚未实测。普通项目测试依赖项目 SDK 和依赖已可用，超时/取消或未知停止仍保留明确的阻塞状态。完整操作契约见 [上下文与项目测试](../implementation/context-and-project-tests.md)。
