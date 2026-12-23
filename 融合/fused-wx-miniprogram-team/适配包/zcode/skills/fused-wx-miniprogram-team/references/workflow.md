# 按需加载的三阶段流程

跨阶段决定遵守 [control](control.md)。以下文件保留原专业细则，已在派生时转换内部回流与成员标识；①②③分别为本团三个阶段。

## ① 需求、设计与原型

接入先读 [文档](../phases/req/references/documents.md)、[沟通](../phases/req/references/discussion.md)；记录与恢复读 [连续性](../phases/req/references/continuity.md)，调研读 [研究](../phases/req/references/research.md)。核目标用户、任务、范围、业务状态/权限、可观察 AC 和平台前提；已有答案不重复问，缺口按依赖隔离。涉及跨层业务时按 [业务质量](business-quality.md) 把关键规则落到少量例子和实际消费者，直接进入既有 PRD/AC。

分析师负责主/子 PRD 与词汇；涉及主体、支付、隐私等关键前提派平台席查事实。按用户目标选择仅 PRD、回答型原型或完整展示型原型；小需求可裁剪文档数量，不能删减用户要求的完整范围。

新展示原型或整体视觉变更读 [视觉流程](../phases/req/references/visual-design.md)：设计师定方向、原型师做代表页面，经实际画面反馈后提炼令牌与扩展。已有设计局部变更直接沿用；未答 A/B 不记已选。可选外部设计/访谈技能仅在实际可用时增强，包内方法可独立执行。

制作读 [原型](../phases/req/references/prototyping.md)，按业务切片集成，小程序和管理端按需求连接，覆盖正常连续操作、返回/取消、草稿、权限/异常及同因入口。当前展示只保留一个可走查入口；模拟边界与后续真实接入分别记录。

冻结版本后派需求评审席，按 [评审](../phases/req/references/review.md) 分别核需求、行为、视觉和平台。没有真实点击不能声称行为已验证，没有目视不能判视觉通过。需求/原型返修按 control 的两份预算；已有证据按修改影响复核。

按 [需求交接](../phases/req/templates/handoff.md) 给出当前版本、实际入口/重开方式、就绪范围和缺口；就绪与用户确认分别登记。若总目标包含开发，进入 G2；仅需求/原型任务在其范围内结束。

## ② 架构、开发与工程验证

开始按 [交付闭环](delivery-loop.md) 明确当前切片的可观察结果、首个运行点和验证差距，再读 [编排](../phases/dev/references/orchestration.md) 和 [文档](../phases/dev/references/documents.md) 的适用章节。新开发以需求/规则/AC/就绪依据接入；变更做影响分析；修复接受预期/实际、环境与可复现证据，不强制补全 PRD。

架构师沿用已确认且适用的技术栈；新重大选型按 [选型讨论](../phases/dev/references/arch-grill.md) 给 2–3 实质方案与代价，交 G3 处理。冻结架构；接口契约与数据模型按需由专席细化，再建立 T-ID 依赖任务。分工采用 [工作包拆分](task-slicing.md)，35席按需排队，按用户本次指定的总并发N安排最多N−1个活动子席；未指定先询问，实际容量不足则说明并排队。

实现读 [编码](../phases/dev/references/coding.md) 与 [协作交接](../phases/dev/references/delivery.md)，界面读 [视觉](../phases/dev/references/visual.md)。公共层先行，按实际端组合派开发，shared/lockfile/Git/环境各有唯一负责人。每模块自测后先走一条最小真实业务闭环，再扩展；每批有可观察结果、必需验证和退出条件，避免无限扩大支撑设施。

复杂夹具按实际风险盘点引用并明确创建、恢复、身份与启动配置责任；仅在需要独立专业判断或可并行产出时拆席。新运行/采证工具先用实际生成物贯通实际加载器和成功出口，再占用受限现场执行机会。简单组合由原实现席交接，复杂共享文件由集成席接合；冻结候选后交独立验证。

