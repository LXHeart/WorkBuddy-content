# 2026-11-29：预设切换根因修复与整体审查

范围：`fused-android-team-dsh`，源码版本 **0.1.2**。主控及两名子 agent，最大并发 3。审查覆盖 preset/工具生命周期、角色冻结包、派发/模型池、面板、并发/租约、证据/验收、候选发布、安装和能力边界。

## 结论与根因

目标 `session-e737bcdd-4a3f-4605-9677-b9c472c8e556` 在 2026-11-29 11:53:30.741（Asia/Shanghai）以 Android 主控创建，11:53:35.169 切到 `cordis`；11:55:29.248 的请求头只剩 `read/read_image`。另一条切到 `standard` 的会话同样复现。原会话是 `danger-full-access`、approval `never`；相同 provider/model 在工程会话成功执行过 write/edit。

旧 [scope.mjs](../../bundle/scope.mjs) 在 `agent/created` 中把角色 allow mask 安装到 agent 自身。DSH 对空白会话切换 preset 时复用 agent，只重绑 parent scope，且不再次触发创建事件。Android mask 因此一直附着在 agent 上，与标准预设工具取交集，只留下读工具。已使用官方宿主服务直接复现，无需模型或网关。

修复将限制归属改为 preset 作用域，对不属于该角色的全局工具安装 deny mask。切换时跟随宿主作用域重新绑定，卸载随作用域清理，不留 agent 级历史限制。同步监听 `tools/change` 处理迟到工具；重入 dirty loop 处理“刷新过程中又注册工具”的反例。未知 preset/agent 自有工具仍由默认拒绝 guard 拦截，原路径权限和角色职责保持。

主控官方提问工具改为 `ask_user_question`。冻结 v0002 的历史 `ask_user` 名称及角色文件保持原件，由当前运行提示补充名称对应。`glob/grep` 只在宿主提供时存在；本包未挂载搜索插件，改正了此前测试通过手工补入名称、却声称验证实际注册清单的问题。真实宿主工具行为交给生命周期测试验证。

## 额外修复

| 问题 | 修复与验证 |
| --- | --- |
| 模型池拒绝保存却丢失 blockers | [panel.mjs](../../bundle/panel.mjs) 同时兼容错误 `detail/details`；覆盖跨层错误传递和保存失败不写文件。 |
| 面板启用路由 `roles:[]` 被旧语义解释为所有角色 | [model-pool-settings.mjs](../../bundle/runtime/model-pool-settings.mjs) 拒绝新保存的启用空角色，要求显式 `['*']` 选全部；保留停用空角色和旧冻结配置兼容。 |
| 状态误报限定角色路由不可用、multiModel 错误 | [routing.mjs](../../bundle/runtime/routing.mjs) 将状态查询 `'*'` 解释为全角色汇总；派发/固定比较继续按具体角色校验。[adapter.mjs](../../bundle/runtime/adapter.mjs) 复用单次状态计算，减少重复扫描。 |

## 验证证据

机器汇总与日志见 [证据目录](2026-11-29-preset-fix-evidence/summary.json)。

- 整包 **289/289 PASS**，fail/cancelled/skipped 均 0，exit 0；Node **24.14.1**，117.458 秒。设置 `DSH_PACKAGE_ROOT` 后官方宿主测试实际运行，没有跳过。
- 当前 Desktop 可执行文件 **Electron 44.7.0 / Node 24.21.0**，直接加载其 ASAR 内置宿主包，预设生命周期及原宿主契约 **14/14 PASS**，无跳过，0.474 秒。未启动桌面 profile、模型或设备。
- 预设生命周期独立 **11 项**：Android→standard/cordis、反向切换、六角色往返、fresh/resumed、持久化选中状态、迟到允许/禁止工具、嵌套注册、共享 preset、多次卸载重装、自有未知工具 guard、真实官方提问工具执行。相同回归在旧 scope 上 **2 PASS / 9 FAIL**；新版 **11 PASS**。
- 模型池相关定向 **49/49 PASS**，新增 5 项回归；完整测试已包含这些回归。
- 两版各 39 个角色，共 **78 个技能、117 个本地链接**校验通过；冻结角色及策略与修复前快照一致。preset 生成结果保持一致。

复验命令（bundle 目录）：

```sh
DSH_PACKAGE_ROOT=/path/to/installed/@deepseek-ai/dsh node --test test/*.test.mjs
node roles/validate.mjs
node tooling/build-presets.mjs
npm pack --dry-run --json --ignore-scripts
```

宿主级回归使用真实 `AgentPresetRegistry.select/recompose/mount/bind/join`、ToolsService、scope 和 question tool；YAML 挂载及 session 持久化为内存 fixture，其余文件/模型工具使用惰性定义。它验证工具可见性、guard 和生命周期，不等于原桌面会话的终端命令已实际执行成功。

## 整体设计建议

| 优先级 | 调整方向 | 原因与完成标准 |
| --- | --- | --- |
| 高 | 独立可信构建/设备执行后端 | 当前固定检查的单进程限制禁止派生、网络和 Mach，不能运行常规 Gradle/ADB/Flutter。需要对进程树、缓存/设备租约、超时取消、断联恢复和停止证明做真实后端测试；不能靠放开任意 shell 替代。 |
| 高 | 接通 GUI collector/verifier 和真实设备闭环 | 当前框架有验证协议，实际采集与独立验证未接通；应完成需求→开发→构建→设备交互→证据→独立验收的小型试点。 |
| 中 | 可信资源恢复入口 | unknown 停止结果继续隔离的行为合理，但缺少可认证停止回执和恢复 CLI；避免长期依赖人工账本处理。 |
| 中 | 模型池配置版本化迁移 | 已存在候选或比较历史会阻止迁移。应让历史 attempt/case 继续绑定原路由快照，新任务选择新版本，保留 CAS/审计；不能直接改历史。 |
| 中 | 统一宿主查询兼容层 | 多处使用已弃用 `snapshotEvents()` 并扫描完整历史。集中适配并做宿主版本契约测试，减少重复扫描；更换接口前应验证投影与恢复语义。 |
| 后续优化 | 有界评估证据与归档 | evaluator packet 携带完整 attempt 及另一份 evidence，长期状态可能增长。先测量上下文/持久化体积，再引入有界窗口与归档引用。目前未证明实际性能故障。 |

本轮完成可明确验证的缺陷修复。上述缺口作为后续工程范围，不声称插件已完成 Android 产品端到端验收。

## 生效步骤与当前限制

Desktop 的 `@local/fused-android-team-dsh` 为 link，实际指向本仓库 bundle，源码已更新为 0.1.2；运行进程仍可能缓存旧模块及旧 agent mask。

1. 当前任务结束后完整退出 DeepSeek Harness，再重新打开。仅关闭窗口或切换 preset 不能证明旧进程/旧 mask 已清理。
2. 打开原会话确认当前选中 `cordis/standard`；应恢复该预设自身的终端、写入、编辑工具。原会话记录无需删除或改写。
3. 新建空会话做 Android 主控→标准→Android→标准往返，再核对工具列表；在标准预设用临时目录验证终端及文件编辑，完成后清理。
4. Android 主控本身不具备任意终端和业务源码写权限；工程成员按工作包获得 write/edit 与登记检查。此职责限制与切换残留是不同事项。

本轮未主动重启现有 Desktop、未改 profile/业务账本、未调用真实模型/设备。桌面控制初始化遇到 ScreenCaptureKit -3811，本地 API 返回 401，未绕过认证。**原活体会话恢复仍未验证**；已有证明覆盖源码根因修复和当前宿主机制回归。
