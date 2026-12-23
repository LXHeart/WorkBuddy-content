# Android DSH 角色与技能实现

当前有 39 个细分角色、v0001/v0002/v0003 各 39 份冻结技能。新项目默认 v0003；旧项目显式工程升级，详见[方法基线](method-baselines.md)。下方角色表保留 v0001 链接供追溯，新版角色路径由 [v0003 catalog](../../bundle/roles/catalog-v0003.json) 确定。角色是可复用职责模板，实际每次仍派发一个小而可验收的叶子工作包；39 个角色不表示需要 39 个常驻或并行实例。

## 目录和加载

- [角色 catalog](../../bundle/roles/catalog.json)：顶层仅 `schemaVersion: 1` 和 `roles`；每项仅含 `id`、`group`、`skill`、`description`。`skill` 是 DSH 原生技能名称，不是 Markdown 路径或 Agent persona。
- [固定角色定义](../../bundle/roles/definitions-v0001.json)：每个角色独有的输入、方法、产物和边界；用于审查及确定性生成。
- [技能生成器](../../bundle/roles/materialize-v0001.mjs)：只创建缺失的相同版本文件；已有文件内容不同时拒绝覆盖，防止无意原地改写 `v0001`。不是运行时派发器。
- [内容哈希清单](../../bundle/roles/skills-v0001.lock.json)：固定 catalog、共享执行契约、39 个技能及其引用资源的 SHA-256。主控派发应将实际技能及资源哈希与 TaskRecord 绑定。
- [执行契约 v0001](../../bundle/policy/execution-v0001.md)：所有技能执行前完整读取的固定资源，覆盖粒度门、独立质量职责、版本、资源、证据、修复预算及演进边界。
- [模型池快照](../../bundle/policy/model-pool.json)：2026-11-26 的三路由偏好快照、授权复核规则和质量优先的初始选择策略；不含密钥。
- [静态校验器](../../bundle/roles/validate.mjs)：检查 schema、覆盖、frontmatter、唯一名、一层目录、正文段落、相对链接、锁定哈希与模型快照。

每个技能均直接放在 `bundle/skills/<skill>/SKILL.md`，不是按 group 再嵌套一层。frontmatter 仅用原生 DSH 的 `name`、`description`、`user-invocable`；`name` 为唯一 kebab-case，版本写在名中。主控可供用户调用，成员 `user-invocable: false` 但保留模型加载能力。成员由主控选择并加载，不假定 Markdown 会自动变成独立 Agent。

这些格式依据本机 DSH `@deepseek-ai/dsh-skill-filesystem` 随包 README 的 Skill format/Roots 规则核对：只扫描根下一层目录，要求 `name` 和 `description`，每次加载重新读取正文。因此冻结不能只靠版本字符串，必须同时保存不可变内容及引用资源哈希。运行时主控先读取当前 `android_init` schema，以该工具获取本 root 固定主控 release；旧 root 恢复沿用原 hash，新 root 在安全点才选新版本。成员的完整 SKILL 与执行契约由不可变 release 逐字带入 prompt，视为已加载，不依赖成员重读包源目录；正文相对链接只用于源包审计。未引入其他宿主的 agents/frontmatter、命令格式或 profile 设置。

## 角色覆盖

`group` 仅使用 `lead`、`design`、`engineering`、`review`、`qa`、`evaluator` 六值。需求归 `design` 工具组，架构归 `engineering`，裁决归 `review`，候选独立验证归 `qa`。分类用于选择六组受限工具 preset，不限制模板数量。

| group | 数量 | 使用边界 |
|---|---:|---|
| lead | 1 | 唯一用户入口、规划/登记/派发、质量流程和受控发布 |
| design | 7 | 需求、设计、可预览原型，只在指定文档/原型写域 |
| engineering | 19 | 架构与细工程切片、职责内测试、专业整合 |
| qa | 7 | 独立测试/证据及候选验证，业务源码只读 |
| review | 4 | 三审与唯一最终裁决，源码只读、仅提交本席报告 |
| evaluator | 1 | 长期单逻辑实例顺序方法评估与隔离候选提案 |

