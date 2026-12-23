# 真实 Desktop 冒烟第 2 轮记录（desktop-smoke-2）

- 时间：2026-11-26 18:33–18:47（Asia/Shanghai）；作业 bash-8964f75b44844c92，退出码 0；日志 `desktop-smoke-2.jsonl` / `desktop-smoke-2.stderr.log`（stderr 为空）。
- 起点：冒烟项目 `.dsh` 清空重建；bundle 含第 1 轮后的三项修复（model-pool 补 magpie-anthropic 路由、scope 全局 deny 保留 preset 挂载 fs 工具、bridge-integrator 的 ValidationBridge 接入）。本轮运行期间新发现的两个缺陷在**运行开始后**才修复，未参与本轮。

## 已验证（真实链路，非 stub）

1. `android_init` 重新固定主控包，`read` 工具在主控会话真实可用（deny 修复生效）。
2. `android_dispatch` architecture-api/api-smoke 第 3 次调用成功：attemptId `c6de732f…`，子会话以 `magpie-anthropic/minimax-code/MiniMax-M3.1-Flash` 真实 spawn（路由池修复生效）。前两次失败为任务校验按设计拒绝（`dependencies`/`scope.forbid` 形状错误）。
3. 成员真实执行：写 `contract.md`（243 行），`android_report` 提交；attempt 终态 `completed / received / pending`。
4. 自动评估入队；`android_evaluate` 后长期 Evaluator 会话（`84c904ae…`）取得 lease（fence 1）。

## 当轮缺陷（已修复，待第 3 轮复验）

1. `android_evidence` 六次返回 `value is not lossless JSON`（`projectEvents` 输出含 undefined 槽位）。修复：scope `register()` 对工具结果做无损 JSON 归一化。
2. Evaluator 13 次 `android_evaluation_report` 全被拒：`not bound to the current queue item and lease fence`。解码 evaluator 会话逐帧日志后定位——模型把 packet 中 `evidenceRevision`/`fence` 数字复制成字符串（`"3"`/`"1"`），严格 `!==` 拒绝。修复：标识符仍逐字比对，整数计数器接受等值数值字符串；错误 fence 仍拒绝（有回归测试）。
3. Evaluator 中途改用全局 `grep`/`read`/`glob` 读工作区文件（只读，guard 允许范围内）。`android_propose` 第 5 次成功登记候选 v0002（评估租约内，符合设计）。
4. lead 作业在 Evaluator 完成前退出（headless 单轮语义），队列项 1 次尝试后 `retry_wait`；无伪造成功记录，attempt 的 `acceptanceStatus` 保持 `pending`。

## 结论

第 2 轮证明：路由授权→派发→子会话真实执行→成员报告→自动入队→Evaluator lease 全链可达。评估报告落账与 `android_evidence` 展示在源码修复后由第 3 轮（desktop-smoke-3）复验；未声称候选验证链或 Android GUI 已验证。
