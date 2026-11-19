# ZCode 开发过程、取证方法与审阅边界

审计日期：2026-11-17；本文时间统一为 Asia/Shanghai。

## 1. 取证方法

只读打开 `/Users/LXH/.zcode/cli/db/db.sqlite`，以项目准确目录筛选 session，按 parent_id 关联后代；以 message/part 的 role、可见性、时间和 part ID 恢复用户指令、主理人回复、派发、Skill 加载及关键规范读取。没有启动 ZCode 新开发任务或重放历史写操作。

索引覆盖 601 个项目会话：CC Helper 209，y-2 392。2026-11-01 起有 29 个根会话，其中 22 个直接调用三团；恢复了 24 条三团 Skill 加载输出。主过程聚焦 11 月 3～16 日的需求走查、开发、独立测试、修复与回归链。另选 7 个关键子任务核派发/回传，未全读全部子任务工具日志。

文件：

- [提取脚本](/Users/LXH/claude/WorkBuddy-content/融合/fused-mp-tooling/history/2026-11-17-two-project-audit/extract_evidence.py)、[补充提取脚本](/Users/LXH/claude/WorkBuddy-content/融合/fused-mp-tooling/history/2026-11-17-two-project-audit/extract_details.py)
- [session 索引](/Users/LXH/claude/WorkBuddy-content/融合/fused-mp-tooling/history/2026-11-17-two-project-audit/sessions-index.json)、[根会话指标](/Users/LXH/claude/WorkBuddy-content/融合/fused-mp-tooling/history/2026-11-17-two-project-audit/session-metrics.json)
- [子任务索引](/Users/LXH/claude/WorkBuddy-content/融合/fused-mp-tooling/history/2026-11-17-two-project-audit/child-session-index.json)、[后代聚合指标](/Users/LXH/claude/WorkBuddy-content/融合/fused-mp-tooling/history/2026-11-17-two-project-audit/runtime-statistics.json)
- [真实入口加载索引](/Users/LXH/claude/WorkBuddy-content/融合/fused-mp-tooling/history/2026-11-17-two-project-audit/loaded-prompts-index.json)、[49 次关键规范读取索引](/Users/LXH/claude/WorkBuddy-content/融合/fused-mp-tooling/history/2026-11-17-two-project-audit/runtime-reference-evidence.json)

导出正文保留原 session/part ID，便于回查 SQLite。已省略识别出的凭据字面量；这些为本地审计材料，不是对外发布包。数据库只读连接不会修改历史；提取结果是采样时快照，后续新会话不在此表。

## 2. CC Helper 的过程链

| 时间/会话 | 观察到的过程 | 本次判断 |
|---|---|---|
| 11-03，d95258aa / a7177bc0 | 需求与原型修改、变异门禁长时间运行，多次加载 req 团 | 门禁状态与交互正确性是不同问题；不能用进度或静默推断完成 |
| 11-04，2852a167 | 用户指出自行点击已发现多处问题；走查发现原型模块暴露方法与 onclick 调用不一致等，报告 25 处文档问题、17 处原型修复 | 历史真实交互缺口；当前 req 已补规则，重点应验证执行效果 |
| 11-13～15，2c91294e | 需求转生产代码、IA/统一设置/模块接入、QA/三审/修复；主会话含后代 26 会话、4,760 工具调用 | 有真实分工和核证；开销不宜单凭调用数断言为浪费 |
| 11-15，80f6bc92 | 独立验收发现趋势页缺设置入口；执行期间有配额中断和恢复 | 独立测试有效发现开发阶段遗漏；配额规则已在后续版加强 |
| 11-15～16，01178381 / 41163338 | 修复趋势页入口并跑项目闸门；续接后交回独立验收 | 最新源码已有绑定，不能再报“入口缺失” |
| 11-16，2b57bb33 / 44b224b8 | 5 TC/24 断言定向回归，复裁 66 TC/104 AC 通过，随后②行政关单 | 有完整回流链，应保留历史通过结论及其版本 |
| 11-16，424dfd44 | 新需求调整至 2026-11-16-4；S-1 选择待用户答复；原型与实现本轮未动 | 下一版需求与上轮已验实现应显式分列 |

