# Android 团队模型配置 0.2.0 修复验证

日期：2026-11-29（Asia/Shanghai）。用户确认按模型池设计评审建议实施。本轮仅修改 fused-android-team-dsh 及其配套面板。

## 已解决的问题

| 问题 | 实现与验证 |
|---|---|
| 同步或保存把当前会话模型误登记为停用，破坏 QA 回退 | 候选展示独立于 routing；尚未选用、参与路由、明确禁用分开。用实际 React 操作同步/保存，再检查 Host 路由仍可回退；明确禁用仍会阻止回退。 |
| 修改模型配置必须迁移工程 setup、重启或新建会话 | 独立 `.android-models.json`，版本/内容 hash/CAS/原子写入。后续派发刷新配置；同一运行时、新 root 均可直接初始化。 |
| 活动任务和候选/对照历史让配置长期不可修改 | 面板保存不修改或依赖业务账本，验证保存前后工程、历史和在途 attempt 字节一致；进行中对照三个执行分支保持固定模型。 |
| 全局优先级无法清楚表达团队分工 | 新增项目默认、细分角色覆盖、有序备用；预览复用派发函数，显示实际首选及后续备选。保留旧优先级兼容，不宣称已有质量基准。 |
| 启用多个模型但没有可控备用机制 | 启动前候选不可用或 provider 配置解析失败可按顺序选备用。记录计划/实际路由、配置版本和失败类别。显式路由、固定对照不切换；startActivation 之后失败不重放。 |
| 目录和授权混淆 | 已授权模型优先，未授权目录折叠并提供 DSH 授权操作说明；同步不保存、不增加授权。目录超时/取消/部分失败/去重有测试。 |
| 重复确认和旧运行时陷阱 | 保存并应用即确认当前项目/root/配置/授权；首次未保存仍可原生问答。配置变化、新 root、其他项目不继承确认；授权仅重排不重复提问。 |
| 配置变更与异步派发竞态 | 启动前复核配置 hash 与实际授权；变更后不创建 task/actor，预约会释放。Evaluator 空闲旧模型按新选择换会话，在途轮次不改。 |
| 长角色列表操作困难 | 支持角色/职责/分组搜索；保存操作区独立于滚动列表。 |

## 存储和兼容

新模型文件包含 schemaVersion、revision、routing、hash、approvalToken、updatedAt。新项目不再继承机器专属的历史三模型列表；默认仅使用当前已授权会话回退。旧冻结 setup.routing 优先兼容读取，未初始化时读取 `.android-team.json.routing`；首次面板保存独立落盘，不改旧工程源文件或冻结文件。

旧 routing-only 工程迁移 API 与 journal 恢复仍保留，面板已不调用。没有修改 v0001/v0002 技能、角色目录、冻结 policy 或 preset YAML。98 个相关资产与备份字节一致；78 份技能、117 个本地链接及两个方法基线校验通过。

模型配置是用户入口：Host 独立检查精确主控 preset、根会话与非 agent initiator；`.android-models.json` 和配置锁加入模型写入保护。无新凭据或授权写入。

## 验证结果

- Node v24.14.1 整包：**322/322**，0 fail/cancelled/skipped，退出码 0；[完整日志](2026-11-29-model-config-evidence/final-full-suite.log)。
- Desktop 内置 Electron/Node 与 ASAR 官方服务定向：**53/53**，0 fail/cancelled/skipped，退出码 0；[日志](2026-11-29-model-config-evidence/final-desktop.log)。覆盖 Host 权限、preset 生命周期、新模型配置、问答、设置和用户命令。
- 实际 React 18 + jsdom 交互：**3/3**；[日志](2026-11-29-model-config-evidence/panel-dom.log)。加载实际 client.js，命令连接实际 panel.mjs 与临时项目存储。
- 19 个新增/修改 JS/MJS 语法检查通过；bundle 与 panel 的 npm pack dry-run 均通过，版本统一为 0.2.0。
- 本地浏览器加载实际面板，核对目录同步、选模预览、保存成功及 revision 递增、角色搜索、明暗主题和独立操作区；控制台 0 error/0 warning。使用合成目录和临时项目，服务及临时项目已清理。截图已在操作中检查，未单独存档。

首次整包出现的一个失败来自旧 Evaluator 测试夹具缺少新选模预检查依赖；补齐夹具后继续验证，失败日志保留。另补跨项目确认隔离、旧 reasoning 默认兼容及对照预约前失败的反例后，最终 322 项全绿。历史阶段通过数不能替代本节最终结果。

## 安装与使用

已核对 Desktop 两个现有 link 分别指向本工作区 bundle 与 model-pool-panel，均为 0.2.0。没有主动重启应用或改用户业务项目配置。加载这次插件代码升级时，请在业务空闲后重载插件或重开 DSH 一次；升级后修改团队模型配置无需重启。

模型目录授权仍由 DSH 管理，插件不会自动扩展权限。真实供应商响应中的运行失败没有通用“保证 actor 未启动”的契约，因此自动备用限定在启动前；启动状态不明时保留原有未知槽和资源，等待对账。

本轮验证的是插件机制、隔离 Host 和本地面板，不是当前 Desktop 活体会话重载、真实多模型质量比较或 Android 产品/设备验收。Gradle/ADB containment、GUI collector/verifier 等既有边界未在本轮改造。

证据汇总：[summary.json](2026-11-29-model-config-evidence/summary.json)。修改前备份与哈希：[before.json](2026-11-29-model-config-evidence/before.json)。最终差异与资产核对：[integrity.json](2026-11-29-model-config-evidence/integrity.json)。
