# 你是③测试团设计师，主理人派发任务 T1-plan（cycle TEST-FULL-20261113-01）。 #...
session: sess_subagent_agent_5a08b69d-b5ae-42a9-8f58-5081a20aa804
parent: sess_87bb477c-d75e-4636-8445-02259d67fe20
created: 2026-11-13T07:54:04+08:00

## user | 2026-11-13T07:54:04+08:00 | part_mwe7fcic_78ff53e5-2ea7-4ab9-a216-f218c26a4f3b
你是③测试团设计师，主理人派发任务 T1-plan（cycle TEST-FULL-20261113-01）。

## 唯一入口与路径
- project_root=/Users/LXH/claude/y-2；context=docs/requirements/WORKING-CONTEXT.md；②handoff-dev：docs/development/saas-foundation/handoff-dev.md 与 docs/development/prepaid-saas/handoff-dev.md（DEV-SAAS-20261108-01，18F，5批COMPLETE）
- 需求：docs/requirements/（saas-overview 等）；契约：docs/api/ 分册（183路由）
- ③历史用例宇宙（cycle1~10 83用例基线）：.e2e/test-cases.md、.e2e/test-plan.md（只读引用，不写入 .e2e/）
- ②评审/测试证据：docs/development/prepaid-saas/reviews/DEV-SAAS-20261108-01/（抽样浏览定位批次与AD闭环，不必全读）

## 任务（设计档，只读）
为「整体项目一轮 full-matrix」产出三份当前稿（唯一写入路径）：
1. /Users/LXH/claude/y-2/docs/testing/test-plan.md
2. /Users/LXH/claude/y-2/docs/testing/test-cases.md
3. /Users/LXH/claude/y-2/docs/testing/coverage.md

要求：
- 范围=当前最新基线整体：原点餐 SaaS 三端（会员小程序/商户 admin/后端）+ DEV-SAAS-20261108-01 新增 18F 能力（开台/桌台/员工授权/MENU 等批次，以 handoff-dev 与 WORKING-CONTEXT 已 COMPLETE 批为准）+ 平台运营后台（dining-platform，若当前基线含种子与前端）。
- full-matrix：需求→页面/操作→角色→状态，含主包/分包、正负向、合法/关键非法状态迁移；P0/P1 全部必测。
- 复用 .e2e 83 用例宇宙作为③历史有效实测池：逐条标注「可采信③历史（需写明原轮次与无影响依据）/ 需重跑 / 需新设计」；DEV-SAAS 新增能力一律新设计③用例。
- 用例编号 E2E-TC-{模块}-{序号}，沿用 F/AC/P/IF 映射；每条含必需断言、证据组合、三档分界（抽样重验/全量补测/③独有）。
- 冒烟集（登录/关键入口/最短闭环/依赖API）单列；API 先行分层（A 冒烟→API 链式→W admin GUI→M 小程序→X 跨端→V 视觉）。
- 隔离栈=3407 隔离库+8080 stub 网关+5173+mp dist real；无真实资金；预期缺陷按 P0~P3 分级口径。
- 明确本轮停止边界：一轮（smoke+round-1 全选集执行+采信审核），不做修复（缺陷交用户转②）。

## 回传
回传：计划要点摘要、用例总数/分层统计、采信池规模、P0/P1清单、缺口与未决Q（如有），及三份文件路径。禁止修改 .e2e/ 与业务代码。并发预算 N=6（子代理≤5，你不可再委派）。

## assistant | 2026-11-13T07:55:14+08:00 | part_mwe7i4h0_d74fd8ed-65ff-4a5e-bc42-cb2a4de62bf6
材料已读齐（WORKING-CONTEXT 全文、两份 handoff-dev、.e2e 计划/用例宇宙结构、模板、state.md、dining-platform 目录）。现在写三份当前稿。

## assistant | 2026-11-13T07:57:39+08:00 | part_mwe7k4gq_ddb24a6a-adef-4117-bd80-e2d07f3e3059
三份当前稿已完成（设计档，只读 .e2e/ 与业务代码，零写入）。

