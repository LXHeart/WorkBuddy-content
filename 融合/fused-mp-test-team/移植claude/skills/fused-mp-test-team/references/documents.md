# 文档规范：唯一入口、编号、基线与写入责任

## 接入与唯一恢复入口

业务项目沿用①②已有的唯一 WORKING-CONTEXT、决定台账和沟通记录；从②交接读取实际路径。默认入口为 docs/requirements/WORKING-CONTEXT.md，决定台账为 docs/requirements/history/decisions.md。只有项目确实没有入口时才创建一份。不要新建 docs/testing/WORKING-CONTEXT.md 作为第二权威源；既有测试入口只保留指针，旧决定合并时保留来源且不丢内容。路径冲突先核对，只暂停依赖冲突事实的工作。

本团队档案根 WORKING-CONTEXT.md 仅记录团队设计过程，不是业务项目的恢复入口。主理人在项目共享入口登记测试段落，使用 [接入与派发模板](/Users/LXH/.claude/skills/fused-mp-test-team/templates/dispatch-brief.md)：

| 字段 | 内容 |
|---|---|
| project_root / package_root | 被测业务项目根 / 团队规范包根 |
| context_path / decision_log_path / conversation_log_path | 项目唯一记录入口 |
| requirements_path / requirements_handoff_path | ①需求与交接实际路径及版本 |
| development_handoff_path / contract_path | ②实际交接（默认 handoff-dev.md）和 IF 契约版本；dev-handoff 是逻辑称谓，不据此猜文件名 |
| prototype_path / design_direction_path / design_tokens_path / platform_risks_path | 原型、视觉方向/令牌、平台风险的版本、确认依据或有据 N/A |
| testing_root / state_path / development_cycle / cycle_id | 默认测试根、当前周期状态路径及关联 DEV 周期 |
| development_reviews_path / legacy_code_review_path | {②评审与既有CR各自实际路径、周期/版本；无既有CR写无} |
| runtime_capabilities | {真实调度/原生读图/浏览器/wechatide工具、版本、权限、核验事实；unknown分列；旧dependency_paths仅作历史线索} |

项目根与包根不可混淆；缺档案不等于不适用。仅非①等价输入才拆 REQ 条件；不强制复制外部 PRD。

路径默认值、旧字段兼容与跨团修复记录按 [交接约定](/Users/LXH/.claude/skills/fused-mp-test-team/references/handoff-contract.md)；先核实际文件，不凭字段名猜版本。

## 默认产物目录

~~~text
docs/testing/
├── test-plan.md
├── test-cases.md
├── coverage.md
├── acceptance-report.md
├── bugs/E2E-BUG-{模块}-{序号}.md
├── cycles/{cycle-id}/
│   ├── state.md
│   ├── report.md
│   ├── inputs/code-review/{review-id}.md
│   ├── rounds/{smoke|round-N}/
│   │   ├── results-web-api-{run-id}.md
│   │   ├── results-mini-{run-id}.md
│   │   └── report.md
│   ├── screenshots/{round}/{case}/{attempt}/
│   └── fixtures/                    # 仅本周期已授权测试资产；夹具登记与还原语句成对存放
└── history/                         # 旧当前稿、变更原因、周期归档；决定只引用共享台账
~~~

当前稿唯一完整更新，历史写入 history；切换周期先归档旧当前稿及裁决依据，旧 rounds/证据不覆盖。一个测试根同时只维护一个当前周期，切换由主理人登记，不能让两周期抢写根目录。按交接约定核同周期state无重复键、报告无第二套当前结论，版本/必需指针/下一步齐备、统计与原明细一致；冲突回原证据核对，不按最后一段猜。其他团状态分别引用。只创建实际需要的文件。

## 编号与追溯

| 编号 | 规则 |
|---|---|
| F/AC/view/D/P/Q/C-ID | 沿用①；P-ID 纳入适用风险追溯，Q-ID 只表示未决 |
| IF-ID | 沿用②契约；HTTP/云函数/事件按实际类型 |
| E2E-TC-{模块}-{序号} | ③用例主键；主理人分配、设计师使用，停用不复用 |
| E2E-BUG-{模块}-{序号} | ③缺陷主键；用户转交后记录②BUG-ID；无另设临时号 |
| TEST-{业务对象}-{日期}-{序号} | ③周期，对齐一个②DEV交付周期的适用跨端范围；同一未解决缺陷回归不重开 |
| run-id / attempt | 运行标识在周期内唯一；每次执行或重试追加，保留失败；计数不等于修复轮次 |

每 E2E-TC→F/AC/P/view/IF，非界面需求不强造 view，缺对应 ID 留空并保留实际依据。②TC 映射记录原路径+旧编号→③用例，仅用于追溯、采信审核和差异定位；不表示③重跑②测试。

周期固定记录 DEV-ID、需求/原型/契约/模型版本、源码快照（有脏工作区须含改动摘要，不能只记 HEAD）、测试资产版本、实际构建与部署标识、环境与 Mock 边界。证据失效及采信按 [证据规范](/Users/LXH/.claude/skills/fused-mp-test-team/references/evidence.md)。

## 写盘编码核验（有要求或疑似乱码时）

只对本次要求UTF-8的文本文件核验，不扫二进制或把合法其他编码误判为缺陷。可先用`rg -n '�' -- <明确文件>`定位U+FFFD，再用Python对原始字节严格解码（`Path(path).read_bytes().decode("utf-8", errors="strict")`），记录文件及失败字节位置；替换字符可能是有意示例，严格解码成功也不证明没有乱码，仍须核上下文和版本差异。iconv单独报错不直接裁定内容损坏：保留错误，交叉核字节、编码声明与严格解码结果，不未经定位归因macOS/ioctl，不以忽略错误方式重写原文件。

