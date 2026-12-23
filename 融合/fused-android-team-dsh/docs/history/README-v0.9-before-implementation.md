# fused-android-team-dsh：Android 开发主 Agent 设计草案

> 状态：讨论稿 v0.9。仅作架构基线，不是已安装技能或可运行 bundle。
> 已明确方向：首版只做 Android；子 Agent 颗粒度要拆得足够细；主 Agent 控制子 Agent 并按质量优先从模型池选模型；每次执行后由长期评估 Agent 检查子 Agent 与主 Agent 的拆分/输入/派发/资源决策；每次先审过程和结果，有技能候选时再对固定案例复现；验证通过的更新供随后新任务使用，在途任务固定原版本。
> 本轮细化：在职责分类下增加执行专责和细工作包规则，要求首次派发前拆分，明确整合/接缝责任，给出 Android 登录流程示例。具体专责清单与数值参考仍是建议。自动演进范围、主控换版和跨交付门 Evaluator 连续性继续待讨论。
> 隔离约定：不修改 `融合/fused-android-team/`、其移植快照或 DSH profile。
> 核验基线：2026-11-26 重新读取 DSH `0.2.2-rc.5` 随包文档、Host Inspect 与本会话模型发现；profile 状态可能变化。

续接入口：[工作上下文与已确认决定](docs/WORKING-CONTEXT.md)。本轮方案：[首期职责、运行边界与候选验证](docs/design/first-release-boundaries.md)。

## 1. 目标与原则

第一版只覆盖 Android 开发。小程序及更多入口暂不进入设计与实现范围；Android 版本稳定后再讨论扩展。

- 主 Agent 负责理解任务、创建任务图、按角色与模型派发、整合结果并组织验收；专业子 Agent 执行独立工作包。
- 每次子 Agent 执行后评估是已确认方向。一次执行按主 Agent 登记的业务工作包尝试（task attempt）界定，而非 Agent Session 边界；同一个 continuable 子 Agent 后续处理另一工作包时，应建立新的 attempt 和评估记录。每次尝试既评估子 Agent 执行，也检查主 Agent 在任务拆分、输入简报、角色/模型选择与资源安排上的决策；是否据此生成主控技能候选，需有直接证据支持。
- 技能候选验证通过后，可用于随后派发的新任务；已开始的任务固定原技能与角色版本。
- 模型池只含当前会话获准且实际可用的路由；选择策略以质量优先，再比较成本、时延作为次级指标。若现有授权路由不足以满足能力要求，不伪装有多模型可选。
- 本稿的模型池与自更新指选择已配置模型、改进角色提示词/技能/流程和工具适配，不涉及训练或修改模型权重。

子 Agent 充分细分已是用户明确要求；具体专责命名、数量与组合，以及工具隔离、自更新覆盖范围和验证门，仍为待讨论建议。

## 2. 目录建议

将本目录作为 DSH 适配源，不复用现有四宿主生成目录。

```text
fused-android-team-dsh/
├── README.md
├── skills/                         # 配置为 DSH customSkillDirs
│   ├── fused-android-lead-v0001/SKILL.md
│   ├── fused-android-client-v0001/SKILL.md
│   ├── fused-android-qa-v0001/SKILL.md
│   ├── fused-android-evaluator-v0001/SKILL.md
│   └── …                           # 其他必要专业职责；清单尚未定稿
├── presets/                        # Agent persona、工具组合及固定技能版本
│   └── evaluator-v0001/            # evaluator 的版本专属 preset
├── policy/model-pool.json          # 受控路由及任务匹配元数据
├── contracts/                      # TaskRecord 等 schema
├── evolution/
│   ├── records/                     # 只追加的评估记录
│   ├── candidates/                  # 未晋级的技能/路由候选
│   └── releases/                    # 晋级版本、哈希、测试和回滚信息
├── tests/                           # Android 任务回归与候选对照样例
└── bundle/                          # DSH profile composition 的可安装声明
```

`skills/` 本身应作为 DSH filesystem provider 的直接扫描根；每个带版本的技能目录直接放在该根下一层。候选目录应放在不被扫描的隔离位置，验证和发布时再以新版本名加入活动 root。provider 不递归发现任意深度的 `SKILL.md`。角色 preset、工具和 profile composition 由 bundle 管理，不假定 Markdown 文件会自动成为 DSH Agent。[技能发现与 root 规则](</Applications/DeepSeek Harness.app/Contents/Resources/app.asar/dsh/node_modules/@deepseek-ai/dsh-skill-filesystem/README.md:34>)

## 3. Agent 与派发模型

