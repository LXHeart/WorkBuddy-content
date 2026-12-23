# Android 团队模型授权（Host 0.4.0）

0.4.0 取消执行前的模型团确认。`android_init` 直接使用当前 Session 已授权的模型与面板配置，不调用 userQuestions.ask，也不等待新的人工确认。用户无需为了开始执行而先保存一次模型面板。

历史确认摘要保留兼容，但不再作为派发门槛。`modelPoolConfirmation` 返回 `required:false`；这不是跳过模型授权：派发前仍核验 Session 授权、禁用状态、角色范围和精确路由，异步 provider 解析后再次检查，配置或授权变化会拦截过期派发。子会话不能初始化 root，模型也不能通过 confirmed 参数自行授权或改写配置。

面板保存仍由用户执行，保存的配置只影响后续任务和评估轮次。已经运行的任务和对照保持捕获的路由；固定对照中的每次 actor 启动继续核验当前授权，不能静默替换固定模型。工程 setup 继续使用自己的独立保护。

测试入口：[无重复确认与授权竞态](../../bundle/test/model-pool-confirmation.test.mjs)、[配置生命周期回归](../../bundle/test/model-config-runtime.test.mjs)。历史行为和修改原因见[会话复盘](../validation/2026-11-30-session-optimization.md)。
