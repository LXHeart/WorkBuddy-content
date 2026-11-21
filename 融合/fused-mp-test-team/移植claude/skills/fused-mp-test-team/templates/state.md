# 周期状态：{cycle-id}

落盘路径：{testing_root}/cycles/{cycle-id}/state.md；唯一写入者：主理人。
状态是调度索引，原执行记录是事实依据；更新失败先保留材料，暂停后续有副作用操作。
本周期只维护以下一个当前块；更新原位替换，历史链接原件。按 [交接约定](/Users/LXH/.claude/skills/fused-mp-test-team/references/handoff-contract.md) 核重复键/冲突结论、版本/必需指针、统计及下一步；其他职责/周期状态分别引用，不能代换本周期裁决。

~~~yaml
cycle_id: "{TEST-ID}"
development_cycle: "{DEV-ID}"
project_root: "{实际项目根}"
package_root: "{团队包根}"
context_path: "{项目唯一工作共识}"
decision_log_path: "{项目唯一决定台账}"
plan_path: "{当前计划}"
requested_scope: "{全周期|冒烟|一轮|指定回归|仅设计|状态查询}"
scope_version: "{范围与决定D-ID}"
input_baseline: "{本次验收需求/原型/契约/模型版本、范围及确认来源}"
newer_requirements: "{更新版本与差异、未实施/实施中/已实施待验；无则无，unknown不猜}"
prior_evidence_ref: "{原版本与无影响依据的coverage索引；无则无}"
code_baseline: "{commit+工作区改动快照}"
test_asset_version: "{用例/脚本/夹具版本}"
project_type: "{原生|uni-app|Taro|Web}"
mp_artifact_path: "{实际产物路径或N/A}"
deployed_builds: "{小程序/Web/后端实际版本及核查依据}"
environment: "{环境ID/端点引用，无密钥}"
mode: "{real|mock|mixed及边界指针}"
phase: "{planning|smoke-test|smoke-fix|smoke-regress|round-N-test|round-N-fix|round-N-regress|done}"
status: "{active|blocked|completed，周期状态}"
task_status: "{active|blocked|completed，本次限定任务}"
verdict: "{pending|通过|有条件通过|不通过}"
verdict_source: "{裁决人/报告路径/适用范围与基线；主理人原样登记}"
round: "{当前轮}"
last_completed: "{TC/run-id/attempt/证据}"
next_action: "{可直接续跑的具体动作}"
blocked_by: "{原因/负责人/解除条件或无}"
authorization_ref: "{共享台账D-ID/环境/操作范围/限额；unknown不等于授权}"
updated: "{含时区时间}"
~~~

## 活动任务、资源和写操作

| pendingTask/taskId/执行席 | 动作与TC/对象ID | 开始时间/时区/截止或检查点 | 日志/状态/退出码 | 意图/提交/结果是否确认 | 结果已消费与证据 | 恢复/取消条件 |
|---|---|---|---|---|---|---|
| {无则写无} | {…} | {…} | {…} | {unknown先查不重放} | {完成进程不等于已消费} | {…} |

| 资源/会话/数据/Mock | 原值或开始状态 | 当前值/持有者/归属 | 下一席与交接条件 | 恢复/清理状态及证据 |
|---|---|---|---|---|
| {GUI/账号/对象/服务/Mock等} | {…} | {本次新增或既有} | {…} | {完成/未完成/unknown} |

并发预算：{总并发 N（含主会话）、答复来源/适用任务与任务树根、子代理上限 N - 1、宿主容量/生效上限、活动/预留名额及释放条件；续跑沿用 N 并核实际状态}。

runtime_capabilities（桥接与原生视觉能力）：{工具/版本/探测日期/实际通道/授权边界/降级与未实测项}。
能力阻塞索引（仅已遇动作族）：{能力ID/环境版本/动作族→失败证据及已用尝试→影响断言→可用替代及其证据边界→解除/复探条件；换席继承，不逐TC重新探测}。
监测检查点：{当前执行族、最后有效回传、下一业务检查点/无进展检查时间；无新事件不循环全目录巡检}。
执行记录：{本轮web-api/mini文件与历史索引}；未完成用例：{不因回归清空}；本轮未选：{…}。
未决Q-ID与跨团同步：{影响AC/IF/TC、负责人、解除条件}；证据待复核/采信撤销：{范围与理由}。

## 轮次落行对账（也可索引到本轮report同表，主理人维护）

核对时点/范围版本：{批次回传、冒烟出口、派裁决前}；选集唯一TC数N：{…}；模块小计/去重：{…}；五态合计：{与N一致}。判据/探索未编号为TC者单列，不加进N；证据来源仍按断言分列。

| 计划项/TC或判据/探索标识 | 本轮选中/未选及依据 | 最新五态或证据来源/有效性 | results的run/attempt/行或章节、判定回传指针 | 缺口/责任人/下一步或解除条件 |
|---|---|---|---|---|
| {每条可核；不只写区间摘要} | {选中项未跑留NOT-RUN，不事后移出分母} | {五态；未选引用标②采信/③历史并附审核，不伪造运行} | {截图不代替视觉判定} | {无则写无} |

冒烟出口：{适用必需项逐条PASS的results指针；失败/未验只阻塞依赖集}。
FAIL触发采信撤销/扩测：{FAIL锚点、规则、受影响候选及已引用集、撤销/补测或无影响依据}。
夹具/数据/门禁解锁事件：{事实/时间、原BLOCKED受影响全集→逐条补测结果或具体余量；解除不自动改PASS}。
限定停止边界已到：{未完成事实/后续归属；对账完整不等于验收通过}。

## 有效修复尝试与升级计数

按 [交接约定](/Users/LXH/.claude/skills/fused-mp-test-team/references/handoff-contract.md) 对齐②原记录；本表为索引，不复制第二份修复事实。

| e2e_bug_id / development_bug_id | fix_attempt_id / attempt_record_ref | 修复基线/diff | ③回归run/结果/原证据 | 连续失败/累计失败及来源 | architecture_escalation_ref | user_decision_ref / 当前阶段/下一步 |
|---|---|---|---|---|---|---|
| {…} | {同一次去重} | {…} | {无修复/环境重试不计} | {unknown先核对} | {已用记录路径/未用/unknown} | {D-ID或无/unknown；阶段与下一步} |

连续2次有效修复失败升②、累计3次升用户；换编号/周期不重置已用升级层级。只有完整周期达到通过/有条件通过才done；限定任务完成保留周期实际状态。
