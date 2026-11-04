# 工作共识（fused-mp-test-team 设计过程）

适用项目：本融合团设计档案。当前状态：预研（工作流四路研读+独立审读）→ grill 四轮 16 问全部定案 → 2026-10-31 共识确认开建；**仅档案未安装、未运行**。

## 个人协作偏好（沿用①②，本项目内生效）

| ID | 当前偏好 | 依据 |
|---|---|---|
| H-01 | 融合设计前先 grill 聊清楚，聊明白再建 | 用户建团指令明示"使用 grill me 讨论，看有没有遗漏" |
| H-02 | 文档唯一当前稿，过程归档 history | 用户建团指令明示"保留一份最新的，历史过程可以归档" |
| H-03 | 决定与沟通逐轮留痕，防上下文压缩丢细节 | 承①② D-U06/融合② H-03 |
| H-04 | 测试开始前充分理解需求与原型，不懂随时 grill 用户 | 用户建团指令明示 |

## 项目习惯

| ID | 约定 | 依据 |
|---|---|---|
| P-01 | 仅档案不安装；安装待用户发起 | D-U18 |
| P-02 | 6 席编制（视觉判定复用现有 e2e-visual-judge） | D-U06/D-A02 |
| P-03 | 既有技能（fullstack-e2e/qa/verify/software-team/miniprogram-code-review）只吸收/并存不动，触发词不占 | D-U03/D-U17 |
| P-04 | 花名延续「X得X」家族并避让①②已用 16 个 | D-U07/D-A02 |

## 关键决定索引（全量见 history/decisions.md）

D-U01 建团指令 → D-U02~05 R1（G1-G4 定位/边界）→ D-U06~09 R2（G5-G8 席位/花名/记忆/小程序执行）→ D-U10~13 R3（G9-G12 环境/目录/编号/追溯）→ D-U14~17 R4（G13-G16 轮次/回流/对接/安装）→ D-U18 共识确认开建（仅档案）；D-A01 预研工作流记录、D-A02 档案落地细则。

## 产物与恢复指针

- 当前入口：[README](README.md)、[主理人](提示词设计稿/mp-test-lead.md)
- 决定台账：[history/decisions.md](history/decisions.md)；grill 沟通：[history/conversations/2026-10-31-grill-design.md](history/conversations/2026-10-31-grill-design.md)
- 预研：[预研记录](history/2026-10-31-pre-research.md)、[预研梳理稿 v2](history/2026-10-31-pre-research-梳理.md)（工作流产物，含四路研读引证与来源清单）
- 未完成验证：档案为静态设计，未安装未运行；触发/派发/桥接/升级梯子均待安装后实测
- 下一步：用户验收档案后发起安装；首跑双前置（②冒烟+真实 dev-handoff；③七项自验）见 [运行规范](references/runtime.md)
