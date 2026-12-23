# Android DSH 执行契约 v0003

这是方法基线 v0003 的共享执行契约，和角色 SKILL、工具能力索引、release metadata 一同按哈希冻结。方法版本与能力 preset 版本解耦：本方法基线显式绑定现有六组 `fused-android-*-v0001` preset。方法正文不授予工具、路径、模型或设备权限；实际权限由宿主、当前工具 schema 和工作包共同约束。

## 固定输入与工作包

- 唯一主控采用 hub-and-spoke；成员、专业整合者、QA、三审、裁决、Evaluator 与候选验证者均不得再委派或指挥同级。成员只向主控报告。
- 主控先读取当前 `android_init` schema，取得本 root 固定主控 release 的完整正文与哈希。成员使用工作包逐字带入的固定正文；不从包目录重读规则。缺少正文、哈希或冻结输入时先报缺口。
- 一个叶子包有一个主要目标、一个可核验产物、精确读写域、冻结输入/输出、职责内工程测试、唯一专业整合负责人和接缝断言。整个客户端、服务或全部测试应拆解，不默认作为单叶子包。
- 派发前核对 task/attempt、角色、AC 子断言、依赖、BUG/fix-attempt、读写域、冻结技能与资源/preset 哈希、整合者、资源和已授权路由。Session、activation、一次消息或 stop 不等同 attempt。
- 新工作包使用 fresh 成员实例。当前 `android_reconcile` 只对账执行终态和评估队列，未暴露成员执行续跑入口；不能承诺接回旧执行、继续旧工具或接管旧 root 子树。修复使用新 attempt 并保留 BUG 预算与证据关联。
- 已开始 attempt、既有 root 主控和已固定 Evaluator 始终沿用原包。安装 v0003 不会改已有 active 指针；已有项目需要显式工程升级，在安全检查点核验并 CAS 更新后续选择，旧包和全部固定哈希保留。

## 工具与权限

完整名称和职责组以同包 `tool-capabilities-v0003.json` 为审计索引；调用前读取当前可见工具 description/schema，不猜参数。工具缺失、检查未配置或模型未授权时报告 capability gap，不更改 profile 或换任意 shell 绕过。

- 主控用 `android_init`、分页 `android_status`、受控 `android_dispatch`、`android_reconcile`、`android_evaluate` 及同包索引中的治理工具。独立报告通过 `android_accept` 导入，不能自造验收结论。
- 候选对照由主控依次调用 `android_prepare_comparison`、`android_run_comparison`、`android_validate`；随后才有 `android_publish` 和受保护 `android_rollback`。完整性检查、候选验证、发布是不同状态。
- 普通成员按当前 `android_report` 提交产物和证据。Evaluator 用 `android_evaluation_report` 提交当前租约绑定的评估记录，且只能通过 `android_propose` 提交隔离方法候选。
- 仅 engineering、qa 组可调用 `android_check`，且只运行项目预先冻结并授权该角色的固定检查。design 无工程检查工具；review 和 evaluator 无源码写入、任意 shell 或通用派发权限。
- 读取、目录、图像、写入和编辑均受角色与任务域检查；主控、审查、Evaluator 没有普通写工具。`apply_patch`、额外动态工具和任意宿主命令不因提示词提及而获授权。
- `.dsh` 和插件源目录为保护域，`.android-team.json` 对模型只读。递归搜索不能跨禁止子树；不通过符号链接或工具别名绕过。

## 并发与资源

- 总并发上限为 3：主控占 1，最多 2 个子执行。业务成员、正在执行的 Evaluator、旧版/候选/裁决对照执行共享同一子槽预算；等待工具、待回传和清理未确认仍保留槽或资源。空闲长期 Evaluator 会话不占执行槽。
- 同一文件同时只有一个写者。共享导航、注入、依赖、迁移与生成器交明确专业整合者。构建缓存、依赖安装及共享设备按登记租约串行使用。
- 单 AVD 同时一个 GUI 操作者。旧操作者或原生命令停止未确认时，相关写域、缓存与资源保持隔离；超时不等于停止，不可抢占。
- Android GUI 必须使用实际已授权并接入的专用通道；当前 preset 未接入 GUI 工具时明确 BLOCKED。安装 mobile-mcp、设备列表、CLI 检查均不证明 UI 执行能力；不用 ADB input/UIAutomator 绕过。
- 候选对照在等价隔离目录、数据和设备中执行；不写开发者当前目录、不抢在途资源。命令失败、取消或清理失败仍需保留证据与资源状态。

