# docs 文档和连续性

## 五项维护原则

1. 同一规则一个权威位置：需求、接口、测试互相引用，不到处复制正文。
2. 当前文档是完整有效版本，历史变更单独保存，不靠读者拼接补丁。
3. 文档随阶段形成：需求写业务，开发补工程，测试写实际结果，不预造空文件。
4. 按模块/业务切片分批交接，完整请求范围和剩余项一直保留。
5. 原型确认、开发完成、测试通过、用户最终确认分别记录。

## 目录与责任

业务项目根的 docs 是所有开发支撑资料和原型的统一位置。已有 docs 结构可映射复用，唯一工作共识若已有路径则保留并从 docs/README 引用，不制造第二份权威状态。小项目合并，复杂项目按模块拆，不按表机械建全部文件。

| 默认位置 | 内容 | 责任人 |
|---|---|---|
| docs/README.md | 当前文档、原型、开发和测试交接入口 | 主理人 |
| docs/WORKING-CONTEXT.md | 唯一恢复点、范围/版本/决定索引、进度/阻塞/下一步 | 主理人 |
| docs/decisions.md | D-ID确认、选择、变更与来源索引 | 主理人 |
| docs/requirements/overview.md | 产品全景、本期范围、平台顺序 | 分析师 |
| docs/requirements/modules/{module}.md | F/AC、流程/字段/状态/权限/异常 | 分析师 |
| docs/requirements/business-rules.md | 共用术语与规则 | 分析师 |
| docs/design/interaction.md、visual-guidelines.md | 交互与设计令牌 | 设计师 |
| docs/design/prototypes/ | 一个当前入口及资源，模拟交互 | 原型师 |
| docs/design/handoff.md | 走查入口、版本、模拟边界与确认 | 主理人汇总各席产物 |
| docs/development/architecture.md、api/、data-model.md | 选型、系统结构、契约与模型 | 架构师 |
| docs/development/environment.md | 运行/构建/测试环境 | 指定工程师 |
| docs/development/tasks.md | 任务依赖和进度 | 主理人汇总 |
| docs/development/reviews/{cycle}/ | 三审发现与定向复核，裁决另列文件 | 各审查席/裁决官 |
| docs/development/handoffs/ | 实现范围、基线、已验/待验 | 工程师提交，主理人汇总 |
| docs/testing/plan.md、cases/ | 范围、用例与AC覆盖 | QA |
| docs/testing/defects/ | 复现、修复与回归完整链 | QA记录，各作者分别回执 |
| docs/testing/cycles/{cycle}/ | results、证据、阶段验收 | QA执行，裁决官写验收 |
| docs/history/ | 旧版、沟通摘要和变更过程 | 各原责任人 |

源码和可执行工程测试按工程标准目录保存，docs只放说明/证据/索引；调试APK留构建目录并在handoff引用。不得把数据库、缓存、依赖包或密钥纳入docs。

## 编号与版本

保留项目已有编号，缺时采用 F功能、AC验收、VIEW页面、IF接口、T任务、TC用例、BUG缺陷、D决定。首次用时建立映射，不为了格式重编号历史。

每批记录需求确认版本、原型版本、源码（含未提交diff）、测试资产和实际构建/服务环境；后续新需求的待实施状态另列。一个当前摘要原位更新，历史只追加来源；过去PASS与新需求待做可以同时成立。

达到交付门时主理人出具交付报告，归档到该门验收 cycle 的 docs/testing/cycles/{cycle}/（交付门与 cycle 覆盖同一次用户确认范围），末尾必含复盘快报：本次顺利环节、暴露的问题、对技能包源文件的修订建议，无问题一句话留痕；完整复盘记录仍写技能档案（WorkBuddy-content/融合/fused-android-team，运行包不携带其 docs/）的 docs/validation/，修订建议经用户确认后按本团 build+install 管线落地。

TC按用例统计，AC按验收断言统计，重跑次数不增加覆盖分母；各五态合计与本轮选集闭合，完整本期统计另列未选/待验。不要用截图数、文件数或最大通过数表示完成。

## 检查点

每阶段、实质阻塞、重要决定和换会话前刷新工作共识：当前任务范围、确认版本及D-ID、平台门状态、活动角色/写入与GUI、已完成/剩余、修复计数指针、在途副作用、证据、下一步。专业细节留原文档，不全量抄入摘要。长走查、长测试执行等小时级任务按流程或场景批次即时追加记录到对应走查/执行文件（完成一批记一批，含已验项与证据路径），不等整轮结束统一补写；续跑恢复先读该记录定位断点，不只看工作共识阶段表，不重走已验流程。

写入结果未知先查询，不在恢复时重放创建/支付/提交。服务/端口/设备持有权有明确归属，清理需确认无人消费。没有证据就写unknown或待核，不能用上次运行状态推断现在仍可访问。

模板按需读取：[上下文](../templates/context.md)、[需求](../templates/requirements.md)、[设计交接](../templates/design-handoff.md)、[技术方案](../templates/technical.md)、[接口](../templates/api.md)、[开发交接](../templates/development.md)、[测试计划与用例](../templates/test-plan.md)、[执行](../templates/results.md)、[缺陷](../templates/defect.md)、[审查](../templates/review.md)、[验收](../templates/acceptance.md)。

## 多实例记录

按 [并发规范](parallel.md) 在现有任务/检查点记录角色ID、实例任务名、宿主agent-id、工作包、依赖、输入基线、可写文件、资源持有者和整合实例，不另建重复状态库。每个专业类型可多实例，表内“责任人”由实际实例承担，不能只写角色名让多个实例同时改总文档。

实例报告用任务ID区分，聚合报告由指定专业整合实例单人更新；原证据保留，按AC/TC/版本归并而非叠加计数。恢复先核所有在途实例和资源，再接续缺口，不能将已完成未消费的分片重新派发。