代表记录：[真实走查](</Users/LXH/claude/WorkBuddy-content/融合/fused-mp-tooling/history/2026-11-17-two-project-audit/session-text/sess_2852a167-904a-4db6-89fe-76b35ee822bb.md>)、[开发](</Users/LXH/claude/WorkBuddy-content/融合/fused-mp-tooling/history/2026-11-17-two-project-audit/session-text/sess_2c91294e-0860-4f58-a96a-3c63ee8c6c34.md>)、[独立测试](</Users/LXH/claude/WorkBuddy-content/融合/fused-mp-tooling/history/2026-11-17-two-project-audit/session-text/sess_80f6bc92-2e39-47f3-8268-975d7c52bd03.md>)、[回归](</Users/LXH/claude/WorkBuddy-content/融合/fused-mp-tooling/history/2026-11-17-two-project-audit/session-text/sess_2b57bb33-7ef5-46a0-8695-1a5a3594f275.md>)、[新需求](</Users/LXH/claude/WorkBuddy-content/融合/fused-mp-tooling/history/2026-11-17-two-project-audit/session-text/sess_424dfd44-964e-4fc1-b474-a34aa36b0922.md>)。

子任务核验：CC 测试有效性审查员实际发现过草稿测试重载模块导致盲区、变异转红声称缺原始留痕，说明该席有价值；但本次异步读取分类反例仍未覆盖。改进方向是让派发中的测试质量维度更聚焦关键外部适配语义，不是删除该席或统一要求更多变异。见[该席派发/回传](</Users/LXH/claude/WorkBuddy-content/融合/fused-mp-tooling/history/2026-11-17-two-project-audit/child-session-text/sess_subagent_agent_057264b2-d65c-45ec-b0a5-f27d705ffb3b.md>)。

## 3. y-2 的过程链

| 时间/会话 | 观察到的过程 | 本次判断 |
|---|---|---|
| 11-11～13，e9f05755 | 连续恢复开发，多个 STAFF/MENU/PLATFORM/CHECK/旧写域及收尾批，后代合计 110 会话、6,519 工具调用 | 切片内部证据充分并不自然形成下游可执行业务入口；应看总目标剩余 |
| 11-13，87bb477c | 用户要求整体测试；设计全矩阵，Web/API 与小程序执行，裁决指出产品问题、采信映射错误和未落行项 | 独立裁决没有盲信上游 COMPLETE，确实发挥作用 |
| 11-13～15，64e744fd / ddcca2e2 / 1052c67a / 53d890ce | 多批修复与独立回归 | 历史缺陷需按最新状态判断，不把首轮失败当当前仍存在 |
| 11-15，0adc7518 | 补测；配额中断后主理人沿历史先例接管；A-003 执行全量 Maven，记录 7,043 测、2,953F、3,028E、35分23秒 | 工程闸门进入③业务验收是职责执行偏移；这些数字是该轮历史输出，非当前重新实测 |
| 11-15～16，12b8b690 / cafedfa8 | 修复后复核，工程测试资产与若干验收项继续收口 | 分别保留②内部结果和③周期状态 |
| 11-16，d64be334 / 6c38bf9e | QR 单点修复/复测，W-020 FAIL→PASS，周期仍 179P/1F/39B | 局部 PASS 没有覆盖整周期未验证面，表述原则正确 |
| 11-16，9d192624 | DEV-FIX-20261116-02 完成测试资产修复与 manifest 计数桶调整；交用户转③定向复测 | 不代③改判，当前仍待该入口继续 |

代表记录：[开发主链](/Users/LXH/claude/WorkBuddy-content/融合/fused-mp-tooling/history/2026-11-17-two-project-audit/session-text/sess_e9f05755-fec2-4893-aab4-e947100d2466.md)、[首轮独立验收](/Users/LXH/claude/WorkBuddy-content/融合/fused-mp-tooling/history/2026-11-17-two-project-audit/session-text/sess_87bb477c-d75e-4636-8445-02259d67fe20.md)、[CATCHUP](/Users/LXH/claude/WorkBuddy-content/融合/fused-mp-tooling/history/2026-11-17-two-project-audit/session-text/sess_0adc7518-ef5b-41a4-a018-67f07540b488.md)、[QR 复测](/Users/LXH/claude/WorkBuddy-content/融合/fused-mp-tooling/history/2026-11-17-two-project-audit/session-text/sess_6c38bf9e-d439-4c1f-83a3-69273474e02f.md)、[最新开发](/Users/LXH/claude/WorkBuddy-content/融合/fused-mp-tooling/history/2026-11-17-two-project-audit/session-text/sess_9d192624-cdbb-45a2-8c1b-ff9a89485a3c.md)。

