# 包内测试设计方法

由设计师按需读取，不调用 qa 或 fullstack-e2e。流程和阶段以 [编排](/Users/LXH/.claude/skills/fused-mp-test-team/references/orchestration.md) 为准，澄清以 [讨论](/Users/LXH/.claude/skills/fused-mp-test-team/references/discussion.md) 为准，产物沿 [计划](/Users/LXH/.claude/skills/fused-mp-test-team/templates/test-plan.md)、[用例](/Users/LXH/.claude/skills/fused-mp-test-team/templates/test-cases.md)、[覆盖](/Users/LXH/.claude/skills/fused-mp-test-team/templates/coverage.md) 写入本团目录。

## 从依据到断言

读取本次①需求/AC、角色与对象归属、业务状态、原型和平台风险，以及②契约/实际构建/交接限制。保留原 F/AC/view/P/IF，不从代码反推并擅自确认需求；未知验收口径交主理人澄清，只暂停依赖该口径的用例。

每个 AC 拆成可观察断言，写明确前置、真实操作、预期、证据方法、适用环境、身份/数据与清理。断言不能只写“正常”；例如提交成功提示与订单实际持久化分别留证。界面、接口、跨端读取使用同一业务对象；多个 Mock 拼接不证明真实链路。

## 六类覆盖与风险

| 维度 | 适用检查 |
|---|---|
| 正向 | 选定业务主流程、角色入口及最短闭环 |
| 负向 | 非法输入、无权限、超时/断网、失败恢复、重复提交 |
| 边界 | 空/零/最大值及相邻值、长度与日期边界；阈值来自需求 |
| 等价类 | 有效/无效代表样本，记录划分依据 |
| 状态迁移 | 合法路径、关键非法跳转、取消/回退/重入及跨端一致性 |
| 并发与幂等 | 重试/重复点击/重复回调/适用并发写，不产生额外业务副作用 |

按业务影响、发生可能性和可检出性记录风险理由，据此安排深度；无数据不虚构精确分数。鉴权、资金、隐私、对象/租户隔离等高风险不能只有正向。用例优先级 case_priority 与缺陷严重度 defect_severity 独立。权限覆盖适用的同角色跨用户、跨对象和跨租户。

涉资金按已确认 AC/P 覆盖金额精度、退款、去重、对账/告警；无依据但影响验收的风险先记 Q-ID，不静默给产品新增需求。CR 只作风险线索；需求变更依据已确认 D-ID 更新，旧证据按影响范围待复核。

core 覆盖选定主链路、P0/P1 与关键负向/权限/状态；full-matrix 在约定范围逐项映射需求→页面/操作→角色→状态。必需/可选、冒烟与③必测先明确；抽样不能撤销必需项，失败后扩测规则与采信边界见 [编排](/Users/LXH/.claude/skills/fused-mp-test-team/references/orchestration.md) 和 [证据](/Users/LXH/.claude/skills/fused-mp-test-team/references/evidence.md)。

## 接口、视觉与探索

每个适用 HTTP/云函数/事件契约核正常结构、缺字段/错类型、非法参数与错误码、未登录/越权/过期、对象归属与幂等；接口依赖失败只阻塞依赖它的 UI，用其他独立项继续。平台、兼容和无障碍以项目已确认标准及适用端为准，不照搬 Web 专属断言。

视觉断言按 [视觉协议](/Users/LXH/.claude/skills/fused-mp-test-team/references/visual.md) 区分外观、交互和几何；设计阶段指定所需截图与配对状态，无方向基准则登记缺口，不凭个人偏好定失败。

探索性会话记录范围、角色、时间/步骤与证据；确认、存疑、猜测分列。一无所获是有效结果，不为填报告制造缺陷。发现回链已有 AC 或提出待确认口径，按 [缺陷规范](/Users/LXH/.claude/skills/fused-mp-test-team/references/defects.md) 分流。

修复回归选原缺陷复现用例＋改动及依赖影响用例＋核心冒烟；公共组件/契约变更扩大到受影响范围，不仅因为轮数机械全量。未完成的原计划仍保留。用例通过与 AC 满足、②采信与③执行分开，不用单个正向结果覆盖全部断言。
