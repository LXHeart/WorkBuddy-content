**Android DSH 插件团整体审查（2026-11-29，源码 0.1.2）**

结论：细分角色、冻结工作包、独立验收和不可变版本的方向值得保留。目前完成度最高的是编排与保护机制，Android 实际开发能力、评估结果回传及部分业务流程约束仍有缺口。现有测试全绿，不能据此把本包判为已经可完成 Android 产品闭环。

本次阅读仓库规则、当前与历史设计边界、角色定义/生成产物、核心控制器、DSH 适配层、工具作用域、检查监管器、验证发布链、项目配置、模型池服务/面板和相关测试。对 39 个当前角色核对职责与分组，重点检查主控、Evaluator、原型、Android 工程和 QA 的实际能力。未修改插件实现及冻结角色；本次新增本报告与合成复现证据。

**验证与证据**

- 本次重新执行完整测试：289/289 PASS；fail/cancelled/skipped 均为 0；退出码 0；108.271 秒。Node v24.14.1，显式提供本机 DSH 0.2.2-rc.5 包路径，因此官方宿主契约及 preset 生命周期用例实际运行。
- 角色校验：v0001/v0002 各 39 个技能，合计 78 个技能、117 个本地链接通过。
- 新增 5 类定向探针均复现问题。使用真实插件模块、临时项目账本与合成宿主会话；没有真实模型调用、设备操作、Desktop 重启或业务项目改动。探针断言的是当前缺陷，修复后应相应改成回归断言。
- [复现脚本](2026-11-29-overall-review-evidence/probes.mjs)、[复现结果](2026-11-29-overall-review-evidence/probes.json)、[本次测试日志](2026-11-29-overall-review-evidence/full-suite.log)、[静态校验](2026-11-29-overall-review-evidence/static-validation.json)、[源文件哈希及汇总](2026-11-29-overall-review-evidence/summary.json)。
- 本次没有把历史 headless 冒烟、模拟宿主执行或官方服务单测升级为真实 Android 产品验收；原 Desktop 会话重载后的恢复也未在本次验证。

**实际架构**

```mermaid
flowchart TD
  U[用户与模型池确认] --> L[Android 主控]
  L --> A[DSH 适配层与受控工具]
  A --> C[持久任务控制器与共享执行槽]
  C --> W[39 个角色模板 / 6 组权限]
  W --> R[报告与执行证据]
  R --> Q[独立 QA / 审查 / 验收]
  R --> E[按 attempt 和证据修订入评估队列]
  E --> V[长期 Evaluator]
  V --> P[隔离方法候选]
  P --> T[baseline / candidate / judge 对照]
  T --> S[不可变版本与发布 CAS]
  S --> W
  V -.评估结果与新候选缺少主控读取入口.-> L
```

| 层 | 已落地内容 | 评价 |
| --- | --- | --- |
| 角色与方法 | 1 主控、7 需求设计、19 工程、7 QA、4 审查裁决、1 Evaluator；两版冻结资产 | 分工有意义，角色目录不等于每次必须全部派发 |
| 工作包控制 | 精确读写域、依赖、运行/报告/验收分离、资源租约、工件哈希 | 核心状态比纯提示词约束可靠 |
| 宿主接入 | 六组 preset、当前会话模型授权复核、生命周期事件与共享并发 | 已有真实宿主服务测试，值得保留 |
| 工程执行 | 固定检查 ID、文件沙箱、单进程监管和停止证明 | 保护充分，但当前不能承担常规 Gradle/ADB 与 API 网络执行 |
| 方法演进 | 持久队列、租约 fencing、独立对照、发布前复验与父版本 CAS | 发布端严格，输入修订与结果回传仍有缺陷 |
| 项目体验 | 初始化、模型池确认/面板、配置 CAS、显式升级 | 安全迁移已有基础，历史候选/失败恢复会形成长期阻塞 |

**应优先修复的代码问题**

**R1 · P1：JSON 格式敏感字段未被脱敏。**

位置：[evidence.mjs](../../bundle/runtime/evidence.mjs) 第 39–46、55–58 行。正则支持 `password=value`，但 JSON 中字段名与冒号之间有引号，例如 `{"password":"..."}`，不满足现有匹配。探针里的 password、api_key、access_token、secret 四个合成字段全部原样进入 `projectEvents` 输出。该输出会落入过程证据，之后进入 Evaluator 输入；目前只能证明过滤缺陷，没有发现或声称真实密钥已经泄漏。

