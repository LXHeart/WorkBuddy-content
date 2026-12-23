# 2026-11-28 模型池面板接入验证

## 范围

验证 `model-pool-panel/` 本地链接插件接入当前 DSH GUI；不执行真实项目模型池保存，也不修改项目路由或 Android 团队其他文件。

## 实施修复

- 面板包升级为 `@local/fused-android-model-pool-panel` `0.1.2`。
- Host 入口改为相邻 `../bundle/panel.mjs` 相对导入，并移除裸包依赖。原先从 `link:` 包目录导入 `@local/fused-android-team-dsh/panel` 在 DSH Host 中失败：Node 按链接源文件的真实路径解析包依赖，找不到该包；相对兄弟目录路径在当前本地安装布局可解析。
- 插件仍使用 `conversation.input.dock`、当前会话用户命令和现有模型池 Host 校验；不新增模型授权、不暴露 agent 写入工具。未授权旧路由的优先级/角色控件原本已禁用，当前计数只计已授权且启用的路由；空池提示补上授权/新会话指引，按钮增加主题色 hover 状态。

## 证据

- DSH 安装版本：`@deepseek-ai/dsh` `0.2.2-rc.5`。
- Plugin Manager 查询：`@local/fused-android-model-pool-panel` `0.1.2` 已安装且启用，来源为本工作区 `link:` 目录；Android 团队 bundle 保持启用。
- 一次显式 bundle toggle 返回 `restart-required`（`unmanaged-plugin`），因此不把其结果当作成功应用证据；随后独立 live Inspect 显示 `include:fused-android-model-pool-panel` 的 `fiberPhase` 为 `active`。
- Client Slots Inspect：`conversation.input.dock` 出现 `id: android-model-pool`、`order: 30` 的活动 occupant；同槽原有 `todo`、`goal`、`queue` 仍在。
- 本地链接导入烟测通过：从 `model-pool-panel/` 加载 `index.mjs`，确认 `apply`、`inject` 与插件名称可解析。
- `node --check` 检查 `index.mjs`、`client.js` 通过；模型池与用户命令定向测试 **16/16 通过**。
- 静态检索未发现硬编码色值、第二份 React 或 DSH Client 私有组件导入；样式使用宿主主题 token。

## 未验证项

当前没有可用的浏览器截图/输入操作证据。本轮确认了 DSH Host entry 和 Client slot 的 live 注册，但没有通过真实 GUI 展开面板、读当前项目或提交保存；也未检查明暗主题下的最终像素呈现及浏览器控制台。live slot 查询发生在最后一轮 `client.js` 文案/计数/hover 微调之前；若现有页面尚未更新，请刷新当前 GUI 加载链接目录里的最新 Client 模块。模型池功能操作的安全与 CAS 路径由上述定向单测覆盖。
