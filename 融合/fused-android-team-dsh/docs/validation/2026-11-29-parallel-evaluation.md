# 过程评估师多模型并行与主控整合

日期：2026-11-29（Asia/Shanghai）。Host / 配置面板版本：**0.3.0**。

用户要求：过程评估师可以选择多个模型；选 N 个模型就同时派出 N 个评估 Agent，最后由主 Agent 分析整合全部结果。已实现配置、并行执行、持久报告、主控等待及整合后候选链路。

## 使用

1. 在当前任务空闲后完整退出并重开 DSH，加载新的本地插件代码。
2. 展开「Android 团队模型配置」，搜索「过程评估师」。
3. 用「添加评估模型」选择需要的已授权模型，点击「保存并应用」。实际选模预览显示全部并行模型。
4. 下一批过程评估为每个选项建立独立 Agent，读取同一份冻结证据；主控等待、逐份分析，并记录共识、分歧与取舍、行动和证据。

显式选 1 个模型也使用主控整合流程。未选择时沿用默认单评估师；旧版单模型覆盖有兼容提示，在添加或移除评估模型时转换。修改配置只影响下一批。已运行评估固定模型和输入，不被后续保存改写。

## 实现与边界

- `routing.evaluatorRouteIds`：最多 100 个互不重复、已启用且允许 evaluator 的已授权路由；与非空 `roleRoutes.evaluator` 互斥。未授权、禁用或角色排除无法保存为评估选项。
- `runtime/parallel-evaluation.mjs`：同批 N 个独立会话并行启动，批次之间顺序处理。每批持久化模型、成员身份、方法哈希和证据包。显式成员启动失败保留原模型错误，不使用备用替身。
- 评估批次有独立 N 个持久槽，不占业务/默认单评估师/固定对照共享的两个子槽。现有精确 provider/model 请求限额继续生效；排队请求的实际开始时刻可能不同。
- 报告绑定 queueKey、attemptId、evidenceRevision、memberId 与随机 token；提交后不可覆盖。Host 核验真实会话归属、工作区、实际 assistant 模型及终态。所有成员确实结束后才保存完整结果集合；未知停止保留槽并阻止下一批。
- `android_evaluate` 默认等待当前批次最多 30 秒，可继续调用或使用 `waitMs:0` 只查询。主控必须读取全部报告并调用 `android_evaluation_synthesize`，以精确 resultHash 记录综合结论。不同模型的意见需结合证据取舍，不能只按票数决定。
- `android_propose_synthesized` 只供主控使用，要求全部模型报告成功且综合结论已落账。候选记录原评估及综合结论哈希。失败或缺失报告可被主控说明，但不允许据此提出更新候选。独立固定案例验证、权限限制与父版本 CAS 发布继续生效。
- 重启、租约过期、所有成员结束但尚未聚合、结果已写但尚未 ack，均恢复原批次。已启动成员不重复派发；缺失停止证据不推断成功。

完成通知仍使用官方非唤醒 `Agent.inject`。当前轮主控通过有界工具等待继续整合；若主会话已关闭或被打断，需要同一 root 续跑后处理持久结果。没有声称后台通知能自动唤醒一个已结束的主会话。

## 验证

| 项目 | 结果 | 证据 |
|---|---|---|
| Node 整包回归 | 共 354 项：335 通过，19 项宿主专属测试跳过，0 失败，退出码 0 | [full-node.tap](2026-11-29-parallel-evaluation-evidence/full-node.tap) |
| Desktop 内置宿主补测 | 上述 19 项全部通过，无跳过，退出码 0 | [desktop-host.tap](2026-11-29-parallel-evaluation-evidence/desktop-host.tap) |
| 最终改动定向回归 | 并行评估与模型配置 29/29 通过，包含 13 项并行/恢复/工具链测试 | [final-targeted.tap](2026-11-29-parallel-evaluation-evidence/final-targeted.tap) |
| React / jsdom 配置面板 | Node 12/12、Desktop 12/12 通过 | [node-ui.tap](2026-11-29-parallel-evaluation-evidence/node-ui.tap)、[desktop-ui.log](2026-11-29-parallel-evaluation-evidence/desktop-ui.log) |
| 实际浏览器隔离预览 | 多选、保存、重载、单独移除、清空默认及预览通过；无浏览器 error/warn | [browser-observations.json](2026-11-29-parallel-evaluation-evidence/browser-observations.json) |
| 静态完整性 | 78 技能、117 本地链接通过；97 个冻结目录文件与修改前一致，预设 YAML 一致 | [static-validation.json](2026-11-29-parallel-evaluation-evidence/static-validation.json)、[integrity.json](2026-11-29-parallel-evaluation-evidence/integrity.json) |

Node v22.22.3；Desktop Electron-as-Node v24.21.0。宿主补测使用应用 ASAR 内实际 Cordis、ToolsService、AgentModel、LlmRuntime 与 storageDomain/JSON 存储服务。模型调用为受控合成流，项目和存储全部隔离。专项覆盖三模型同时派发、两个业务槽占用时仍能并行、相同输入、跨模型伪造拒绝、不可覆盖、不同 root 拒绝、配置下一批生效、启动失败、歧义启动、错误模型、缺失报告、重启、租约过期、记录/ack 中断、主控等待及未经验证不能发布。

整包测试开始后收尾了主控等待工具的已完成结果返回及角色说明，最终 29 项定向回归、19 项宿主补测和两套 12 项 UI 测试覆盖这些收尾改动。源码摘要见 [source-hashes.json](2026-11-29-parallel-evaluation-evidence/source-hashes.json)。

## 安装状态

Desktop 两个已有本地 link 均已核对，直接指向本项目 `bundle` 与 `model-pool-panel`。未重启用户正在运行的 DSH，未改真实业务模型配置、授权、并发限额或任务账本。升级代码需要空闲时重开一次；之后面板保存立即用于后续批次。

实际供应商调用、多模型评估质量及用户当前会话重载后的端到端运行尚未验证。本轮不代表 Android 产品验收通过。浏览器隔离预览标签已关闭，临时服务与项目已清理。

修改前备份：`/var/folders/w7/xt5grzzn099dr8bk18wvfgh80000gp/T/android-multi-evaluator-before-qylqiwv6`。