两个关键交叉核验：

1. **不是事后拿新版规则指责旧会话。** 首轮测试 `part_mwe7d66i_c4642d95-83f8-4e4f-89c4-0cac9135ecf6`、补测 `part_mwh7e7wu_736d21bf-ca34-418d-a643-ca819fbf0028` 的 Read 输出都含“不做白盒、单测、构建门禁”。实际执行 A-003 又是全套 Maven。对应规则与行为同时有历史证据；若有用户特定覆盖指令应优先，但本次恢复的整体测试请求没有要求由③承担整套单测修理。
2. **没有把内部模拟通过说成真实写入通过。** 初轮验收与设计明确记载 SYNTHETIC 不采信为③ HTTP PASS；开发协议也明确局部信任边界。应优化“内部组件完成→业务交付就绪”的衔接，不声称存在未被证实的虚假 PASS。

独立裁决价值的直接证据：[裁决子任务](/Users/LXH/claude/WorkBuddy-content/融合/fused-mp-tooling/history/2026-11-17-two-project-audit/child-session-text/sess_subagent_agent_015c8e65-6bb9-4344-b33d-7d19c83d90c0.md) 发现编号与内容映射失实、实测与采信重复计数、缺失执行记录。Web 执行席也实际通过 GUI/API 找到历史 table:open 幂等与平台详情缺 import 问题；这些是历史有效发现，不作为本次新缺陷。

**归因边界**：本次精确目录、11 月 1 日后的根会话中，没有恢复到 y-2 直接调用 fused-mp-req-team 的记录。旧 PRD 还有 requirements-workshop 来源。用户描述的使用背景保留，但不能仅凭当前目录名把早期设计、跨宿主过程或全部架构复杂度都归因于 req 团；如要追究特定早期决定，需对应宿主/会话证据。

## 4. 规则版本与加载证据

| 团队 | 当前 ZCode manifest 版本 | 当前静态检查 | 运行证据边界 |
|---|---|---|---|
| req | 2026-11-11-concurrency-v1 | 同步一致 | 本次恢复到一条完整匹配当前入口正文的加载 |
| dev | 2026-11-16-channel-boundaries-v4 | 同步一致 | 六条完整匹配当前入口正文的加载；引用规范可能分时更新 |
| test | 2026-11-16-quota-seed-v2 | 同步一致 | 恢复的历史入口均未完整匹配当前正文，不能以旧任务证明新版运行效果 |

上述匹配算法：移除当前安装 SKILL.md frontmatter，检查正文是否被完整包含于历史 Skill 工具输出；同时存原输出与正文摘要。版本名本身不是每次加载的时间证明；相同入口正文也不意味着全部引用文件相同，因此本报告未修改 manifest 中的 `runtime_verified:false`。

已读 dev/test 的 OPTIMIZATION-20261116.md 并对照当前实现；配额、CLI、种子、视觉来源、AC 核销、证据索引等已补强，不再次列为待实施。历史主理人“用户未答即沿先例推进”的行为与新版等待/授权政策应分时看待。

## 5. 代码与文档实际审阅覆盖

### 源码库存统计

仅统计指定子树、常见源码/配置扩展名；排除 node_modules、dist、target、history/snapshots 等。**统计过并计算哈希不等于全部内容已详细审查。**

| 子树 | 文件数 | 行数 |
|---|---:|---:|
| CC miniprogram（含 tests） | 219 | 53,655 |
| CC prototype | 2 | 16,299 |
| CC tools | 33 | 35,925 |
| y-2 dining-saas/src/main | 440 | 45,019 |
| y-2 dining-saas/src/test | 195 | 41,410 |
| y-2 dining-admin/src | 116 | 24,884 |
| y-2 dining-platform/src | 42 | 7,790 |
| y-2 dining-miniapp/src | 47 | 10,372 |