建议：工具参数优先解析 JSON，递归按敏感键和已知 header 类型替换；非 JSON 文本使用覆盖带引号键名的兜底。对检查输出、报告字段和诊断等其他证据来源统一规定进入持久账本与模型输入的净化边界。回归覆盖嵌套 JSON、大小写、数组、Authorization、含转义引号的文本和非 JSON 日志，避免只修当前四个样例。

**R2 · P1：没有子会话的启动失败无法完成过程评估。**

位置：[adapter.mjs](../../bundle/runtime/adapter.mjs) 第 335–352、453–457、481–484 行。派发失败会登记终态并入队，但 `pumpEvaluation` 在启动 Evaluator 之前无条件读取该 attempt 对应的子会话。供应商在创建会话前失败时，读取必然抛错。探针重试三次后得到 `needs_attention`，Evaluator 启动次数为 0。

影响：设计明确要求失败、取消、缺报告同样接受评估，当前最需要分析的启动错误反而不能被分析。后续未完成队列也会阻碍配置或基线升级。

建议：以持久 attempt 和已取得的父控证据为基础生成评估输入；子会话不存在时记录明确 `gap`、启动错误与观测边界，继续评估并允许 `environment_failure/uncertain`。不把采不到子会话误当 Evaluator 本身失败，不从这个缺口推断旧 actor 已停止。

**R3 · P2：旧评估修订读取当前最新证据，修订标签与实际输入不一致。**

位置：[controller.mjs](../../bundle/lib/controller.mjs) 第 380–382 行；[adapter.mjs](../../bundle/runtime/adapter.mjs) 第 453–457 行。队列只保存修订号和状态摘要，消费时却重新读取当前完整 attempt。探针先入队 revision 0，再追加 QA 证据生成 revision 1；消费 revision 0 时，packet 中的 attempt 已是 revision 1，包含后加证据。

影响：评估记录虽然绑定旧队列 key/fence，却不能解释为“当时这版证据的判断”；积压时多个队列项还可能重复分析同一个最新状态。fencing 解决的是旧 worker 写入竞争，不解决输入快照错配。

建议：入队时冻结可重建的 EvaluationInput 或其内容寻址引用，包含该修订的报告、验收状态、证据集合与事件截止位置；消费只读取该快照。后续证据仍作为新修订处理，保留原有逐 attempt 评估要求。

**R4 · P1：评估结论和新候选缺少主控可读的交接入口。**

位置：[adapter.mjs](../../bundle/runtime/adapter.mjs) 第 278–296、468–473、487–498 行；[scope.mjs](../../bundle/scope.mjs) 主控工具注册。Evaluator 以 `delivery:'caller'` 启动，完成回调内部消费结果；`android_status` 只返回队列摘要及已建 comparison，新候选列表和 EvaluationRecord 正文均不返回。`android_evidence` 只按已登记业务 attempt 取会话窗口，Evaluator 本身不在业务 attempt 表；`.dsh` 又是模型禁止直接读取的目录。

探针生成真实候选记录并提交评估报告后，主控 status 中既没有候选 ID，也没有报告摘要。另核对本机 DSH 0.2.2-rc.5 官方实现：`SubagentActivationSpec.delivery` 明确区分 parent 通知与 caller 返回；`notifySettlement` 对 caller 直接返回；子会话 catalog 仅有身份/名称等发现字段，不携带结果正文。这里的证明是插件接口探针加当前宿主源码核对，尚未做真实模型端到端重放。

建议：提供按 root 授权的分页 evaluation/candidate 查询，状态摘要返回未处理候选 ID；新增结果落账后的幂等通知，重启后仍可查询未处理项。优先让主控能够可靠发现并消费结果，再讨论自动发布策略。候选查询不应扩大主控对原始控制账本的文件权限。

**R5 · P2：派发 schema 接受聚合与 BUG 字段，但运行时改写或丢弃其语义。**

位置：[input-schemas.mjs](../../bundle/runtime/input-schemas.mjs) 第 10–17 行；[adapter.mjs](../../bundle/runtime/adapter.mjs) 第 313–316 行；[controller.mjs](../../bundle/lib/controller.mjs) 第 311–313 行。schema 暴露 `kind:'aggregate'`、coverage、bugId、fixAttemptId，dispatch 却把普通任务统一改为 leaf，并没有把 BUG/fix 字段传给 createAttempt。探针请求 aggregate 并提供不存在的 BUG/fix，实际创建了 leaf 子执行，attempt 两个关联字段均为空，没有触发核心 BUG 校验。

当前文档已经说明聚合和 BUG API 尚未开放，所以不能当作“此前承诺已完成的新回归”；但可调用 schema 仍在暗示这些字段可用，属于应修复的接口不一致。

