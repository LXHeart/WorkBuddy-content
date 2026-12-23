# 0.4.1：新建失败与原会话数据核验

## 问题与修复

用户在 0.4.0 更新后反馈会话不可见，新建时报：

```text
agent-preset/invalid: Preset services require isolate realms: compaction, toolResultPruner
```

这是本插件 0.4.0 引入的回归。`build-presets.mjs` 把 `dsh-compaction-basic`、`dsh-compaction-tool-result-pruner` 和 `dsh-command-compact` 直接平铺进六组 preset。官方 `dsh-agent-preset-registry` 在真实挂载后检查根作用域服务泄漏，因缺少 isolate 声明拒绝预设。官方 Standard 预设将它们置于同一隔离 group。

0.4.1 使用相同结构：`name: cordis:group`、`group: true`、`isolate: {compaction: true, toolResultPruner: true}`，并将三个插件放入其 config 数组。每个 preset 有独立服务实例，命令和压缩引擎能读到同组的服务。自动压缩参数、模型授权、精简查询、项目测试和前轮其他修复保留。独立模型面板仍是 0.3.0。

源码生成器与 `bundle/cordis.patch.yml` 已同步；Desktop 的 `@local/fused-android-team-dsh` 仍直接链接本目录 bundle，版本为 0.4.1。

## 原会话

会话 `session-4ae2a6c4-403a-458c-ace4-909eba58bc1f`，标题“根据整改报告优化项目”：

- 原压缩文件仍位于 `~/.dsh/sessions/--Users-LXH-claude-CC-Helper-Android--/<session-id>/session.v4.jsonl.zstd`，大小 2,092,181 字节。
- 全部 Zstandard frames 解压后为 8,911,003 字节：一个 header，加 2,346 条连续事件（seq 0–2345）。单次 Node `zstdDecompressSync` 只返回首 frame，不能据此判断历史丢失；本次使用本机 `zstd -dc` 完整解码。
- `workspace.json` 仍将该 ID 登记到 CC-Helper-Android，且不在归档列表；projection cache 也仍在。
- 当前 Desktop ASAR 中的 `Session.fromRestore` 与官方 message projections 校验通过；真实历史在内存中绑定修复后的 Android 主控预设成功，能够取得 `android_status` 和 `/compact`。没有对原历史运行摘要，也没有写入原日志或业务账本。
- 原文件 SHA-256：`3d539a494eb403bac6f76704b0609cd3fcce7f6737c923aeeaaf2eaaeea6ea56`；只读核验与预设备份放在 `/tmp/android-dsh-preset-regression/`。

这些证据证明数据存在且可以被原生 Session 恢复，不等于桌面列表已经重新显示。会话不可见与预设不可加载相符，但未通过 UI 单独确认因果。桌面控制两次报 ScreenCaptureKit `-3811`，未对用户运行中的 DSH 强制停止或重启。空闲后完整退出并重开 DSH，打开 CC-Helper-Android 下的原会话，再使用 `/compact`；真实模型对历史摘要能否成功仍需运行时验证。

## 为什么上一轮测试漏掉

上一轮压缩测试直接构造服务，预设生命周期测试使用模拟 YAML 挂载，都绕开了 `mountPreset` 的服务泄漏检查。因此历史 364/364、19/19 虽为真实测试结果，却不足以证明生成后的完整 preset 可以创建会话。历史报告已增加纠正说明。

新增 `preset-mount-host.test.mjs` 使用真实 Loader、AgentPreset、registry、作用域、命令服务、文件工具和插件文件，只有模型/项目 I/O 等外围能力使用内存替身：

1. 将 group 展平，重现 0.4.0 的同一错误，并断言创建绑定失败。
2. 加载实际生成的六组配置，断言无 broken 预设、无根作用域服务泄漏，每组分别完成 fresh/resume 绑定和 `/compact` 空历史执行。
3. 通过可选 `DSH_SESSION_REPLAY` 读取私有历史，在内存中原生恢复并绑定；不把聊天内容纳入仓库。

`tooling/verify-host.mjs` / `npm run test:host` 是新增的必须显式运行的宿主门禁。未提供 `DSH_PACKAGE_ROOT` 时退出码为 1，防止未测宿主而静默跳过；实际代码重载后的桌面操作仍是单独的验收层。

## 验证记录

- Desktop Electron + ASAR：**16/16 通过，0 跳过**，包括真实历史恢复绑定。原始日志：[desktop-host.tap](2026-11-30-preset-regression/desktop-host.tap)。
- 整包回归 **366/366 通过，0 跳过**，详见 [verification.json](2026-11-30-preset-regression/verification.json) 和 [full-suite.tap](2026-11-30-preset-regression/full-suite.tap)。
- 97 个冻结资产逐字节对比均未改；两版共 78 技能、117 本地链接校验通过。
- 未执行业务项目测试、模型请求或 GUI 操作，不将本次插件回归通过作为产品验收结论。