每个文件含路径、字节数、行数与 SHA-256，见 [source-inventory.json](/Users/LXH/claude/WorkBuddy-content/融合/fused-mp-tooling/history/2026-11-17-two-project-audit/source-inventory.json)。这是本审计自己的扩展名口径，与 y-2 交接“main441/test197”原始 manifest 的选集不同，不能拿总数/组合摘要直接判定漂移。

### 实际阅读/验证范围

| 面 | 本次做了什么 | 没有证明什么 |
|---|---|---|
| CC 文档 | README、恢复点、六模块 PRD 的范围/结构/关键 AC；待办失败保护条款细读；近期开发交接、测试裁决、变更与关键缺陷 | 未逐字审完全部 310 份需求历史 |
| CC 核心实现 | app/storage/todo-store、todo add/detail/index、weight-handoff；相关测试/桩详细读取；overview/ledger 页面、AI/图片错误处理、趋势入口定向抽查 | 未遍历每个页面分支、语音/图片真机与平台返回 |
| CC 测试 | 运行现有693项；读 todo-store/页面桩及相关用例；新增隔离故障复现 | 693绿不代表全部用户旅程或故障模式通过 |
| y-2 文档 | 当前需求体系索引与 PRD 结构、SaaS架构/契约/交接、近期修复和③状态/覆盖/裁决；本地启动信任协议相关文档 | 未逐字审完1980份开发文档及全部历史 |
| y-2 小程序 | HTTP/身份恢复、member/cart/shop store、部分首页/会员页及 API 映射，关键链详细抽查 | 未跑真实小程序登录、支付与所有页面 |
| y-2 管理端/平台端 | shopContext/useContextLifetime、QrSheet关键逻辑、平台 auth/client/router相关路径抽查 | 构建成功和源码抽查不等于所有路由能运行 |
| y-2 后端 | AuthInterceptor/PermissionAspect/ShopScopeResolver、桌台控制/QR物料、区域创建、OrderService下单/计价、幂等切面、PaymentService/PayConfirmTxService/WxpayNotifyService关键路径、Opening本地协议抽查 | 未全面审计全部Java分支；没有并发DB或真实支付验证 |
| 三团 | 主理人源稿、相关引用规范/模板、近期优化记录、安装/快照一致性；真实加载和代表派发 | 未对新版所有角色/能力做新会话全面运行验收 |

### 文档规模（历史库存与去目录历史的统计分开）

| 项目/目录 | 全部 Markdown 数 | 总字节 | 排除 history/snapshots 后数量 |
|---|---:|---:|---:|
| CC requirements | 310 | 10,301,126 | 78 |
| CC development | 49 | 630,465 | 43 |
| CC testing | 34 | 871,198 | 29 |
| y-2 requirements | 237 | 2,205,861 | 52 |
| y-2 development | 1,980 | 143,532,976 | 438 |
| y-2 testing | 48 | 986,535 | 48 |

见 [document-inventory.json](/Users/LXH/claude/WorkBuddy-content/融合/fused-mp-tooling/history/2026-11-17-two-project-audit/document-inventory.json)。排除目录历史后仍可能含旧 cycle/轮次文件，这些数字不是“全部当前需求”或“无效文件数”。保留历史本身合理，问题在当前摘要和必要阅读范围，不建议批量删档案。

## 6. 没有扩大验证的原因

本次任务是找技能优化点，已有静态跨层证据与最小复现足以确认所列问题。全 Maven/全变异不能自动补齐缺失场景，真实数据种子/环境启停还会影响用户现有任务。因此本次止于有据审计与隔离复现，没有改项目判定、创建新业务缺陷单或代替三团启动修复。

统计使用说明：session 数包含主会话与后代，不等于同时并发；tool_usage 的累计持续时间可重叠，不当墙钟耗时；model_usage 累计输入可包含重复上下文/缓存，不当上下文长度或费用。报告没有据这些数字计算节省百分比。