| 角色 ID | skill / 独有职责 |
|---|---|
| lead | [fused-android-lead-v0001](../../bundle/skills/fused-android-lead-v0001/SKILL.md)：确认引用、粒度门、任务图、独立质量链、修复计数、单交付门与安全换版 |
| requirements-rules | [fused-android-requirements-rules-v0001](../../bundle/skills/fused-android-requirements-rules-v0001/SKILL.md)：业务决策表、规则来源与权限矩阵 |
| requirements-flows | [fused-android-requirements-flows-v0001](../../bundle/skills/fused-android-requirements-flows-v0001/SKILL.md)：单旅程主/异常路径、状态与恢复边界 |
| requirements-acceptance | [fused-android-requirements-acceptance-v0001](../../bundle/skills/fused-android-requirements-acceptance-v0001/SKILL.md)：AC 子断言、可观察预期和所需证据 |
| design-tokens | [fused-android-design-tokens-v0001](../../bundle/skills/fused-android-design-tokens-v0001/SKILL.md)：语义色、字阶、间距、状态和组件映射 |
| design-interaction | [fused-android-design-interaction-v0001](../../bundle/skills/fused-android-design-interaction-v0001/SKILL.md)：单流程输入/反馈、键盘、导航与状态接口 |
| prototype-page | [fused-android-prototype-page-v0001](../../bundle/skills/fused-android-prototype-page-v0001/SKILL.md)：单页可点击高保真原型、模拟状态与走查 |
| prototype-integration | [fused-android-prototype-integration-v0001](../../bundle/skills/fused-android-prototype-integration-v0001/SKILL.md)：唯一原型入口、跨页导航和确认预览 |
| architecture-api | [fused-android-architecture-api-v0001](../../bundle/skills/fused-android-architecture-api-v0001/SKILL.md)：接口族字段、错误、身份、幂等与兼容契约 |
| architecture-data | [fused-android-architecture-data-v0001](../../bundle/skills/fused-android-architecture-data-v0001/SKILL.md)：限定实体、约束、真源、缓存与生命周期 |
| architecture-platform | [fused-android-architecture-platform-v0001](../../bundle/skills/fused-android-architecture-platform-v0001/SKILL.md)：Android 能力、版本、权限与生命周期可行性 |
| architecture-integration | [fused-android-architecture-integration-v0001](../../bundle/skills/fused-android-architecture-integration-v0001/SKILL.md)：依赖方向、边界所有者、接缝断言与架构介入 |
| android-page | [fused-android-android-page-v0001](../../bundle/skills/fused-android-android-page-v0001/SKILL.md)：单页呈现、语义、事件和组件测试 |
| android-state | [fused-android-android-state-v0001](../../bundle/skills/fused-android-android-state-v0001/SKILL.md)：状态机、防重复、乱序、取消和恢复 |
| android-network | [fused-android-android-network-v0001](../../bundle/skills/fused-android-android-network-v0001/SKILL.md)：传输/领域映射、错误、身份接入和适配测试 |
| android-persistence | [fused-android-android-persistence-v0001](../../bundle/skills/fused-android-android-persistence-v0001/SKILL.md)：仓储/会话存取、迁移、缓存与清理 |
| android-platform | [fused-android-android-platform-v0001](../../bundle/skills/fused-android-android-platform-v0001/SKILL.md)：单能力权限/生命周期/版本适配 |
| android-integration | [fused-android-android-integration-v0001](../../bundle/skills/fused-android-android-integration-v0001/SKILL.md)：唯一共享注入/导航/构建接入和工程接缝 |
| backend-endpoint | [fused-android-backend-endpoint-v0001](../../bundle/skills/fused-android-backend-endpoint-v0001/SKILL.md)：必要后端单端点验证、调用与响应 |
| backend-rules | [fused-android-backend-rules-v0001](../../bundle/skills/fused-android-backend-rules-v0001/SKILL.md)：一个业务规则簇、不变量、事务与幂等 |
| backend-persistence | [fused-android-backend-persistence-v0001](../../bundle/skills/fused-android-backend-persistence-v0001/SKILL.md)：限定实体查询、约束、迁移和数据恢复 |
| backend-identity | [fused-android-backend-identity-v0001](../../bundle/skills/fused-android-backend-identity-v0001/SKILL.md)：可信身份、对象级授权、失效和越权回归 |
| backend-integration | [fused-android-backend-integration-v0001](../../bundle/skills/fused-android-backend-integration-v0001/SKILL.md)：唯一服务入口、配置/迁移与隔离联调交接 |
| admin-page | [fused-android-admin-page-v0001](../../bundle/skills/fused-android-admin-page-v0001/SKILL.md)：Android 业务必要后台的一页/组件组 |
| admin-state | [fused-android-admin-state-v0001](../../bundle/skills/fused-android-admin-state-v0001/SKILL.md)：后台表单/列表迁移、校验、取消和陈旧结果 |
| admin-api | [fused-android-admin-api-v0001](../../bundle/skills/fused-android-admin-api-v0001/SKILL.md)：后台接口字段/单位/错误与身份适配 |
| admin-integration | [fused-android-admin-integration-v0001](../../bundle/skills/fused-android-admin-integration-v0001/SKILL.md)：必要后台共享入口与服务/Android 数据接缝 |
| qa-cases | [fused-android-qa-cases-v0001](../../bundle/skills/fused-android-qa-cases-v0001/SKILL.md)：限定用例族、风险与 AC 覆盖、前置和证据 |
| qa-fixtures | [fused-android-qa-fixtures-v0001](../../bundle/skills/fused-android-qa-fixtures-v0001/SKILL.md)：确定合成数据、并行隔离、重置与 Mock 一致性 |
| qa-api | [fused-android-qa-api-v0001](../../bundle/skills/fused-android-qa-api-v0001/SKILL.md)：独立 API 语义/权限/副作用执行及原始证据 |
| qa-android | [fused-android-qa-android-v0001](../../bundle/skills/fused-android-qa-android-v0001/SKILL.md)：单 AVD 租约、GUI 步骤、当前截图和实际读图 |
| qa-seams | [fused-android-qa-seams-v0001](../../bundle/skills/fused-android-qa-seams-v0001/SKILL.md)：跨模块/跨端真实业务路径和父 AC 闭合 |
| qa-evidence | [fused-android-qa-evidence-v0001](../../bundle/skills/fused-android-qa-evidence-v0001/SKILL.md)：来源/哈希/执行/截图/独立性和修复对应核对 |
| review-correctness | [fused-android-review-correctness-v0001](../../bundle/skills/fused-android-review-correctness-v0001/SKILL.md)：冻结限定风险的正确性、状态和并发独立发现 |
| review-security | [fused-android-review-security-v0001](../../bundle/skills/fused-android-review-security-v0001/SKILL.md)：可信边界、权限、敏感数据及可达安全路径 |
| review-testing | [fused-android-review-testing-v0001](../../bundle/skills/fused-android-review-testing-v0001/SKILL.md)：断言/替身/实际执行的有效性和假阳性 |
| adjudicator | [fused-android-adjudicator-v0001](../../bundle/skills/fused-android-adjudicator-v0001/SKILL.md)：逐条争议裁定、缺证和每周期唯一最终验收 |
| evaluator | [fused-android-evaluator-v0001](../../bundle/skills/fused-android-evaluator-v0001/SKILL.md)：长期顺序归因，同时检查父控与子执行，允许 no_change/uncertain |
| candidate-verifier | [fused-android-candidate-verifier-v0001](../../bundle/skills/fused-android-candidate-verifier-v0001/SKILL.md)：独立固定案例/旧版候选等价对照与相关回归 |

