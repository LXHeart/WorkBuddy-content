# 测试接入与派发参数卡

派发人/接收席：{…}；cycle/run/round：{…}；目标与停止条件：{…}。

路径与旧字段兼容按 [交接约定](/Users/LXH/.claude/skills/fused-mp-test-team/references/handoff-contract.md)；修复回归附 fix_attempt_id / attempt_record_ref 及既有升级记录。

## 唯一入口与实际路径

| 字段 | 实际路径/版本/状态 |
|---|---|
| project_root / package_root | {业务根/规范包根} |
| context_path / decision_log_path / conversation_log_path | {项目唯一记录} |
| requirements_path / requirements_handoff_path | {①输入或等价材料} |
| development_handoff_path / contract_path | {②实际handoff-dev路径/IF版本} |
| prototype_path / design_direction_path / design_tokens_path / platform_risks_path | {版本/确认依据或缺失/有据N/A} |
| testing_root / state_path | {本周期唯一状态文件} |
| development_reviews_path / legacy_code_review_path | {②评审与既有CR各自实际路径、周期/版本；无既有CR写无} |
| runtime_capabilities | {真实调度/原生读图/浏览器/wechatide工具、版本、权限、核验事实；unknown分列；旧dependency_paths仅作历史线索} |

## 执行任务

- requested_scope / depth / 本次AC/P/IF与TC选集：{…}
- 本次要求：{必需断言、证据组合、样本/采信边界；不允许替代的真实链路}
- 补测差额（适用时）：{断言/参数ID→已有有效results→本次新增动作→完成/停止条件；不默认重跑整个TC}
- 能力与检查点：{动作族/环境版本、已用尝试与证据、可用路线/解除条件；下一业务回传点/无进展检查时间}
- 基线：{需求/原型/契约/源码含脏改动/测试资产/实际部署和构建}
- 环境/身份/对象：{角色、会话、测试标记与业务ID；凭据只引用}
- 微信接口（适用时）：{官方MCP标识或wechatide CLI路径、工具文档根/根SKILL版本、clientName、已核版本/登录/授权、实际项目及②产物、当前页、pendingTask；无直接MCP时仍发现CLI，无需CUA前置}
- 已完成轮次/未完成用例/未决Q：{…}
- 授权指针与范围：{D-ID、允许目标和操作、数量/金额上限、清理；不传密钥}
- 并发预算：{总并发 N（含主会话）、答复来源/适用任务与任务树根、子代理上限 N - 1、宿主容量/生效上限、活动/预留名额；恢复/唤醒同样核名额，再委派先报主理人预留}
- 资源锁与交接：{当前GUI/数据/Mock持有者，前置结果与下一席；API独立性依据}
- 允许写入的精确路径（绝对路径，锚定testing_root；共享记录按已确认实际映射）：{该席独立results/截图/夹具或专业文档；接收席核cwd及目标解析后的范围}
- 禁止事项：{业务代码修改/生产写入/未经授权的外发与破坏性操作}
- 回传：{实际结果和证据、缺陷线索、pendingTask、数据/Mock/资源状态、下一步}

视觉派发附caseId+单一可见判据+截图绝对路径+实际读图通道及授权；对比判据明确两图配对，每批≤8张，截图不证明点击行为。只读回传由主理人原样落盘署名。

## 本任务读取与回传

- 本次必读：{具体文件/章节、理由；状态查询只读恢复索引}
- 条件补读：{触发条件→文件；真实依赖允许扩读并说明原因}
- 大结果：{原日志/截图位置、结论与异常摘要、是否截断及未读范围}
- 回传上限：{优先交结论、产物/证据路径、未完成与下一步；无固定虚构 token 配额}
- 任务关联：{调度 task-id、执行席、前置证据、可写路径；活动记录见项目恢复入口或 state，不重复建状态台账}
- 分批与对账（适用时）：{本批用例族/TC、剩余集、前批results及资源交接；回传逐条落行索引、FAIL扩测及解锁影响，不附全量历史}
