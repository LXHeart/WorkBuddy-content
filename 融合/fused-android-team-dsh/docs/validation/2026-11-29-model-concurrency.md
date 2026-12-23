# 渠道＋模型请求并发实现与验证

日期：2026-11-29（Asia/Shanghai）。Host **0.2.2** / UI **0.2.4**。

用户已明确：限额为「某一个渠道的某一个模型」，并要求检查能否实现。本轮落地请求级调度与用户配置入口；没有改冻结角色/技能/policy、预设 YAML、真实授权或业务项目配置。

## 使用方法

1. 当前任务空闲后完整退出并重开 DSH，加载更新后的本地插件。
2. 选择 Android 主控，展开「Android 团队模型配置」，需要时同步模型目录。
3. 在对应模型行填写「并发上限」：1 表示串行，2 表示最多两个请求；留空表示不限，合法范围 1–1000。
4. 点击底部「保存并发上限」。保存后下一次请求立即按新设置执行，无需再重启。

「保存并应用」保存项目选模；「保存并发上限」保存当前 Host 共享限额。两种草稿互不覆盖。未授权模型可预设限额，但不会因此授权或参与路由。使用量数字是读取时快照，「重新读取」刷新。

## 实现

- `bundle/runtime/model-concurrency.mjs`：按 `[provider, model]` 精确键的 FIFO 请求队列。完整模型 ID 保留聚合渠道前缀，不按角色/显示名分桶。相同组合跨主控、业务成员、Evaluator、项目和会话共享，其他组合独立计数。
- `bundle/index.mjs`：通过 DSH 官方 `llm/stream` 统一拦截普通、prepared agent-loop、辅助请求；新增 `llm` 与 `storageDomain` 依赖。限流不改变冻结请求内容。
- `bundle/panel.mjs`：仅人类根会话可以调用 `concurrency-save`，带容量/字段校验、独立 CAS。限额由官方存储域 `fused_android_model_concurrency` 持久化，成功落盘后才更新队列；不写 `.android-models.json`。
- `model-pool-panel/client.js`：逐模型整数输入、空值删除、独立保存按钮、共享范围说明、冲突保留草稿。大列表保持各 240px 独立滚动。

请求进入适配器前占位，流完成或 return 清理确认后释放；排队取消不调用供应商，发出取消信号本身不释放活动名额。清理失败或无法确认时保留占用并显示 uncertain。工具执行和等待子角色期间不占模型请求名额。降低上限等待旧请求自然结束，增加/删除上限唤醒等待项。卸载拒绝等待者；同一存储服务上的插件重挂复用在途计数，旧代派发有关闭检查。

原有工作区两个子执行槽继续独立约束业务/评估/固定对照，并未变更。模型排队不会自动换备用模型或重放任务。

## 验证结果

| 验证 | 结果 | 证据 |
|---|---|---|
| Node 整包回归 | 341/341，无失败/跳过，退出码 0 | [full-node.tap](2026-11-29-model-concurrency-evidence/full-node.tap) |
| Desktop Electron＋ASAR 实际 Host 定向回归 | 28/28，无跳过，退出码 0 | [desktop-host.log](2026-11-29-model-concurrency-evidence/desktop-host.log) |
| React/jsdom 实际面板＋命令处理器 | Node 10/10、Desktop 10/10 | [node-ui.tap](2026-11-29-model-concurrency-evidence/node-ui.tap)、[desktop-ui.log](2026-11-29-model-concurrency-evidence/desktop-ui.log) |
| 真实浏览器隔离预览 | 填写/保存/清空、0 拒绝、刷新读回、末项可达；无 error/warn | [browser-observations.json](2026-11-29-model-concurrency-evidence/browser-observations.json) |
| 静态完整性 | 78 技能、117 本地链接；98 个冻结文件字节未变 | [integrity.json](2026-11-29-model-concurrency-evidence/integrity.json) |

整包回归后增加卸载到派发间的关闭检查，并微调 UI 草稿提示/排序；这些最终变更已由 Desktop Host 28 项及 Node UI 10 项定向复测覆盖。最终源码摘要见 [source-hashes.json](2026-11-29-model-concurrency-evidence/source-hashes.json)。

原生 Host 测试使用实际 Cordis、LlmRuntime、DomainFacility 和 JsonStorageBackend，模型适配器为受控合成流，持久化目录为临时目录。覆盖共享组合隔离、FIFO、取消竞态、终态到清理时序、清理失败占用、增减/移除限额、未限额请求在途新增限制、重挂计数、跨会话 CAS、持久化失败及损坏拒绝。prepared 与辅助调用也走同一队列；没有仅靠模拟派发数量冒充请求限流。

## 安装与边界

两个 Desktop 本地 link 已核对仍指向本工作区 `bundle` 和 `model-pool-panel`。没有主动重启用户 DSH，没有修改真实限额、授权、业务配置或任务账本。浏览器预览已关闭，临时服务与目录已清理。

当前证明范围是代码、实际宿主服务契约、合成请求流以及隔离浏览器操作。尚未在用户已运行的 Desktop 会话重载验证，未向真实供应商发送模型请求，也不宣称已验证供应商的真实配额或 Android 产品验收。

必须正常加载插件，调用须经过同一 Host LLM 服务。其他 DSH 进程、其他设备/软件不纳入计数；不同 provider 别名不会自动推断为同一账号。供应商内部重试、远端取消延迟和 RPM/TPM 额度由供应商/Host原有机制处理。配置损坏加载报错，不以空配置自动重置。网络/适配器不能确认停止时保守保留名额，不能以业务任务完成替代请求停止证明。

修改前备份：`/var/folders/w7/xt5grzzn099dr8bk18wvfgh80000gp/T/android-model-concurrency-before-cb1bdxj2`。