## 关键分工与实际权限

所有成员技能明确禁止再委派。即使候选验证需要旧版/候选 fresh 执行臂，也必须由主控通过受控派发组织，验证成员只定义、执行授权检查并核对回收证据。细任务的专业整合者只有一个对应共享入口写者，不能因此把整个模块回收到一个大实例。

完整的实际工具与权限映射见[v0002 能力索引](../../bundle/policy/tool-capabilities-v0002.json)，包含独立验收、对照、验证与评估报告工具。Evaluator 使用 android_evaluation_report；普通成员使用 android_report。父聚合、BUG 预算与执行续跑仍只有 Host 内部 API，不能由提示词推定已有模型工具。文档未写任何猜测参数，要求执行时读当前实际 schema。名称索引和可写范围均是职责约束；是否真正隔离还需六组专用 preset、工具暴露、路径校验和越界拒绝探针证明，不能把文字当权限机制。

执行链明确区分：作者工程自测、独立 QA、同冻结基线三审、唯一裁决、方法评估及候选独立验证。QA、审查、裁决和 Evaluator 不得修改业务源码；review/evaluator 没有任意 shell。QA 只用固定检查与 qaWriteRoots 登记的测试源集/夹具。当前插件尚未接入可信 GUI collector/verifier：没有获准 GUI 通道和实际截图读图，就保留 Android UI/视觉未验，工程测试不冒充 GUI 证据。