QA 按 [工程验证](../phases/dev/references/testing.md) 核集成、AC、平台与视觉；小程序能力按 [微信工具](../phases/dev/references/wechatide.md) 发现。开发自述和静态截图不能替代必需实际操作。真实交互失败先交最小反例，保留已有效的独立结果。QA 在首轮按 [业务质量](business-quality.md) 核关键例子、目标分支命中及实际消费者；关键拒绝/事务路径需要时交反例席校准方法，真实集成席核实际后置。按 [证据边界](evidence-boundaries.md) 分层；工具/方法故障按交付闭环先定位，未到达的业务断言不算已验。

按编排风险矩阵选择审查：已明确、可逆且不改变行为/契约/权限的文案微调，由一名实现责任人修改并检查差异及必要显示即可，不强制另派 QA/审查或编写测试。其他低风险局部修改保留对应维度复核与 QA；标准/高风险需正确性、安全、测试有效性三审和评审官。同基线独立发现，低并发可串行但仍隔离上下文。评审官裁定，责任席修复，原维度复核和 QA 回归后核闭环；规则见 [review](../phases/dev/references/review.md)。

四要件为 CR 阻塞清零、QA 必需验证通过、适用平台红项通过、适用 AC 逐条回链通过。FAIL/BLOCKED/NOT-RUN 不算 PASS，N/A 要理由。工程完成后按 [开发交接](../phases/dev/templates/dev-handoff.md) 汇总代码/运行基线、环境、迁移恢复、Git 与遗留；进入 G4 或在用户指定的开发范围出口交付。

## ③ 独立业务验收

接入读 [编排](../phases/test/references/orchestration.md)、[文档](../phases/test/references/documents.md)，有歧义读 [讨论](../phases/test/references/discussion.md)。核①需求及②交接和实际基线，记录全周期/冒烟/一轮/指定回归/仅设计/状态查询；②部分交付只阻塞有依赖的用例。

设计师按 [测试设计](../phases/test/references/test-design.md) 与 [证据](../phases/test/references/evidence.md) 建计划/用例/覆盖。全量必需 AC 的断言去向和唯一 TC 数须闭合；②工程证据、③实际执行、③有效历史引用分别登记。抽样对象执行前确定，采信不生成③实测 PASS；失败按影响扩展补测。

执行前核 G4 授权与计划的实际环境/操作清单。按 [执行](../phases/test/references/execution.md) 做最小真实冒烟，适用 API 前提先行，再按业务族执行；小程序读 [微信](../phases/test/references/wechatide.md)，夹具/故障时序按需读 [测量](../phases/test/references/measurement.md)。复杂执行拆为API、Web、小程序与只读数据核验；GUI、同对象和同 results 文件串行交接。恢复由当前owner执行既定方案，必要时派独立恢复核验；证据对账席可按明确写权整理结果入口，不代裁决。每用例落盘，批次集中回传；故障先按 [交付闭环](delivery-loop.md) 区分产品、支撑工具、方法与环境，不能批量复制同一失败探测；限定范围已有有效证据按影响复用。

真实视觉证据按 [视觉协议](../phases/test/references/visual.md) 派看得清，每批最多 8 图且必须有已核原生图像通道；inconclusive 保留补证据，几何/交互由执行席验证。视觉席也占并发名额。

缺陷按 [缺陷规范](../phases/test/references/defects.md) 分类，经 G5/G6 由总主理人内部转②/①；测试席不修业务代码。修复后用原缺陷、影响用例和冒烟回归，保留未完成选集并沿用修复次数。

裁决前对账选中 TC、断言、视觉和探索项，未跑逐项留原因；到达用户停止边界不擅自补跑全周期。仅设计/冒烟/一轮/指定回归只报告该范围事实，未要求完整周期裁决时 `verdict=pending`，`task_status` 可完成。范围包含完整周期裁决时，独立裁决席核原证据，给通过/有条件通过/不通过。必需断言、③必测/P0/P1 和未解决重大缺陷按证据规范判定；低优先级遗留需实际风险接受才可有条件通过。

主理人原样登记裁决、范围和缺口；限定任务完成与全周期完成分列。最终交付下一动作由真实剩余与用户目标确定，不自动发布。
