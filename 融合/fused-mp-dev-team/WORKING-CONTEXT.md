# 工作共识（fused-mp-dev-team 维护）

本文件是技能设计档案恢复入口，不承接业务项目操作授权。

## 当前维护检查点

- 本次目标/版本：根据会话 `01a1f603-c77e-7fd0-acc4-a2ded12a12b0`「修复测试发现的缺陷」优化开发团；`2026-11-20-regression-scope-v1`，重点为共享层回归预防、真实红例归因和减少重复交接/记录。
- 范围与授权：用户明确要求根据指定会话优化本团；修改本团源稿、dev版本配置及Codex安装/快照，按仓库同步约定同步ZCode生效件与快照。业务项目和原会话仅作证据读取，不代续修复或重判验收。
- 当前状态/证据：[本轮记录](history/2026-11-20-session-review/report.md) 为权威记录，含修改前备份、会话依据与验证结果；运行效果未由维护校验代证。
- 运行边界：包/链接/哈希及维护测试不能证明新版本的真实派发、GUI或跨会话恢复；不把规则更新当作原业务 AD 已关闭。
- 约束：保留已有修改与历史；本轮不改 req/test 团或 Claude Code 安装。ZCode 同步保留全部9席原 frontmatter，包括模型及思考设置。磁盘同步不证明旧会话和已有成员已热加载。
- 调度：团队业务新任务先询问总并发N，同任务续跑沿用有效答复；本轮技能维护仅做静态验证与人工场景审阅，未启动业务团队。
- 下一步：新业务会话核实际加载版本，观察共享层正控制、红例归因与增量复核是否按新规则执行；不继承本档案为生产操作授权。

## 个人协作偏好（本项目内生效）

| ID | 当前偏好 | 依据 |
|---|---|---|
| H-01 | 融合设计前先 grill 聊清楚，聊明白再建 | 用户建团指令明示"使用 grill me 讨论，看有没有遗漏" |
| H-02 | 文档唯一当前稿，过程归档 history | 用户建团指令明示"一定要留一份最新的，过程可以归档" |
| H-03 | 决定与沟通逐轮留痕，防上下文压缩丢细节 | 承融合① D-U06，本轮继续 |
| H-04 | 架构与技术选型必须 grill 用户，不擅定 | 用户建团指令明示 |

## 规则与历史索引

- 当前规则：[README](README.md)、[主理人](提示词设计稿/mp-dev-lead.md)、[运行规范](references/runtime.md)。
- 全量决定：[history/decisions.md](history/decisions.md)；本轮依据与取舍引用实施记录。
- 上轮恢复入口及旧记录指针：[修改前原件](../fused-mp-tooling/history/2026-11-17-audit-implementation/before/source/fused-mp-dev-team/WORKING-CONTEXT.md)；其旧“当前”字段仅为历史，不作为本轮状态。
- 维护命令（融合目录）：`python3 fused-mp-tooling/team_package.py --target codex --team dev` 或 `--target zcode --team dev`；本轮同步使用 `--apply --keep-snapshots 0`，其他宿主另定范围。