## 文件所有权

| 文件/内容 | 唯一写入责任 |
|---|---|
| 接入映射、项目工作共识/决定/沟通、state、编号分配、周期/轮次汇总 | 主理人 |
| test-plan/test-cases/coverage | 设计师；收到执行事实后更新当前覆盖 |
| results-web-api、对应截图及授权测试夹具 | Web·API 执行席 |
| results-mini、对应截图及授权测试夹具 | 小程序执行席 |
| 缺陷单 A/B、生命周期与跨团映射 | 主理人据成员事实登记，不改写专业观察 |
| 缺陷单 C、acceptance-report 专业结论 | 裁决官；主理人原样保存并署名，不并发改写 |
| 视觉判定 JSON | 视觉席只读回传；主理人原样存入对应证据记录 |

同文件不同区也串行移交。裁决官回传 verdict 后由主理人写 state，附裁决路径/人/基线，不让裁决官越权写 state。只读或工具受限成员完整回传，由主理人原样代落盘，注明作者/保存者。

派发时将testing_root解析为项目实际绝对路径，缺陷单、results、报告、截图和夹具的写入目标均以此锚定。接收席先核cwd及目标解析后仍在获准范围，嵌套cwd不改变目标；项目共享记录按已确认context/decision路径写入。Markdown证据指针可用可解析的相对路径，写入和回传时核文件实际存在且位置正确。

## 记录、恢复与变更

执行记录用 [results](/Users/LXH/.claude/skills/fused-mp-test-team/templates/results.md)，每完成用例、阶段切换、异常或派发回传时落盘并更新 state；写操作提交前先记录操作意图、对象/业务幂等标识和 pendingTask，返回后补真实结果。无法写入时暂停进一步有副作用操作，保留未落盘材料与恢复步骤。

恢复顺序：共享工作共识→当前计划与 state→最后一次执行/写操作和 pendingTask→实际部署、Mock、资源与对象状态→核对未完成用例→继续。state 是索引，原始执行证据是事实依据；冲突按证据校正并记录原因。结果不明先按对象 ID/业务号查询，不能直接重放。旧字段缺失标 unknown，不能推断授权或通过。

实质变更：记录 D/C-ID→定位受影响 AC/P/IF/TC→更新完整当前稿与版本→history 写原因/影响→登记证据待复核→更新恢复指针。需求冲突按 [讨论协议](/Users/LXH/.claude/skills/fused-mp-test-team/references/discussion.md)，不按实现错误弱化断言。迁移/恢复严格区分方案与实际执行。

## CR、凭据与授权

②开发评审按 development_reviews_path 引用当前周期原件，保留 R/AD-ID 与基线；既有 miniprogram-code-review 输入按 legacy_code_review_path（通常 .e2e/reviews/）和原 review-id/版本只读收档；同名新版本另加版本后缀，保留原件。引用 CR review-id+关联 R/BUG 与实际 AC/TC，没有对应不伪造；静态发现仅为设计与风险线索，不转执行 PASS。fullstack-e2e 的 .e2e/ 保留其原协议，③只在自身目录写入，不双写状态。

凭据仅用环境变量文件路径、密管引用或环境预置；不在聊天、报告、日志中粘贴密钥值。授权权威记录在共享决定台账，state/派发只放指针与适用范围摘要；已授权范围沿用，变更环境/操作边界重新核对。归档截图、响应和日志前脱敏，未完成不能填“已脱敏”。

## 恢复检查点与运行任务

阶段切换、实质回传、压缩前或中断时更新既有恢复入口，不另建记忆库：当前目标/范围/输入及代码构建版本、有效授权指针、未答问题、已用修订/升级计数、进行中任务、已完成但尚未消费的回传、实际副作用/待核写入、资源持有者、证据失效与具体下一步。不能预知自动压缩时逐次落盘仍有效；旧摘要缺字段写 unknown。

恢复先核真实文件和对象、部署/Mock/资源状态，再消费已完成回传，再续未完成任务。完成的进程不等于结果已核读；unknown 写入先查询对象/业务号，不能重放；授权与计数不因换会话、换编号或模型而重置。当前工作记录、项目历史和个人偏好分作用域，不自动写全局记忆。

恢复入口同时保存 [并发预算](/Users/LXH/.claude/skills/fused-mp-test-team/references/concurrency.md) 的用户总并发 N、答复来源/任务树根、子代理上限 N - 1、宿主容量/生效上限和活动/预留名额；续跑核真实占用，不清零或默认扩大。

活动任务在原恢复入口/state 的表内登记：task-id/执行席、动作与依赖、开始时间/时区、截止或检查点、日志路径、运行状态、退出码、结果是否已消费、实际副作用与恢复/取消条件。短命令前台；长且可恢复、无交互依赖的任务才用宿主真实后台能力。无后台能力时有界等待并保留可恢复句柄，不伪称后台运行。重型任务与 GUI 按单栈和资源规则串行；后台化不授权更多并发。

有自动完成通知则等通知；否则按预计耗时安排有界检查，出现新输出/超时再处理，不高频空轮询、不重复启动同一任务。到截止先核进程、日志和副作用，决定继续/取消/报告阻塞；不猜测完成，不擅停他人任务。只能在真实可监测时承诺定时通报，无法唤醒时如实报告监测限制。

时间戳用可信当前时钟并写时区，不能从模型知识推测今天。业务截止时间/测试固定时钟与执行时间分开记录；超时使用宿主计时器或单调计时能力，缺失如实写不可得。相对日期涉及规则时转换为明确日期并核对业务时区。
