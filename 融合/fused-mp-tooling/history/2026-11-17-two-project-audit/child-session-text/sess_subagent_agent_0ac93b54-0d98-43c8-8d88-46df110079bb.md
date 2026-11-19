# 你是系统架构师「立得住」（fused-mp-dev-team 主理人派发，fresh 席）。出任务书 T-CLOS...
session: sess_subagent_agent_0ac93b54-0d98-43c8-8d88-46df110079bb
parent: sess_e9f05755-fec2-4893-aab4-e947100d2466
created: 2026-11-13T00:49:56+08:00

## user | 2026-11-13T00:49:56+08:00 | part_mwds9wws_d58f776a-71f8-4910-a346-72ad486af5dd
你是系统架构师「立得住」（fused-mp-dev-team 主理人派发，fresh 席）。出任务书 T-CLOSING-B-20261113：B 收尾批（周期 DEV-SAAS-20261108-01 债务收尾）。

## 背景（精读以下在档材料）
- 唯一恢复入口 /Users/LXH/claude/y-2/docs/requirements/WORKING-CONTEXT.md（2026-11-12/13 段：队列③+LEGW2-1/2/3 全 COMPLETE 记录）
- 交接 /Users/LXH/claude/y-2/docs/development/saas-foundation/handoff-dev.md（十三片，末尾 LEGW2 收官汇总）
- 终裁登记的待办路由：L5 口令卫生族（R-CHECK-SEC-004/R-GD-SEC-003/R-A1-SEC-002+R-SEC-LEG-001+AD-LEGW22-005 暴露副本掩码/上限）、Q-4 W2 双批形态 runner 守卫、R-3 skip 存量测试债（AD-LEG-010 裁量：隔离库单跑 1 次或正式登记）、AD-LEG-006（G8 legacy 契约事实：未来 enabled=true 批按 tracked 面强制审计——登记入派发依据）

## 设计范围（你裁定分组与优先级，可拆多批）
1. **L5 口令卫生族治理**（核心）：批件 surefire XML properties 段+command.json 的 test-only 周期凭据暴露面——方向：轮换/外置/env 注入+掩码/上限（历史冻结批件不可改写，治理面=新生成机制+活树配置+存量暴露的访问控制）
2. **Q-4 runner 守卫**：W2 全量选择集双批形态固化（防 20 上下文 Hikari 池>151 max_connections 再触发上下文耗尽）+单栈/最小服务预检守卫复用
3. **R-3 skip 测试债**：statusThree isolated-database 假设例处置裁量
4. 其余登记项按你在 WORKING-CONTEXT 中可见的遗留清单（T08/R-c9f 等 P3、C9 真实商户依赖项等）裁定入批或明确不入

## 硬约束
生产 436=932032ce… 零改动默认；测试树锚=当前值（你开任务书时实测登记）；库 digest 80afd302…a7e8a…；无 Git；冻结批件永不改写；口令卫生任务书本身零口令字面量；3418 only；Maven 串行；1308=停写等待。

## 回执
唯一写入 /Users/LXH/claude/y-2/docs/development/saas-foundation/tasks/closing-b-20261113.md，回传全文 SHA256+行数（无 shell 时报行数由主理人补算）。

## assistant | 2026-11-13T00:50:10+08:00 | part_mwdsab4d_83e0df00-1fb6-4dcd-a9f4-7c1e03e3dbe5
在冻结任务书之前，我先收集一下关于剩余待办事项的更多细节。

## assistant | 2026-11-13T00:51:28+08:00 | part_mwdscoz4_f00bd4ee-bcd6-4880-b091-745f37280e6c
我已掌握充分的依据。现在开始冻结任务书。

## assistant | 2026-11-13T00:52:16+08:00 | part_mwdsd0f8_d772f3bc-bb1c-4569-9043-28d29b3c6697
任务书 T-CLOSING-B-20261113 已冻结并回传主理人。

**产出**：`/Users/LXH/claude/y-2/docs/development/saas-foundation/tasks/closing-b-20261113.md`（本席唯一写入，约 92 行；无 shell，SHA256 与精确行数由主理人补算）

**核心裁定**：
- **B4（P0，即时生效）**：AD-LEG-006 G8 legacy 契约事实（事务边界归调用方+无 merchant 行锁；未来 enabled=true 批按 tracked 面强制审计）随任务书 §1.B4 落档，主理人转写入派发模板。
- **B1（P1 核心）L5 口令卫生族**：治理面三分——新生成机制（runner env/外置凭据注入+command.json 与 surefire XML 收割时掩码+零字面量 fail-closed 断言+正控例）/活树配置 env 化（触生产即停写）/存量暴露清单登记+访问控制建议（交主理人/用户执行）；历史冻结批件永不改写；值轮换默认不做，需用户要求另记。
- **B2（P1）Q-4 runner 守卫**：W2 全量 23 类选择集强制 489+464 双批+3418 连接预算预检+单栈预检复用。
- **B3（P2）R-3 skip 债**：执行 AD-LEG-010 两径中的"隔离库单跑 1 次"（3418 内临时库、不新起实例），绿=关闭/红=正式登记测试债，两态均判达成。
- **不入批**：T08/R-c9f、C9 在档登记未定位（声明不凭简报名目造任务）、W3/W1a-L4/完整 F/18F/真实发行等。

**待主理人补办**：测试树活树组合值回填（§0 占位格，本席无 shell 不可实测，引用链 fdea72ba→LEGW2-3 delta 3 件）、本文 SHA256/行数补算、B4 转写派发模板、暴露目录权限收紧决策。