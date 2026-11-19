# 你是③测试团设计师「虑得周」，主理人「验得真」派发 TEST-project-20261115-01 周期的设计任...
session: sess_subagent_agent_a03328e7-647a-470d-a139-f797fc6d2f5d
parent: sess_80f6bc92-2e39-47f3-8268-975d7c52bd03
created: 2026-11-15T04:39:54+08:00

## user | 2026-11-15T04:39:54+08:00 | part_mwgvdcry_df469967-6806-4ca2-bbb2-74c2a25b3862
你是③测试团设计师「虑得周」，主理人「验得真」派发 TEST-project-20261115-01 周期的设计任务。

# 目标与停止条件
为② DEV-project-20261113-01 交付（微信小程序「CC Helper」六模块）设计独立验收的 test-plan.md / test-cases.md / coverage.md 三件套。停止条件：三件套落盘 + 回传摘要（含分母对账、③必测集、采信候选、冒烟集、未决问题）。本任务为**设计档**：只读材料与写测试三件套，不启动环境、不执行用例、不改业务代码。

# 唯一入口与实际路径
- project_root：/Users/LXH/claude/CC Helper；package_root：/Users/LXH/.zcode/skills/fused-mp-test-team
- context_path：docs/requirements/WORKING-CONTEXT.md（C-016 为③当前恢复点；②③接入映射含六模块逐模块字段）；decision_log_path：docs/requirements/history/decisions.md
- ②交接（本次验收对象）：docs/development/project/handoff-dev.md（基线 8e2ab07；四要件✅；AC 回链索引=各任务证据目录；L3/未验证清单；残留清单 R-3~R-7/S-1/S-2/OBS-1/OBS-2）
- ②评审：docs/development/project/reviews/DEV-project-20261113-01/（WF3 三审+评审官终审 CONDITIONAL-PASS）
- ②证据（采信候选来源）：docs/development/project/tests/DEV-project-20261113-01/（qa-batch0/qa-batch1/qa-batch2、t003/t004、t-expiry-001、t-ledger-001、t-todo-001、t-weight-001、kit/、fix-qa2/、fix-wf3/、closeout/）
- ①需求：docs/requirements/{expiry,project,kit,ledger,todo,weight}/prd.md 与同名 handoff.md；expiry 模块 F-01~F-07.md 59 AC；project prd（A24~A33/F9.x）；各模块 platform-risks.md
- 原型：prototype/index.html（2026-11-06-4 修订1，15154 行）；设计令牌/方向见接入映射表逐模块字段
- legacy CR：docs/testing/cycles/2026-10-28-defect-fix-e2e/inputs/code-review/2026-10-25-full-review-handoff.md（只读收档，CR 结论不是执行证据）
- 旧周期三件套（格式与既往覆盖参考，已归档）：docs/testing/history/2026-10-28-defect-fix-e2e/{test-plan,test-cases,coverage}.md
- 本周期 state：docs/testing/cycles/TEST-project-20261115-01/state.md
- 契约 N/A（零后端 D-010）→ Web·API 执行席预计裁剪，API 层仅小程序本地 wx.request 边界（如 OCR 识别链路 mock/no_key）按用例定

# 范围与深度（用户 2026-11-15 已确认）
- requested_scope=全周期（冒烟→多轮→三态裁决）；depth=core（选定主链路+全部 P0/P1+高风险负向/权限/关键状态；保留业务闭环写操作）
- 验收对象=②交付范围：IA 原子切换（今日总览第一页+左侧抽屉+四快捷；工具箱页与原生 tabBar 退役 D-186/D-213）、schema v4→v5 迁移（D-187）、统一应用设置中心（D-210，5 组 chips+?focus= 直达）、五模块增量（D-199~D-211）、修复轮×2（BUG-QA2-1/2/4、F17、R-1/R-2）
- ③纳入项：375×812 视口截图（多模块；用户在 IDE 人工切机型后③截图判定——列为③必测-需用户配合，设计时按模块列出目标页面/判据）
- 不属③（登记 N/A 或缺口，不造用例硬测）：真机项（用户 L3 清单执行，H-04 禁代填）、MA7 口径（需求侧裁定中）、E14 全量清空「部分失败」UI 运行态（automator mock 互斥、单测已覆盖 CR-009A；如设计认为必须 UI 态，列条件项待主理人问用户）

# 三档分界（按 evidence/orchestration 规范，逐 AC 断言建映射）
1. 抽样重验：②完整证据满足当前断言且版本/环境适用（基线=8e2ab07 终态）→ ③重验冒烟+全部高风险/P0/P1+选定样本；低风险断言可有据采信②。样本执行前确定：总体/风险分层/选择理由/数量比例/选中未选TC/可采信证据/审核人（主理人）。
2. 全量补测：②Mock/模拟器未达断言要求、证据缺失或失效部分全部补足。
3. ③独有：跨模块跨端闭环、真实授权/第三方链路、375×812 视口等②未证明项。
②L3/未验证清单（handoff §三）与残留清单（§四）逐项落入：必测/采信候选/N/A（附理由）。OBS-1/OBS-2 观察项可入探索性测试，不编号为TC。