主控正文保留确认复用与对应原型确认门、首次派发前粒度检查、按依赖资源并发、单 AVD/同文件互斥、两轮常规修复加一次架构介入、修复未验不重计及单会话单交付门。主控换版只在无活跃子任务的安全点由新 root 接续，成员后续新 attempt 使用 fresh 实例与新包；在途包括紧密修复继续原版本。

## 模型发现证据与初始策略

2026-11-26 本执行会话依次调用 `list_subagent_models()`、provider 查询、provider+model 查询，实际返回：

- provider：`magpie-responses`。
- model：`xingchiapi/gpt-6.1-sol`。
- reasoning efforts：`low`、`medium`、`high`、`xhigh`、`max`。

上述为历史发现记录，后续同日快照已包含三条偏好路由。当前可通过项目 routing 配置调整偏好，并按策略回退当前实际授权会话；显式 routeId 不替换，disabled/角色排除不绕过，不包含账户/凭据。质量为首要筛选，成本/时延次之；默认 `xhigh` 是未基准的初始策略，不宣称已经优于其他 effort。能力标签表示角色匹配意图，不是已完成模型性能验证。每次派发仍要过滤当前会话授权与工具可用性并冻结计划/实际路由；新会话不自动继承本快照授权。只有一个模型也可通过独立实例、职责和证据实现 QA/审查独立，不能宣称多模型交叉验证。

## 自验与可重复命令

从本团队目录运行：

```bash
node bundle/roles/materialize-v0001.mjs
node bundle/roles/validate.mjs
```

生成器可重复执行，相同内容不写入，不同内容拒绝覆盖。校验器读 catalog 和实际技能，检查每角色原生 frontmatter/name/description、唯一名、一层目录、职责段落和方法数量，验证所有正文相对链接及固定资源哈希，并核对可配置路由 schema。它不依赖第三方包或其他宿主安装。

2026-11-26 静态自验通过：39 角色、39 份原生 frontmatter、39 个唯一技能名、全部固定内容哈希与 86 处本地链接一致，主控 android_init 与成员冻结正文加载规则均已检查；详情见[本次校验输出](../../bundle/roles/validation-v0001.json)。静态内容通过只证明角色资产结构和内部引用一致，不证明已安装到 profile、preset 工具隔离、Android GUI 真运行、业务验收或候选自动晋级试点。运行控制器、preset 与入口集成由对应共享任务承担；本任务没有改入口 README、preset/controller/profile 或旧团队。
