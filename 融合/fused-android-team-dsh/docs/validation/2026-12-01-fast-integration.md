# 0.5.2 低风险快速集成与评估恢复验证

更新：2026-12-01。

## 变更范围

Android 页面与状态工作包现在可显式选择低风险快速集成。只有 `android-page` / `android-state`、`riskLevel: "low"`、`deliveryMode: "fast"`、最多 4 个精确文件、没有独占资源、完整 Host 报告以及成功的 Host 项目测试同时满足时，任务才进入 `integration_ready`。需要接续此状态的依赖还必须显式使用 `dependencyMode: "integration"`。

`integration_ready` 只表示工程集成就绪，`acceptance` 仍为 pending。失败、未知/取消、strict、报告不完整、测试失败或证据不充分的工作继续进入 Evaluator。父 AC、独立 QA、接缝断言和最终交付门没有改变。

同时修复评估泵恢复边界：优先报告仍未确认结束的评估器占用；恢复接口缺失时不会因无法取得恢复快照而崩溃；持久化结果先于队列确认落盘时，启动泵仍先修复该批次；`needs_attention` 不再被误报为空队列。Fast 测试证据只接受 Host 登记的项目测试，不能由成员自述替代，也不会把 `latest` 等无关检查名识别成测试。

## 验证结果

- `node tooling/build-presets.mjs` 和 `node roles/materialize.mjs` 成功；生成 7 个隔离 preset，v0001/v0002 冻结内容保持字节不变。
- `node roles/validate.mjs` 成功：3 个基线各 39 个角色，117 个技能、195 个本地链接；v0001 哈希 `0220baeeed795f697054f31e30641ddff948779d72c21f7c429d7bda6316d523`，v0002 哈希 `cd61001217a5ab5f6abb19139ee01bdf1f44f6de9d9ff551bf1218711fb1deba`，v0003 哈希 `41e21d7b52b33fb9d447a3fc17aeae7a16c32388c90d952ec9bce18c28bd7bcb`。
- `node --test test/runtime-quota-review.test.mjs`：6/6 通过。
- Node `node --test test/*.test.mjs`：415 项中 389 通过、0 失败、26 项因缺少官方 Host 环境而跳过。
- 设置 `DSH_PACKAGE_ROOT` 并使用桌面 Electron 以 Node 模式执行同一完整套件：415/415 通过、0 失败、0 跳过。
- 使用桌面 Electron 主程序、已安装 DSH 包 `/Users/LXH/.nvm/versions/node/v24.14.1/lib/node_modules/@deepseek-ai/dsh` 运行 `tooling/verify-host.mjs`：91/91 通过、0 失败、0 跳过。
- `node --check runtime/adapter.mjs` 通过。

首次复测在两个 `runtime-quota-review` 场景发现控制器测试桩缺少可选 `recover()` 接口/返回队列；已调整为安全回退，并在最终全量及实际 Electron Host 复测中通过。修复也确保未知评估器不会被替换启动。

## 验收边界

这些检查证明包完整性、队列状态机制和当前已安装 DSH Host 的 preset 生命周期契约。它们没有重载用户当前 DSH 进程，没有证明新会话中的角色派发或模型路由，也没有在真实 Android 项目上测量开发耗时、执行业务验收或连接真机。Desktop 插件 link 指向源码 bundle，加载新代码需在任务空闲时完整退出并重开 DSH；效果需用一个低风险页面/状态切片试点，并记录从派发到 `integration_ready`、下游接续和最终独立验收的实际耗时与结果。
