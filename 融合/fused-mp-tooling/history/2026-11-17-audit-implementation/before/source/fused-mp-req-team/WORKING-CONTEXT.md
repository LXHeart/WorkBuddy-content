# 工作共识

适用项目：小程序需求与原型融合专家团维护（`fused-mp-req-team`）。
当前目标：按用户要求设置三团启动并发询问；版本 `2026-11-11-concurrency-v1`。
当前状态：本轮并发规则、三宿主同步与验证以 [维护记录](../fused-mp-tooling/history/2026-11-11-concurrency/report.md) 为准；2026-11-11，Asia/Shanghai。

## 个人协作偏好

- H-01：需求梳理充分沟通，可借助 grill me 深入追问，避免走偏（D-U02）。
- H-02：最新文档和原型完整干净，历史另存（D-U04）。
- H-03：讨论单功能按索引读取，少读无关需求（D-U05）。
- H-04：保存决定和沟通摘要，防止压缩丢失（D-U06）。
- H-05：按项目选择视觉方向，不固定单一皮肤（D-U09）。

以上为本使用者在本项目的已记录偏好，不自动传播到其他用户或项目。

## 当前约定与决定

- 六席专业分工、开发前边界与原档案只读保持；当前规范为唯一有效设计，过程归history。
- D-U17 / D-A08：[本轮来源](history/conversations/2026-11-07-long-session-optimization.md)，补共享状态、证据归属、首载恢复和调度交接。
- D-A07：需求/原型各自动返修最多2次，行为视觉共用原型预算；已有追加授权按原记录沿用。
- D-U10：未答不能当选定，已有明确代选授权按适用范围沿用；详见视觉设计规范。
- P-05：记录留在本项目，跨项目复用偏好先核对，不自动修改全局记忆（D-A03）。
- 新任务先询问总并发 N（含主会话），子代理同时活动上限 N - 1；按本次答复执行，不设置统一默认数值。旧 SaaS 单席要求仅作为历史依据。
- 全量决定见 [台账](history/decisions.md)，旧工作共识已[保存](history/snapshots/20261107T074934+0800-long-session-before/source/fused-mp-req-team/WORKING-CONTEXT.md)。

## 当前未决与依赖

- 两业务项目仅取证；本次维护不改变其PASS/NOT-VERIFIED结论或未决条件。
- 独立情景与包校验不能证明完整业务流程的运行效果或耗时改善。

## 产物与恢复指针

- 当前入口：[主理人](提示词设计稿/mp-req-lead.md)、[团队说明](README.md)。
- 实施/验证：[本轮记录](history/reviews/2026-11-07-long-session-optimization.md)。
- 备份/证据：[基线索引](history/reviews/2026-11-07-long-session-evidence/baseline.json)。
- 沟通/决定/变更：C-20261107-long-session / D-U17 / D-A08 / CHG-DESIGN-011。
- 维护命令：融合目录 `python3 fused-mp-tooling/team_package.py --target all --team req`；同步加 `--apply`。
- 验证：71项工具回归、4个独立决策情景、技能及5个TOML、三宿主零差异；2223份保护文件哈希未变。
- 下一步：后续实际业务任务验证运行效果；本轮维护无待办。

## 活动任务检查点

当前无运行任务。`req_skill_forward_test` 首次429无产物，核停止后同席有限接续完成；报告已核读消费，结果与限制见本轮验证。