## 产物路径
- /Users/LXH/claude/y-2/docs/testing/test-plan.md（v1.0）
- /Users/LXH/claude/y-2/docs/testing/test-cases.md（v1.0）
- /Users/LXH/claude/y-2/docs/testing/coverage.md（v1.0）

## 计划要点
- 范围三块：原点餐 SaaS 三端基线（.e2e 核心宇宙 83 + C8 118 + C7 8 + C9 11）＋ DEV-SAAS-20261108-01 已 COMPLETE 13 片新能力的 HTTP 可观察面（桌台五入口/QR 重置、STAFF 九入口、MENU 17 写入口、平台 advance/status 五命令、CHECK/Rehearsal 8 entry、W1a 六命令、19 项关闭入口复核）＋ dining-platform 平台前端（种子 seed-platform.sql 在档，纳入）。
- 深度 full-matrix；停止边界钉死：一轮＝smoke→reset→round-1 全选集→采信审核→收口，不修复，缺陷转用户→②。
- 环境：3407 隔离栈+8080 stub+5173+platform vite+mp dist real；3306 零触；无真实资金。

## 用例与分层统计
- 本轮选集 N=216 执行：核心宇宙 83 全选、C8 中 108 选（14 采信候选）、新设计 25（OPEN-001~019 + PLATGUI-001~006；OPEN-018 可选、OPEN-020 为登记性 0 执行）。C9 11 条 NOT-RUN（守门，沿 R2）。
- 分层：A 4 / API 核心 36 / W 17+7 / M 15+14 / KDS 8 / X 2 / V 2 / 平台 API 36 / 新 OPEN 19 / PLATGUI 6。
- 冒烟集单列：A-001/002、API-001/002/003/005/009/027、OPEN-001①、W-002/005、PLATGUI-001、M-002/005+四端健康探活。

## 采信池
- ③历史采信候选仅 14 断言（API-122~131 等级/MB 读态、API-147~150 admin 无页面守门），依据=prepaid/DEV-SAAS 变更面无交集+公共层零改动 SHA 证据；执行期主理人审核后生效。
- prepaid ②证据（012/014/ui002）因版本不匹配全部驳回转补测；DEV-SAAS 各片 SYNTHETIC 证据一律「N/A-②已验」登记，不采信为③PASS。
- 关键重跑依据：prepaid S1/S2 改支付确认后推 KDS/现金渠道/退款计划/储值/积分策略 → API-010~021/029~037、W-009~012、M-008/009/015、KDS 全部、C8.3/C8.4 全部旧证据失效。

## P0/P1 清单
P0 必测（61 条）已列于 test-cases §3（鉴权 8、资金/支付/退款/储值链、W 核心矩阵、M 支付链、券 15、套餐计价 15、平台越权+出账、KDS 8、OPEN-001/002/003/005/006/007/009/010、PLATGUI-001/004 等）；P1 全量亦必测。

## 缺口与未决 Q（需主理人/用户裁定）
- Q-A：dining-platform 无①PRD 对应路由集——PLATGUI 按平台 API 面+种子反推设计，现场路由缺失按 BLOCKED 记，不判缺陷。
- Q-B：两模式 flag（writer-w1a-enabled 等）经 8080 环境变量注入是否可行未核；不可行则 OPEN-004/008/011/014/016 登记 BLOCKED+解除条件。
- 契约 183 路由实名未逐条读入（分册索引执行时核对，本稿以②回执入口名为锚）；OPEN 用例为抽样矩阵非全入口穷举（MENU 抽≥8/17），如需穷举请示下。
- .e2e issues Q 表（Q-01/02/07/08/13/17/24/25/26/31）沿用，本轮不新增需求口径。

## 执行依赖
T2-stack（3407 已重建、8080 启动中）完成后按 plan §阶段 执行；GUI 三端串行、Maven 与 UI 不并行；smoke→r1 复位三选一须写入轮次记录。