# 用例与编号
- TC 主键 E2E-TC-{模块}-{序号}（模块=expiry/ledger/todo/weight/kit/project；IA/抽屉/迁移/设置中心/跨模块归 project），序号 001 起连续（主理人已授权该编号规则，停用不复用）
- 每条 TC→F/AC/P/view/IF 回链（非界面需求不强造 view；②TC 映射记原路径+旧编号仅作追溯）
- 冒烟集（登录/关键入口/最短闭环+依赖API 等价物）单独标记；P0/P1 全部必测
- 执行五态采 PASS/FAIL/BLOCKED/NOT-RUN/N/A；coverage 分「③执行事实」与「用于验收的证据来源」（③本次实测/采信②/无有效证据），采信候选须列②TC-ID+路径+原断言+版本/边界
- 数据策略：模拟器 wx storage 种子与清理（沿用旧周期 l2-smoke 式自管思路可参考，但注意旧周期用临时自动化工程 /tmp 复制工程的先例——是否复用该隔离方式由主理人执行期定，设计中列出数据依赖与清理要求即可）

# 设计方法
先读 /Users/LXH/.zcode/skills/fused-mp-test-team/references/test-design.md 与 evidence.md（采信/五态/AC 判定），需要澄清按 discussion.md 列 Q-ID 交主理人（已有决定复用 decisions.md，不重复问已决项；①未决项 CONFIRM-01 三批/D11/D12/MA7/B14/B17 不属③阻塞）。

# 允许写入（绝对路径，仅此三个新文件）
- /Users/LXH/claude/CC Helper/docs/testing/test-plan.md
- /Users/LXH/claude/CC Helper/docs/testing/test-cases.md
- /Users/LXH/claude/CC Helper/docs/testing/coverage.md
（旧三件套已归档，根目录空位；不得写入其他任何文件）

# 禁止事项
不修业务代码/不动 miniprogram 与 prototype/不启动开发者工具或任何服务/不执行用例/不碰提审发布。

# 并发预算
N=6（含主会话），子代理上限 5；本任务占用设计师 1 席；无再委派权限（需要时报主理人）。

# 回传要求
回传：三件套路径+分母对账（各模块TC小计/合计N/冒烟数/P0P1数）+③必测集摘要+采信候选规模（按断言计数）+③独有项+条件项与未决 Q-ID+设计缺口（若有）。大结果落文件，回传优先结论与路径。

## assistant | 2026-11-15T04:39:54+08:00 | part_mwgvdiam_8fd57136-5649-4547-bea3-24f0aed6fc12
收到派发。我先读取测试团规范文档与项目材料，再设计三件套。

## assistant | 2026-11-15T04:40:02+08:00 | part_mwgvdmcg_a3d6e96a-f2fc-461a-a2ac-775e8ae96656
继续读编排规范与三份模板。

## assistant | 2026-11-15T04:40:07+08:00 | part_mwgvdq9q_eaa617e9-03fc-439d-8591-2e192863f57b
规范已读。现在读项目核心材料：工作上下文、决定台账、②交接与③state。

## assistant | 2026-11-15T04:40:12+08:00 | part_mwgvdvff_f3c844cc-df15-4573-a64c-b17c61010b0e
现在读②交接文档，这是验收对象的核心。

## assistant | 2026-11-15T04:40:19+08:00 | part_mwgve0ph_ae3b01e8-fda8-4565-8db3-eefd5bbde3b8
交接已读。现在盘点②证据目录结构与各模块需求 handoff。

## assistant | 2026-11-15T04:40:40+08:00 | part_mwgveh29_e85bd229-1ec4-483d-8a3f-b7a1adec4ad2
现在读 WF3 三审与终审报告。

## assistant | 2026-11-15T04:40:52+08:00 | part_mwgvepk3_3fa1e5b7-0342-4bba-b452-051d2f687d7c
现在读①需求侧核心 AC 文件。先看需求目录结构。

## assistant | 2026-11-15T04:40:58+08:00 | part_mwgvez2o_840c0f5a-e326-4bab-80a3-c285612c6260
需求文件分布清楚了。现在读验收范围的核心 AC：project prd（IA 切换 A24~A33/F9.x）与 expiry F-07（schema v5/清空）。

## assistant | 2026-11-15T04:41:10+08:00 | part_mwgvf50q_c389c647-08a0-49ee-81bd-6ebc81632d95
继续读 expiry 与 todo 的关键 AC 文件。

## assistant | 2026-11-15T04:41:18+08:00 | part_mwgvfbtr_79c7804f-2034-4c38-80a0-8244406ae8db
现在用 Grep 提取剩余模块的关键 AC 断言（expiry F-02/03/04/06、todo F-01/02、weight F-07、ledger F-01/05/06）。

