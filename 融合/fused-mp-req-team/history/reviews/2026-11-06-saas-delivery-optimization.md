# 2026-11-06 · SaaS 长会话复盘与需求团优化

版本：`2026-11-06-saas-delivery-v1`。授权：D-U16 / C-20261106-saas-delivery。变更：CHG-DESIGN-010。

## 证据范围与当前现状

指定会话 `01a1a735-cc80-75c0-b0f0-eae70a22317d`，标题“复核 y-2 与 yshop-drink 差距及优化建议”。会话工具分页读至结束：4页、17个回合。核读全部用户消息和最终答复、需求原型阶段公开进度，前置开发阶段只用其目标/交付边界；未逐条审全部命令原始输出。取证摘要见 [会话摘录](2026-11-06-saas-delivery-evidence/thread-excerpt.json)。

该会话从差距复核转入“先付款出餐”开发，之后用户要求完整 SaaS 模块，再显式调用需求团制作整体需求与原型。当前维护不继承旧开发执行授权。只读定向核对 y-2 的当前交接、前三轮评审（含第二轮原型补充）及订单 AC；未修改业务文件或重新执行原型，以下问题以原记录为证据，不冒称本轮复现。

| 观察 | 原证据 | 处理与限制 |
|---|---|---|
| 制作扩展到51视图，需求初审仍发现功能语义和连续操作遗漏，原型冻结后集中发现权限、财务等共用逻辑问题 | `y-2/docs/requirements/saas-overview/history/reviews/REQ-SAAS-20261105-01-round-1.md`、`round-2-prototype.md`及公开进度 | 前移可裁决需求与首条跨端业务链，按切片集成；不能断言所有返工都由提示词造成 |
| 158条父AC为4 REVISE、154 NOT-VERIFIED、0整项PASS；已有作者24段与独立8段GUI局部证据 | 同目录`handoff.md`、`round-3.md`、F-SAAS-11-AC-07/09/10 | 保留父ID，按独立结果拆检查点并明确验证层；不减少原要求，不把历史AC重写成已通过 |
| 需求一次返修计1/2，原型首次集中返修又计2/2，最终四项遗留因上限停止 | `round-1.md`、`round-2-prototype.md`页首、`round-3.md`与最终答复 | 需求/原型各自有限预算，原型行为与视觉共用；旧周期只记历史事实，升级不自动重启原任务 |
| 同来源不同类别草稿覆盖、券失效静默改价、自取完成态仍有堂食动作 | `round-3.md`的R001-A/B、V06-E | 抽取身份/对象/类型、确认前变化、状态适用动作；具体业务策略不复制进通用技能 |
| 新增字母样例ID后正常下两单得到NaN，第二详情错指第一笔 | `round-3.md`的R006；该记录含独立隔离及GUI证据 | 场景工具纳入模型契约，加载后继续正常创建和回看，不靠重置遮蔽 |
| 冻结后两条CSS变更覆盖同名manifest，评审额外核差异；中断后预览进程退出，收尾恢复服务 | `round-3.md`输入说明与最后回合命令/进度记录 | 冻结输入留原件，增量说明证据有效性；交接前核当前入口/资源，给可恢复启动方式 |

完整业务路径前缀：`/Users/LXH/claude/y-2/docs/requirements/saas-overview/`。这些只作为维护证据，没有把业务项目本地路径写入运行规范。

## 修改范围

- documents/feature：业务语义覆盖、稳定检查点、规则审读/原型模拟/真实接入分层。
- prototyping与相关成员：业务切片、共享模型所有权、不变量、演示数据连续操作。
- review/lead/reviewer：按对象记录集中返修，报告序号与返修脱钩，旧记录迁移与上限不重置。
- runtime/continuity及交接模板：不可覆盖的冻结输入、按差异沿用证据、预览检查、单一当前恢复点。
- README、版本配置及本维护档案记录同步更新；未改共享生成器逻辑与其他团队规则。

## 备份、同步与验证

修改前 `team_package.py --target all --team req`：ok、三宿主零差异。备份 [manifest](../snapshots/20261106T020959Z-saas-retrospective-before/manifest.json) 记录173份源/安装/快照文件与718份非目标及业务证据文件哈希。既有未提交改动按此基线保留，不能用Git差异全部归为本轮修改。

本轮验证已完成，结果如下：

- 两个干净上下文的独立情景演练均完成，主理人核读全部7份产物；8项行为观察符合预期。完整三端请求保留、需求1/2与原型0/2正确分离；AC父项保留与局部证据分层；旧周期停止没有因升级重启；必要GUI/平台可行性缺口仍阻塞；冻结差异与预览恢复未伪称完成。见 [场景核读](2026-11-06-saas-delivery-evidence/scenario-assessment.json)、[完整交付演练](2026-11-06-saas-delivery-evidence/case-delivery/handoff.md)、[恢复演练](2026-11-06-saas-delivery-evidence/case-recovery/decision.md)。实际读取的隔离生成包及原输入均已归档，运行规范在试跑后未再修改。
- 共享工具70项回归通过，7.394秒；见 [日志](2026-11-06-saas-delivery-evidence/package-tests.log)。未修改生成器逻辑或新增仅匹配措辞的测试。
- 已通过已有生成器同步三宿主安装与快照：ZCode 26、Claude Code 28、Codex 26个文件（安装与快照合计）；见 [同步结果](2026-11-06-saas-delivery-evidence/package-apply.json)。清单哈希重新生成，安装配置沿用。
- 最终只读检查：29份源Markdown、106条源本地链接；每宿主60条安装链接，全部有效；三宿主零差异，错误为空，`runtime_verified=false`。见 [包检查](2026-11-06-saas-delivery-evidence/package-final.json)。Codex技能 quick_validate、5个成员TOML解析和 git diff --check 均通过。
- 718份非目标及业务证据文件哈希未变；配置仅req版本变化，见 [完整性核验](2026-11-06-saas-delivery-evidence/integrity-check.json)。本轮源差异单独保存在 [source.diff](2026-11-06-saas-delivery-evidence/source.diff)，避免将先前未提交修改归入本轮。
- 当前工作共识已收口，两个情景任务都已完成且结果已消费。没有继续原业务任务或修改其四项遗留。


## 验证边界

本轮维护面向技能的决策与交付机制。机械校验不证明完整专业链；隔离情景验证不等于制作和走查真实多端原型，也不证明已减少耗时或token。原业务会话四项遗留不因技能更新关闭。