主 Agent 的入口只处理 Android 开发。以原团的需求、设计原型、架构、客户端、必要后端/后台、QA、独立审查和裁决为职责分类，新增执行评估职责；这些分类不限制执行角色数量。用户已明确子 Agent 要拆得足够细：分类下细分页面呈现、状态机、网络适配、持久化、平台能力、整合、限定用例族等专责，每次实例只接一个主要目标、边界明确且能核验的工作包。整块客户端、后端、模块或全量测试不能默认作为一次派发；首次派发前就拆分，不等长实例膨胀才处理。具体专责清单仍是建议，详见[粒度规则与登录拆分示例](docs/design/first-release-boundaries.md#子-agent-与工作包粒度本轮明确要求)。

角色模板、工作包和活动实例数分别管理：细任务按依赖/资源分批执行，单文件和单 AVD 保持唯一操作者；每组任务有专业整合负责人和接缝验收。单一小改动本身可构成细工作包，不机械按函数拆成多个 Agent；主控仍统一派发，成员不再委派。

必须区分两个判断：QA/审查/裁决判断产品和代码是否满足验收；Evaluator 判断执行方法、角色指令及模型路由是否值得改进。执行者不自签独立验收；Evaluator 不通过改技能或降验收标准来把业务失败变为通过。最终角色数与工具组合仍待讨论。

每个子任务在派发前获得：任务目标、冻结基线、依赖、验收条件、可读/可写范围、共享资源所有权、模型约束、锁定的技能版本与哈希、结果报告路径。默认 hub-and-spoke：成员向主 Agent 回报，不自行扩展委派树；同一文件或 GUI 资源有明确的单一负责人。

建议在需要工具组合差异时使用具名 Agent Preset；职责相近的角色可以复用工具 preset，再加载不同角色说明，不要求每个角色各建一份 preset。DSH 的 in-process spawn 可配置 `allowedAgentPresets`，向派发工具增加 `agent_preset` 字段；当前会话的 `subagent` schema 没有该字段，不能假称已能按 preset 选择角色。当前普通 `subagent` 已暴露 provider/model/reasoning_effort 字段。workflow 的 `agent()` 当前不支持逐 actor 选择 preset；提示词可以分配不同专业任务，但这种文字分工不构成工具权限隔离。[子 Agent preset 与模型选择](</Applications/DeepSeek Harness.app/Contents/Resources/app.asar/dsh/node_modules/@deepseek-ai/dsh-tool-subagent/README.md:66>) [workflow 用法边界](</Applications/DeepSeek Harness.app/Contents/Resources/app.asar/dsh/node_modules/@deepseek-ai/dsh-tool-workflow/README.md:28>)

## 4. 模型池与路由

模型池只保存路由 ID、provider/model、能力标签、适用角色/任务、启用状态和受控 fallback 顺序；不保存凭据。示意结构：

```json
{
  "schemaVersion": 1,
  "routes": [
    {
      "id": "code-balanced",
      "provider": "<configured-provider>",
      "model": "<configured-model>",
      "capabilities": ["code"],
      "roles": ["android-client"],
      "status": "enabled",
      "fallbacks": []
    }
  ]
}
```

选择顺序：先以任务所需能力与当前 Session 授权过滤；再优先选择预期质量最高的合格路由，成本与时延作为次级指标比较。无质量上合适的已授权路由时，停止派发并报告能力缺口，不猜测模型 ID。每次执行记录计划路由与 Session 实际使用路由，供事后比较。当前 Host 模型发现只向本会话列出一个路由，需先配置和验证候选路由，才能形成真正可选择的模型池。

## 5. 运行记录契约

### TaskRecord

派发前创建，至少包含 `task_id`、`attempt_id`、`role_id`、角色/技能版本名与内容哈希、parent Session ID、依赖、验收项、基线标识、读写范围、资源所有权、计划模型路由和质量选择理由。为落实细粒度派发，建议另记父聚合任务、执行专责、覆盖的 AC 子断言、输入/输出契约引用、整合负责人和接缝验证项；父任务按覆盖与依赖收口，不能简单把子任务 PASS 相加。启动成功后绑定 child Session ID 与 activation/run ID；启动失败也记为一次执行尝试，不伪造 child ID。重试产生新的 `attempt_id`，同时关联原任务，不覆盖前次记录；同一缺陷的修复计数不因拆包、换实例或新建执行尝试而重置。

### WorkReport

子 Agent 完成时提交，至少包含 stop 状态、改动路径与内容哈希、执行的测试和结果、证据路径、未完成项、偏差、重试次数和阻塞原因。异常退出未提交报告时，由采集器从可见运行记录补记缺失项与证据缺口；不把没有报告当作没有问题。测试结果由 QA 判断，阶段独立验收由裁决实例核证，主 Agent 原样汇总；不把 Agent 自述当作 PASS 证据。

### EvaluationRecord

建议按 `task_id + attempt_id + evaluation_policy_version` 去重；另存 child Session ID、activation/run ID、处理消息 ID 与事件范围作关联。不能仅凭 run/child ID 去重，因为同一 continuable Session 可处理多次工作包和反馈。初评、后续 QA 补证和结论修订以追加记录保存，保留前后证据与归因，不重复发布同一候选。

记录评估模型、当时已知的验收状态、结论类别、证据引用、责任范围（子 Agent/主 Agent/项目输入/宿主环境/无法归因）、建议修改范围、置信度和候选建议。类别至少区分 `skill_gap`、`dispatch_gap`、`model_mismatch`、`tool_gap`、`environment_failure`、`flaky_or_unknown`、`no_change`。用户已确认要检查主 Agent 的规划与派发；但责任无法从事件/输入/结果中区分时记录 `uncertain`，先补证或观察，不将猜测自动改入主控技能。

### SkillRelease

记录版本、父版本哈希、候选 diff、覆盖范围、回归结果、发布时活动版本、晋级时间和回滚目标。发布时比较当前活动父版本并串行更新指向，避免多个候选覆盖彼此；已发布包保持不可变。发布失败或质量退化时将后续新任务指向上一个已验证版本，不删除旧包、不强制替换在途任务。

## 6. 完成事件与证据读取

Host 暴露 `subagent/start` / `subagent/end` 生命周期事件；结束事件包含 child/run 身份、provider、结束状态和最后回答，但不包含完整任务契约或所有工具轨迹。workflow 另有 `workflow/agent-end`，提供 actor label、phase、child ID 和 outcome。

这些事件为 `emit` 通知，不是能等待评估完成的事务钩子。建议以应用层登记的工作包提交/失败作为评估主触发，以生命周期与 Session 事件作采集、补偿和对账依据。尚未实现提交工具，不把这个应用协议当成 DSH 已有工具。

DSH local 子 Agent 可以在同一 Session 继续接收消息。一次 `turn/end`、`subagent/end` 或 `stopReason=completed` 不等于本期产品验收通过；工作包结果状态应与运行状态分开保存。子 Agent 只回一句“处理中”而运行已结束时，该工作包仍为结果缺失，不能自动标成功。

应用协议须将每次派发/继续指令绑定到 task/attempt 和消息 ID，结果提交锁定事件截止序号。采集器按相同边界读过程；异常退出没有报告时记录失败或不完整结果，再入评估队列。队列需要持久状态、去重、可恢复处理和有界重试。重启时对账待处理任务与 Session 结束记录；不能仅靠进程内 emit 监听避免漏评。

`ctx.sessionQuery` 提供 `readSession`、`readEvent`、`traceSession` 等只读服务。直接调用该 trusted Host 服务的插件必须自行限制目标工作区；模型侧 `dsh-tool-session-query` 提供 workspace 授权，但当前会话未暴露该模型侧工具，不能据此断言整个 profile 未安装。优先采用明确工作区与登记 Session 校验的读取路径，并给评估器提供最小事件窗口，不把完整对话复制进学习记录。[模型侧 session 查询授权](</Applications/DeepSeek Harness.app/Contents/Resources/app.asar/dsh/node_modules/@deepseek-ai/dsh-tool-session-query/README.md:43>)

## 7. 自更新与发布门

每次业务子 Agent 执行结束后，由一个长期运行的 Evaluator Agent 评估；失败和取消同样留证，允许 no_change。已核实的技能缺口可生成候选，不要求业务任务先成功。验证通过的候选自动用于随后派发的新任务；不等待整批需求结束，也不切换在途任务的版本。

每次初评检查 TaskRecord、子 Agent 执行证据、diff、已有测试和当时可见验收结果，同时检查主 Agent 的拆分、输入简报、角色/模型派发和资源安排；不重复执行整个开发任务。只有当评估提出技能候选时，才用固定案例独立复现并对照旧版/候选。后续 QA、审查或集成发现新证据时，补记到同一次执行并追加修正归因，避免把“子 Agent 自称完成”当作结果可靠。技能更新原因可涉及主控调度、专业职责指令、任务方法、工具/模型适配或项目约定。评估与技能验证属于元任务，须标识并排除递归评估触发，避免无限自评。

长期 Evaluator 不以自己的聊天历史作为记录真源。调度器持久化评估队列与 EvaluationRecord，并逐次把 task/attempt、证据窗口、技能版本及待评估问题传给同一 evaluator session；每个任务顺序消费，完成后将结果写入外部记录。摘要可帮助连续分析，但不得替代原始证据引用。Evaluator 的权限不包含改写自身当前指令或已发布规则；新任务引用历史记录时只传相关摘要与可追溯 ID，避免无界累积整个开发史。

Evaluator 本身若需要升级：固定 evaluator skill/preset 版本，由独立候选验证流程检查其回归样例；旧实例处理完已接收队列后停止接单，新版本启动并消费后续队列。升级不由 evaluator 自己批准，也不把旧 Session 中的隐式记忆当新版本策略。

用执行复盘分析“指令是否有效、主 Agent 拆分/派发是否合理、工具是否匹配”，不把更新 Agent 理解为训练模型权重。评估记录分别标明主 Agent 与子 Agent 的证据和责任范围，无法区分时先记 uncertain。执行评估 Agent 负责归因和候选修改；独立验证步骤负责复现与回归，具体是否新增固定验证角色待定。评估规则自身是否纳入演进也待讨论，建议先固定最小判定标准。

以下为自动发布门的建议，并非已确认规则：

1. frontmatter、链接、schema、bundle 和版本检查；
2. 复现原始技能缺口，并在相同输入、模型和工具条件下对照旧版与候选；另选相关 Android 回归样例，检查是否引入其他错误；
3. 以独立验收结果为主要依据；格式检查只证明包结构有效。重复执行用于判断偶发性，不以单次表现推定永久提升；观察时间、调用和返工成本，但不为节省费用牺牲必要质量；
4. 候选只修改允许自更新的提示/示例/路由偏好部分，并保存完整 diff 与回滚哈希。

用户已确认验证通过的技能更新供后续新任务使用，在途任务固定原版本。建议将技能正文及引用资源打为不可变发布包；派发记录发布 ID 和内容哈希；角色 preset 若携带版本相关人格/工具配置，也必须以版本化 ID 保存，不原地覆盖正在被使用的定义。

DSH filesystem provider 每次加载会重新读取正文；DSH cold resume 会使用当前注册的 preset 定义，不自动保留重启前旧修订。故仅保存一个版本字符串不够，恢复前应核旧技能包和 preset 身份，缺失或哈希不符时保留检查点并停止错误版本承接。[DSH 子 Agent 恢复约定](</Applications/DeepSeek Harness.app/Contents/Resources/app.asar/dsh/node_modules/@deepseek-ai/dsh-subagent/README.md:135>)

建议旧子 Agent 继续处理原工作包修复时沿用原版本；需要使用新技能或新模型的独立工作包创建 fresh 子 Agent，只交接必要任务资料和代码基线，不将新规则叠加到含旧角色指令的长对话。这里的启用策略仍是实现建议，需用恢复与并行时序验证。模型池授权、项目验收依据和权限的修改不属于普通技能学习候选。

成员换版与主控换版另作区分：已加载旧技能的主控不会因文件更新自动成为新版本；新顶层 root 也不能被默认认为可接管旧 root 的子 Session。首期建议在无活跃子任务且结果/资源已交接的检查点切换主控；要求持续运行时切换则需额外架构。原团跨交付门开新会话与长期 Evaluator 的跨 root 连续性也须一并处理，详见[首期运行边界](docs/design/first-release-boundaries.md)。这些是待确认的实施取舍。

### 发布与并行时序走查（设计示例，非运行试点）

| 时点 | 开发任务 | 学习与版本状态 |
|---|---|---|
| t0 | A 与 B 分别以 client v1 启动，写域独立 | 活动版本 v1 |
| t1 | A 提交结果，B 仍运行 | A 的评估入队；初评不等于 QA 通过 |
| t2 | QA 发现 A 的状态恢复缺陷，按原 BUG-ID 修复 | 追加 A 的验收证据；候选 v2 在隔离代码/模拟器环境对照验证 |
| t3 | B 不受技能发布影响，继续 v1 | v2 通过验证；发布器比较候选父版本是否仍为活动 v1，防止覆盖另一更新 |
| t4 | 新任务 C 创建 fresh 子 Agent，指定 v2 | A 的同一修复尝试不重置计数；B 不被注入 v2 |
| t5 | 恢复尚未完成的 B | 校验保存的 v1 包/preset 后再承接；不能默认使用当前 v2 |

候选验证不能写当前开发者所有的工作区或抢占在途 AVD。多个候选基于同一父版本时，先发布一个；后续候选需合并并重新验证，不能后写者覆盖先发布者。

### 经验适用范围与效果判断（建议）

经验应先归属到当前项目约定、某一角色的方法或通用 Android 开发方法。项目特例留在项目记录；只有出现可复用范围证据，才提升到角色或 Android 技能。新项目不继承旧项目的业务需求、接口、账号或环境常量。

评估既看失败，也看成功过程中的重复搜索、无效调用和可复用方法；允许 no_change。高 token、耗时长或一次失败不能单独证明模型差或技能差，应结合任务难度、输入充分性、工具可用性、返工和独立验收判断。历史数据不足时使用明确的初始路由策略，不声称已经得到了最优模型。

## 8. DSH 基线与未满足项

2026-11-26 的运行基线（后续实现前需现场重验）区分当前 Agent 的可调用工具与 Host 配置目录中单独条目的状态：

- 当前会话确有 `skill`、`subagent`、`subagent_fork`、`workflow`、`list_subagent_models`、Agent Teams 等工具；技能加载与模型发现已实际调用。此前以 Host 某些 `include:*` 条目的 inactive 状态推断这些能力未启用，结论不成立，已撤回；具体生效层尚未定位，也未为此改 profile。
- `list_subagent_models` 在当前会话仅返回一个允许 provider：`magpie-responses`；展开后仅列出 `xingchiapi/gpt-6.1-sol`。这是当前会话可发现的授权路由，不证明 DSH 全部配置或其他会话只有这一模型。多模型池尚未建立，也未进行跨模型派发验证。
- 当前普通 `subagent` 支持显式模型选择，但没有 `agent_preset` 字段；角色 preset 的选择能力仍需另行装配与验证。
- `sessionQuery` Host Service 及相关持久化配置可检视；当前 Agent 未暴露模型侧 session 查询工具。Inspect 只能读契约，不能代为调用业务读取方法；读取子 Session 过程的完整链路尚未实测。
- 当前 Agent Tool inventory 未发现 mobile-mcp。仅能说明本会话没有该工具，不能断言全 profile 或机器没有连接器。

本目录目前包含本设计 README、续接上下文和首期边界设计，没有运行技能、插件、模型池配置或安装件。角色派发、过程采集、自更新及 Android GUI 验证均尚未实现。当前会话可用于子任务的已发现模型只有一个，质量优先的多模型选择还没有运行条件。本轮只读研究派发仅用于核对原团约束，不作为新团队产品运行的验证。

## 9. 实施里程碑

1. 对照原团专业流程，确认 Android 首版需要迁移的职责和新评估职责的边界。本轮已形成[职责与边界建议](docs/design/first-release-boundaries.md)，保留原团确认、审查独立性、修复计数、并发资源及单会话交付门规则，尚未实施。
2. 在本目录建立 DSH skill root、Android 主 Agent 与必要子 Agent；固定所有技能版本，不改旧目录。
3. 配置并验证获准的模型路由，以质量为首要目标；单模型阶段先验证派发和记录，不声称已有模型池优化。
4. 接入每次执行后的过程/结果评估和幂等记录，先在隔离副本上验证候选。
5. 验证候选版本、回归门、后续任务生效及在途版本固定，随后启用无需用户审批的自动晋级和回滚机制。
6. Android 版完成并运行稳定后，再单独讨论小程序入口。

## 10. 待讨论

- 首期自动演进的允许范围：建议可更新成员/主控方法与提示；权限、模型授权、验收门、发布保护及 Evaluator 自身规则另走独立变更。具体边界尚未确认。
- 主控自身换版：成员新工作包选新版本不等于当前主控已经切换；同 root 消息约束下，安全检查点换主控与持续运行时替换决策实例是不同方案，尚未选定。
- 原团跨交付门要求新会话；长期 Evaluator 是否以同版本新实例加持久记录保持连续，还是要求跨 root 保持同一 Session，需要明确，不能静默替换用户的长期实例选择。
- 充分细分方向已明确；[首期职责与工具方案](docs/design/first-release-boundaries.md)中的职责分类下专责清单、六组工具配置、证据队列和验证门，以及 mobile-mcp 的目标会话可见性和操作权交接，仍待评审与运行验证。不能把原来的十四类职责当作执行角色上限。
- 候选对照需选定具体 Android 样例、冻结验收和判定标准；本轮已列十二个机制验收场景，尚未执行。只在有候选时做固定案例独立复现的方向无需重问。
- Android 单入口稳定后再讨论小程序入口，本轮不提前设计或实施多入口。
