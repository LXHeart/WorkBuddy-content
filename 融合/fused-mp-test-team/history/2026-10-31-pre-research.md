# 2026-10-31 预研记录（融合③测试团）

## 背景与方式

用户以 /workflow 自定义命令发起融合③梳理（原话见 decisions.md D-U01），指定动态工作流执行。grill 讨论须主会话与用户面对面，工作流负责备料：四路研读+综合+独立审读。

## 工作流拓扑

- 四路并行研读（互不共享上下文，只读）：需求侧研究员（融合①档案+已装技能）、开发侧研究员（融合②档案+已装技能）、测试方法研究员（fullstack-e2e/qa/verify/miniprogram-code-review 技能+code-review-team 档案+环境能力事实）、血统普查员（15 个已建档档案 README）。
- 融合设计综合员：四路 JSON 汇成预研稿（融合/_drafts/mp-test-team-梳理.md，八节结构）。
- 独立审读员：只凭文本挑毛病（unclear/missing）→ 综合员 v2 修订定稿。

## v2 修订要点（独立审读的功劳）

1. 缺陷单统一「四要素/五要素」三区结构（A 回流合规/B 管理字段/C 修复建议），不再混称。
2. 明确对②已验 AC 的三档重验分界及其客观依据（dev-handoff「真实/Mock/模拟器/真机覆盖边界」字段）。
3. 补实 wechatide 桥接实测基线（v0.3.11）与小程序端 automation_evaluate 几何终裁——修正原稿「小程序端无自动化/无 DOM」错误推断。
4. 升级梯子三来源（②2 次/云开发工程师 2-3 次/senior-developer 3 次）归一「2 次升②、累计 3 次升用户」。
5. 补触发词分流、③七项冒烟自验、凭据授权双档、环境重启权、acceptance-report 结构、CR 交接件收档规则。

## 关键结论（详证据见预研梳理稿）

- ③=②预留「用户发起的独立验收」环节的团队化形态（②testing.md:50 明文预留）。
- 与既有资产边界六条定案（②QA 并存语义吸收/fullstack-e2e 主源/qa 内化/verify 不纳入/miniprogram-code-review 上游并存/e2e-visual-judge 复用）。
- ②安装快照与档案一致性经 diff 验证（SKILL.md 逐字节一致、references/templates diff -rq 无差异）——③衔接设计不阻塞于②实测，但首跑前置检查保留。

## 产物与去向

- 预研梳理稿 v2（51.9KB，八节+16 题 grill 清单+来源清单）：归档为 [2026-10-31-pre-research-梳理.md](2026-10-31-pre-research-梳理.md)，原 融合/_drafts/ 临时目录已移除。
- 十项设计要点经主会话转达用户（wechatide 存在性、②快照一致性两项独立复核），其余标注 unconfirmed 待 grill——随后四轮 grill 全部定案（见沟通记录）。
- 预研稿中与共识一致的口径已被正式档案吸收；正式口径以当前稿为准，预研稿仅作论据留存。