建议：未接通的字段在模型工具 schema 移除或明确拒绝；另以专用的受控工具登记父任务、BUG 与修复轮次，并把有效修复关联传给 createAttempt。aggregate 只能聚合证据，不能悄悄启动成叶子执行。

**设计优化顺序**

1. **补齐最小可运行的 Android 能力链。** 当前 `process-containment.mjs` 明确禁止 fork、网络与 Mach 查询；`ValidationBridge.verifyGuiEvidence` 在运行时构造中没有接入。应实现独立可信构建/设备后端，支持固定 Gradle 操作、构建缓存、设备租约、取消与停止证明，再接可信 GUI 采集与验证。网络/API 验证也需明确独立能力。原型预览同样需要真实入口及受控浏览器/预览通道。先让一个小功能完成确认→实现→构建→设备交互→独立 QA→裁决，并覆盖一次失败恢复。

2. **把业务流程约束接到可执行状态。** 保留 39 个细分角色，按需求选择必要角色。补确认记录/冻结基线、父 AC 聚合、BUG 轮次、QA→三审→唯一裁决的关联及最终交付记录。现在很多要求仍依赖主控记住提示词；`accept` 的角色 allowlist 包括全部 QA/review，不构成最终交付阶段的完整门禁。区分“产物可供 QA 检查”和“已独立验收可作为后续实现依赖”，避免所有依赖都只能 `passed` 而迫使主控在依赖图外手工排程。

3. **补恢复和候选终止操作。** 不明停止状态继续保留租约是正确的，应增加经宿主认证的恢复检查与交接入口。正常持有命名资源的任务也需要可操作的交接流程。候选需要明确 rejected/abandoned/superseded 路径和比较 attempt 重试设计；当前升级守卫会检查 `rejected`，发布器却没有对应拒绝 API，失败比较也不能在原槽覆盖。保留历史和证明，不依赖手工改 JSON 解锁。

4. **让能力不足在派发前可见。** 为工作包声明必需检查、设备、网络和预览能力，登记时匹配当前 capability profile。无能力应提前返回可解释 blocker，减少派发后才让成员发现必需工具不存在。`selfTests` 目前只要求非空字符串，应区分固定检查 ID、可审查的人工断言与不可用检查，并把实际执行证据关联回来。

5. **按测量结果优化上下文与持久化。** 当前 android-state 角色正文为 1,830 UTF-8 字节，而每次还注入 10,003 字节的共享契约/完整能力索引，未计工作包与证据。Evaluator packet 再携带完整 attempt/release/历史 evidence 和一份额外事件窗口；JSONStore 每次写事务都同步序列化整个 state 并 fsync。建议先测 10/100/500 attempts 的状态大小、读写耗时、队列延迟与实际模型输入量，再做按组生成的冻结能力摘要、不可变 release/证据按 hash 引用、分页和归档。这里有结构性增长来源，尚无本次真实性能退化或 token 成本结论。

6. **降低维护风险。** 将 adapter 拆成 business lifecycle、evaluation lifecycle、comparison lifecycle 与 status/query；统一终态集合、哈希口径和宿主查询适配。保留冻结 v0001/v0002，新方法或能力契约走新版本。代码中多处一个物理行包含完整状态迁移，应先格式化可变工程代码，让错误路径和事务边界容易审查。为实际模型工具入口加异常链路测试，避免只测试核心 API 或在测试中直接调用模型无法使用的内部方法。

**建议的验收里程碑**

| 顺序 | 可交付结果 | 完成标准 |
| --- | --- | --- |
| A | 修复 R1–R5，接通评估结果查询 | 五个反例改为回归测试；失败启动可评估；旧 revision 不读新证据；主控在重启后仍能找到结论与候选 |
| B | Android 构建、设备及恢复后端 | 真正运行一个最小 Android 试点，验证取消/重启/设备交接及不可伪造证据 |
| C | 业务阶段与交付门闭环 | 从确认引用到父 AC、BUG、独立质量结果和唯一交付记录均可查询、可拒绝无效流转 |
| D | 性能与长期运行维护 | 有测量基线后优化存储和提示词；历史记录、在途版本与授权边界保持可追溯 |

这些调整沿用已有的细粒度职责、长期 Evaluator、逐 attempt 评估及不可变发布方向。应先解决主控能够推进和验收真实 Android 工作的问题，再扩展更多自动演进能力。

复验探针：在团队目录执行 `node docs/validation/2026-11-29-overall-review-evidence/probes.mjs`。完整测试仍使用 README 中命令，并设置实际安装的 `DSH_PACKAGE_ROOT`，否则官方宿主用例可能跳过。