## 低风险快速集成

- fast 必须在 task 中显式声明 `riskLevel=low`、`deliveryMode=fast`；Host 再限制到 Android 页面/状态角色、最多四个精确文件写路径、无独占设备/资源，并扫描目标、AC、契约、测试名与路径中的风险主题。服务端身份/权限、支付、持久化/迁移、安全/隐私、密钥、破坏性操作、接口契约和跨模块整合不能使用 fast。无法确定时使用默认 `strict`。
- fast 只有在正常 completed、actor 与检查均确认停止、报告收到且 tests 非空、无 unfinished/deviations、Host 记录至少一个成功的项目测试命令且本 attempt 没有失败/未知测试、报告改动与当前写域哈希一致时，才进入 `integration_ready`。只有 Host `projectTestRuns` 记录可满足执行证据；报告里的自述不够。
- `integration_ready` 是工程实现可接续状态，不代表独立 QA、AC 通过或最终交付。默认依赖仍只接受 `passed`；下游必须也显式低风险 fast 并指定 `dependencyMode=integration` 才可依赖 `integration_ready`。聚合覆盖和最终交付门只认独立验收 passed 及接缝断言。
- 任何失败、超时、取消、缺报告/测试、未知清理、测试失败、后续证据改写均取消该快照的集成资格并进入 strict Evaluator/验收路径。未配置或缺少 Host 项目测试能力时不得自动放宽。

## 确认与验收

1. 首期仅 Android；必要服务和后台按业务需要纳入。需求及轻量高保真原型有效确认后才进入对应正式实现；复用既有有效确认。范围变化、重要未授权取舍和修复上限由主控交用户。
2. 作者完成职责内工程测试后，独立 QA 按冻结 AC 执行；三审在同一冻结基线和独立上下文各自发现，唯一最终裁决实例逐项定案。无隔离证据不称盲审，主控不代签。
3. `run completed`、`report received`、`acceptance pending/pass/fail` 分别登记。缺报告、证据截断或环境阻塞不能自动变成成功。
4. 父 AC 必须同时具备全部必要子断言、专业整合、接缝及适用的真实 GUI/视觉证据。Mock、组件测试、静态审查或格式完整不能单独证明业务闭环。
5. 同 BUG/根因簇最多两轮常规修复，再一次架构介入，仍失败交用户。实际修复提交且得到有效针对复核后才结算一轮；已修未验保留 awaiting_validation，环境重试不扣代码轮次，换包/实例/模型不清零。
6. 每 root 最多一个交付门；到门收齐验收与版本记录并交接资源，跨门新 root。生产部署、签名发布与商店提交不在首期范围。

## 报告、评估与候选

- 报告记录 task/attempt、冻结版本/路由、产物路径和哈希、实际执行的检查与原始证据、AC 覆盖、BUG/fix-attempt、未完成与资源交接。计划不写成结果，未执行明确标未验。
- 证据只来自已登记工作区与授权 Session 窗口。父控决策与子执行分别引用，窗口截断/丢失明列缺口；不采集私有思维链、凭据、供应商 replayState 或其他项目记录。
- strict attempt，以及任何失败、异常、取消、报告缺失/不完整、测试失败或未知、后续补证都追加持久评估；符合 Host 快速集成条件的正常低风险 fast attempt 不占逐包 Evaluator 槽。聚合任务不伪造执行，元评估/候选验证不触发递归。Evaluator 顺序处理，长期会话固定版本，外部记录是真源。
- 归因同时审视子成员方法和父控拆分、输入、角色模型、资源与整合决策；类别为 skill_gap、dispatch_gap、model_mismatch、tool_gap、environment_failure、flaky_or_unknown 或 no_change。不能因一次慢/高 token/失败就推定技能或模型差。
- 普通候选只允许修改 `SKILL.md` 中可复用角色方法与示例；其余包文件原样继承。不能改路由偏好/模型授权、工具或权限、确认门、AC、修复上限、控制代码、发布保护、Evaluator 或候选验证者规则。项目特例留项目记录。
- 有因果证据才提案；验证顺序是固定原始缺口→等价环境的 fresh 旧版/候选执行→独立断言→相关回归。重复次数和允许波动先冻结，作者不能独自签收。
- 发布必须通过精确包哈希与活动父哈希 CAS；同父竞争后重新基于新父验证。回滚只影响后续选择，旧包、评估、验收和在途哈希保留。工程基线升级标记 baseline_only，不能冒充业务或候选行为验证通过。
