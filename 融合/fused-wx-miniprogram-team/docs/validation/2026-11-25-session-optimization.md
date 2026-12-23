# 2026-11-25 会话驱动的技能优化

依据用户指定会话 `01a208a9-7fbd-7112-ac76-c6393babab5b`（标题：继续执行任务并启用5路并发）及其引用文件。用户本次明确当前模型总并发3、最多2个子智能体，并要求尽量细分职责。本次优化技能，不续做 y-2 业务，不改变该项目的终局结果或授权。

## 会话事实与修改对应

| 会话/证据定位 | 已观察事实 | 本包调整 |
|---|---|---|
| turn `01a20f44-2ffc-78f0-917a-3ba0d8dd93e2`，item `msg_0223406cf427e7bd016b05f78d3f4487d0b9a6d1318437ab3d` | `fixture_final_restore_identity` 同时负责恢复与身份 | 拆身份、数据关系、夹具创建、恢复实现；共享文件串行集成 |
| [终局裁定](/Users/LXH/claude/y-2/docs/development/callback-cart-status-20261121/acceptance-unblock/reviews/obs-real-fixture-20261123/final-check-adjudication.md:22) | 恢复检查连续补引用，终局仍漏多态审计目标 | 数据关系席先盘点实际写源，恢复作者消费同版清单；不只依赖外键 |
| [repair-1测试有效性](/Users/LXH/claude/y-2/docs/development/callback-cart-status-20261121/acceptance-unblock/reviews/obs-real-fixture-20261123/repair-1-testing.md:20)、[终局测试有效性](/Users/LXH/claude/y-2/docs/development/callback-cart-status-20261121/acceptance-unblock/reviews/obs-real-fixture-20261123/final-check-testing.md:19) | 保护条件恒真或删除事务保护，既有QA仍PASS；断言被候选catch吞掉 | 独立反例席提前核断言边界与局部负控；真实集成QA单列，不增加全仓变异门 |
| [终局裁定](/Users/LXH/claude/y-2/docs/development/callback-cart-status-20261121/acceptance-unblock/reviews/obs-real-fixture-20261123/final-check-adjudication.md:21) | 单独运行证明职责改善了AD-011；真实启动仍未执行 | 保留专门运行配置席，静态、离线、真实进程证据分层 |
| turn `01a20ed7-0af3-7790-8560-0eead2d5c0dd`，message `msg_03ead8db644ff8a5016b05d93fb91887d19339998dc254d4a3`、fileChange `exec-a21593b4-bdb8-44bf-ac4c-c70d9e196231` | 修复席429后root接手fixture实现 | 主理人保存检查点、缩小原专业席续跑包，不默认补位作者；不能认定并发导致429 |
| 首turn `msg_18eab0da41a50d7800002bc7`；终局turn相关恢复记录 | 续跑有残留服务、storage和临时包，后续完成恢复 | 执行owner与只读恢复核验分开；未知写先查对象，不从头重放 |
| 最后turn `01a2100b-08dc-7c43-bf1c-e75afbec325c`，`exec-5b686b89-d946-4ea3-805b-d1de56704528` | 收尾同步9个状态入口 | 证据对账席按指定写权批量同步；唯一主入口，其余必要摘要与链接 |
| 同候选作者22项、QA8组通过，repair-1三项AD仍未关闭；终局只关闭两项离线范围 | 总通过数不能说明必需断言通过 | 按断言/基线/方式记录结果，原维度复核按影响收窄；保留有效三审 |

## 新版分工与调度

35个可派发角色＝原19＋本团16个细分角色（需求7、开发19、独立验收9）。每个新增角色有唯一源稿、独立ID与Codex TOML，并进入可重建清单；原19中的宽职责增加路由边界。

当前默认总并发3、子席上限2，支持更小预算；旧会话5并发不能扩大当前模型上限。用既有任务表登记ready/running/blocked/done、输入基线、依赖、文件/现场owner与检查点；就绪才占槽。三审和其他专业工作分批轮换，作者不能换头衔审自己，成员禁止再委派。

源稿为 [主理人](../../提示词设计稿/wx-lead.md)，按需规范为 [拆分](../../references/task-slicing.md)、[并发](../../references/concurrency.md)、[证据](../../references/evidence-boundaries.md)。简单任务不要求启动35席、另建文档或完整门禁。

## 维护与安装边界

本团sources.lock仅移出已接管为本团源规则的shared/concurrency，其他83项上游哈希逐一保留且匹配。16个本团源稿进入产物清单source_files，不混入上游锁；生成器验证ID/来源唯一、路径闭合和无再委派工具。

三宿主适配包可重建；本次只同步Codex已安装件。ZCode实际安装及移植zcode快照保持原版且逐一核对，原三团与原始档案不写入。修改前完整本团/Codex备份在 `docs/history/20261125T214025-two-slot-specialization/`。

## 验证与安装结果

- 工具测试28/28通过，覆盖可重复生成、来源变更拒写、路径/符号链接、角色配置、安装漂移守卫、时间记录与幂等；[测试日志](2026-11-25-tests.log)。
- 构建检查0差异，35份Codex TOML可解析；实际安装142文件哈希全部一致、791处引用闭合；安装后二次检查 planned_changes=0、record_changed=false。见 [安装记录](codex-installation.json) 与 [验证数据](2026-11-25-validation.json)。
- 独立上下文6个场景推演覆盖旧并发5、两槽占用/未注册角色、QA假绿、429未知POST、终局停止与纯文案微调。首轮发现阶段旧并发询问冲突，已在生成器源适配修正；纯文案原需3席也收窄为单一实现责任人，定点复核通过。保留已有缺陷和高风险独立复核。见 [行为检查记录](2026-11-25-forward-check.md)。
- 通用代理显式加载新增反例QA角色，在隔离临时目录实际运行：原测试在删除保护时仍PASS；独立测试正式候选3通过，删除保护的隔离副本2失败/1通过，原输入哈希不变。这里只验证该角色的一次局部执行与测试方法敏感性，未代表真实数据库。见 [报告](2026-11-25-role-probe/report.md) 和 [原始运行证据](2026-11-25-role-probe/probe_results.json)。
- 302个受保护上游/ZCode安装与快照文件前后哈希一致；原三团未写入。技能格式与差异空白检查通过。

版本 `2026-11-25-specialists-v2` 已于2026-11-25同步到Codex。新增专用角色在新会话中的自动注册仍 NOT-VERIFIED；真实小程序/数据库全流程本次 NOT-RUN。当前会话的专用角色列表仍为旧19，通用代理显式加载新正文的局部实测与自动注册严格分列。
