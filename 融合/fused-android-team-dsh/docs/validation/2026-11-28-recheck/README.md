# 2026-11-28 复核证据

结论见 [优化实施方案](../2026-11-28-optimization-plan.md)。本目录记录修改前行为，不是修复后的验收记录。

- `verification-summary.json`：本次基线、角色校验、preset 重建和源文件未变证明。
- `source-hashes.json`：复核开始时 bundle 内 80 个文件的 SHA-256。
- `baseline-tests.log`：临时副本执行 `node --test --test-concurrency=2 test/*.test.mjs`，Node v22.23.2，191/191，exit 0。
- `controller-probes.mjs` / `controller-probes.json`：真实 Controller/ReleaseManager 与真实 AndroidRuntime.accept 的局部入口复现；Host 身份使用最小替身。
- `runtime-probes.mjs` / `runtime-review-probes.json`：真实 Adapter，派发等宿主服务使用替身。覆盖空初始化、QA 目录、默认八个子任务、status 体积、候选头部与路由错误。
- `host-probe.mjs` / `.log`：官方 ToolsService/Cordis/scope 下的权限与迟到工具。
- `host-guards-lifecycle.mjs` / `.log`：官方守卫、真实 assertFile、实际 rg 搜索与 Cordis dispose。文件系统服务列表为局部替身，不是完整 DSH 文件搜索工具端到端。
- `host-allow-scope.mjs` / `.log`：在 preset 和 agent 两层安装 allow 的实际差异。
- `host-metadata.json`：运行时版本、依赖位置，以及 CLI/桌面实现字节一致的核验哈希。

在本目录执行：

```sh
node controller-probes.mjs
node runtime-probes.mjs
```

宿主契约探针使用本机 Node v24.14.1 及其安装的 DSH 0.2.2-rc.5：

```sh
/Users/LXH/.nvm/versions/node/v24.14.1/bin/node host-probe.mjs
/Users/LXH/.nvm/versions/node/v24.14.1/bin/node host-guards-lifecycle.mjs
/Users/LXH/.nvm/versions/node/v24.14.1/bin/node host-allow-scope.mjs
```

换机时可通过 `DSH_REVIEW_PACKAGE_JSON` 指定已安装 DSH 的 package.json 绝对路径。先核验目标版本与实际桌面实现；本目录没有附带宿主包或联网安装脚本。归档时只将插件 import 改为相对路径，并让临时数据仍写系统临时目录；五个归档脚本已再次执行，全部 exit 0，关键行为与首次复现一致，见 verification-summary.json。

探针无真实模型调用、无 profile 重载、无 Android 设备操作。部分脚本为了留存故障状态，会保留带 `android-contract-review-`、`dsh-controller-review-evidence-`、`android-dsh-review-probe-` 前缀的合成临时目录。不要将其中的状态作为真实项目状态导入。
