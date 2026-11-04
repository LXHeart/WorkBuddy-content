# 六项规则修正 · 2026-10-31

依据：D-U15 / D-A06。范围限定整体审查F01～F06，保留十席、选型grill、两轮后既定升级层级，未安装。

## 修改映射

| 审查项 | 主要落点 | 同步内容 |
|---|---|---|
| F01 | references/documents.md、orchestration.md | 实际路径映射、唯一恢复入口、各入口最小输入、风险缺失与N/A区分 |
| F02 | references/review.md、角色adjudicator/qa/三审 | 源码/测试/契约责任路由、原维度技术复核、QA回归、证据关闭 |
| F03 | references/testing.md、templates/test-record.md、dev-handoff.md | 方法分层、五态结果、版本/环境/证据、必需验证门槛 |
| F04 | templates/api-contract.md、arch-grill.md及架构/开发/安全角色 | HTTP/云函数/事件分支、身份/调用准入/业务权限分层 |
| F05 | 新增references/runtime.md、templates/dispatch-brief.md | 能力矩阵、报告落盘、真实宿主映射、独立上下文与污染处理 |
| F06 | documents.md、orchestration.md、review-round.md及角色 | cycle-id、BUG/TC与R/AD命名空间、轮次和升级、证据失效/恢复 |

README、工作共识、来源摘要和关联模板同步当前口径。模板正文的历史表改为history指针，避免与唯一当前稿冲突；不改变历史台账原条目。

## 历史保护

修改前27份Markdown完整保存在 `snapshots/2026-10-31-before-six-rule-fixes/`。快照是非当前稿，内部跨档案相对引用按当时原目录解释，不作为安装包或当前链接验证对象。原始2026-10-30沟通和决定条目保留；决定台账仅追加本次依据。

## 官方核验

2026-10-31核验腾讯云官方《在微信小程序中调用CloudBase云函数》与《访问控制》：微信调用可取得平台身份上下文，调用规则有入口适用范围；本次据此拆分契约分支和权限层次，不硬编码SDK/策略版本。
来源：`https://docs.cloudbase.net/recipes/add-cloud-function-wechat-miniprogram`；`https://docs.cloudbase.net/cloud-function/security-rules`。

## 验证状态

本轮完成静态检查与下列情景走查，结论仅针对规则是否有明确出口，不代表真实团队执行通过。

- 当前32份Markdown（不含历史快照），74个本地Markdown引用均可解析，代码块闭合。
- 10个角色ID与文件名一致且唯一，均链接实际运行规范。
- 当前规范/角色/模板中未残留本次识别的旧冲突措辞和未分周期评审路径；历史原文保留。
- 27份修改前快照SHA-256逐份一致；决定台账只追加，2026-10-30原沟通未改。
- 本次修改26份现有文件，新增5份：runtime、dispatch-brief、test-record、本变更记录、本次沟通。未创建安装目录，未提交或推送Git；档案根本身不是Git仓库。

| 情景 | 文档走查结论/依据 |
|---|---|
| 原样接续req-team | documents接入表指向既有requirements工作共识，先发现后创建，不另建根目录入口 |
| 无PRD的明确缺陷/仅咨询 | orchestration入口表分别允许缺陷预期或问题约束；不受全新开发完整输入门槛阻塞 |
| 审C报缺测、开发只说已修 | review路由缺测给QA，关闭需原维度复核与同基线适用回归，回执本身不能关闭 |
| 手工通过/静态读支付回调 | testing允许有真实证据的手工用例；静态核对不能证明回调执行，审C按方法而非自动化文件数判定 |
| HTTP方案与云函数方案 | api-contract有各自分支及事件分支，小程序/管理端身份分别定义，不强加HTTP域名/token |
| 三审无Write或并发不足 | runtime允许完整回传原样落盘和信息隔离分批，不能虚称写入能力/并发/技术隔离 |
| 他审污染或中途换代码 | 干净上下文重审、新基线标记及attempt后缀保存旧证据；做不到就标限制，不虚称盲审完成 |
| 同模块第二次变更/跨会话恢复 | cycle隔离，原R/AD跨轮保留、BUG与需求Q分离，恢复已用轮次和升级标志 |
| 两轮失败及终局失败 | orchestration唯一状态规则：两轮→一次架构升级→用户裁决→终局；仍不满足四要件保留BLOCKED/PARTIAL |
| 联调先升级、后续CR再受阻 | 同周期已用正式升级不重置，常规架构咨询/DISPUTE不误计升级；受影响旧PASS标待复核 |

走查中补充了报告重出的attempt命名和正式升级标志，防止覆盖失败证据或重复获得升级额度。宿主内真实派发、工具执行、信息隔离及实际业务验收仍未验证，安装后必须实测。