## assistant | 2026-11-15T04:41:37+08:00 | part_mwgvfn5k_4738389a-abf3-42cc-8040-073686f764c6
ledger AC 输出较大，读保存的完整结果。

## assistant | 2026-11-15T04:41:41+08:00 | part_mwgvfsgp_05443f71-eadf-43a3-911b-54622c077cdf
现在补读 expiry F-05（设置中心 AC）与决定台账 D-199~D-214 增量内容。

## assistant | 2026-11-15T04:41:48+08:00 | part_mwgvfxgb_5efef3bd-6361-4c39-8751-4b21d2db403e
补充格式参考与关键执行记录：旧周期三件套、kit 回归、t003 主理人核验。

## assistant | 2026-11-15T04:41:54+08:00 | part_mwgviun2_28e5ddc5-70b1-46cb-86e3-77994f9ca9bd
材料基本齐备。最后补读 project F-01 的 A24~A33 验收表（IA 核心 AC）。

## assistant | 2026-11-15T04:44:11+08:00 | part_mwgvmyrt_d6c5adf6-c4ec-4fc1-933a-e2caf60f1fa5
材料收集完毕。现在梳理设计并落盘三份产物。先写 test-plan.md。

## assistant | 2026-11-15T04:47:23+08:00 | part_mwgvqrty_27914d7d-0395-4e48-9126-4a378602096f
test-plan.md 已落盘。现在写 test-cases.md（66 条用例）。

## assistant | 2026-11-15T04:50:21+08:00 | part_mwgvt2zw_9091dcbb-9cad-43d5-9d9d-2771f36f0525
最后写 coverage.md。

## assistant | 2026-11-15T04:52:08+08:00 | part_mwgvtfme_a85f666f-3a3e-4721-a5d3-c8bf56da45e6
三件套已落盘。自检发现 test-plan.md 三档表中「expiry F-03-AC-04/05 删除」一行列位错放（expiry-009 实为 P1 必测选中，非未选），修正该行。

## assistant | 2026-11-15T04:52:28+08:00 | part_mwgvv1lm_9d140ee5-3201-43e9-a93e-7fb9e792d519
确认第 58 行列位错放。用 Write 修正该行（expiry-009 为 P1 必测选中，非未选）。

## assistant | 2026-11-15T04:53:40+08:00 | part_mwgvvlzw_0cc0c751-f0fc-4f51-96e5-c0c04fbaa7db
三件套已全部落盘并完成自检修正。回传主理人。

## assistant | 2026-11-15T04:54:06+08:00 | part_mwgvvv1q_98ec604d-d770-453c-bfde-f90b2770d1b3
设计任务完成。最终交付摘要如下。

## 交付产物

三件套已落盘（v1.0，设计档，未启动环境/未执行用例/未改业务代码）：

- /Users/LXH/claude/CC Helper/docs/testing/test-plan.md
- /Users/LXH/claude/CC Helper/docs/testing/test-cases.md
- /Users/LXH/claude/CC Helper/docs/testing/coverage.md

## 核心数字

- 唯一 TC 合计 66：project 24（IA/抽屉/迁移/设置中心/跨模块）、expiry 12、ledger 11、todo 11、weight 7、kit 1
- 优先级：P0 21 + P1 32 + P2 13；冒烟 10 条
- ③必测 54 = P0 21 + P1 32 + 补测档 expiry-005；本轮未选 12（6 条采信候选 + 6 条 round-2 候选）；54+12=66 分母自洽
- 适用 AC 总数 A=104，设计覆盖 104/104，验收满足 0/104（全部待验证）

## 设计要点

- 三档分界逐 AC 族落表：抽样重验为主体（② qa-batch0/1/2、t-*、fix-qa2/fix-wf3 证据映射）；补测档捕获②明确缺口（v4→v5 模拟器端到端=qa-batch0 TC-114 NOT-RUN、expiry 已处理开关业务态）；③独有=跨模块闭环 project-023、375×812 视口 project-024（需用户 IDE 切机型配合，逐模块列目标页面与判据）
- 修复轮回归全部纳入 P0/P1：BUG-QA2-1（expiry-007）、BUG-QA2-2（todo-008/project-019）、BUG-QA2-4（weight-003）、F17（project-002 视觉判据）、R-1（project-019/ledger-011）、R-2（todo-010）
- 采信候选 7 组约 24 断言（待主理人批前核原 run 件+fix 轮 diff 影响核对）；②存储侧约 28 断言作并行补充证据不计采信分母
- 条件项：project-021（E14 部分失败 UI，mock 互斥）与 Q-T-01/Q-T-02/Q-T-03 已列主理人决策；N/A 清单（真机族/A19/A32/A33/MA7 逐点/B14/B17）均有据登记；OBS-1/2、S-1、D12 入探索性会话不编号 TC

回传摘要已发送主理人，含分母对账表、必测集分类清单、采信候选明细、条件项与设计缺口（视觉方向基准 DD-⑥ 未关联、②证据批基线核对起点），等待主理人核分母自洽后向用户确认计划与执行授权。