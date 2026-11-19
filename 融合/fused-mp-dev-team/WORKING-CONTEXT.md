# 工作共识（fused-mp-dev-team 维护）

本文件是技能设计档案恢复入口，不承接业务项目操作授权。

## 当前维护检查点

- 本次目标/版本：根据会话 `01a1e629-51d7-7bd2-aad8-2b0bec3044d6` 优化开发团；`2026-11-19-evidence-closure-v1`，重点为完整断言与验证方法不漂移、测试环境生命周期和恢复收口。
- 范围与授权：用户明确要求检查并优化指定开发团技能，随后要求“zcode也帮我同步改掉”；本团源稿、版本配置、Codex/ZCode 快照和生效安装。业务项目仅作为复盘证据读取。
- 当前状态/证据：[本轮记录](history/2026-11-19-session-review/report.md) 为权威记录，包含修改前原件/哈希、观察事实及验证；状态在该记录维护。
- 运行边界：包/链接/哈希及维护测试不能证明新版本的真实派发、GUI或跨会话恢复；不把规则更新当作原业务 AD 已关闭。
- 约束：保留已有修改与历史；本轮不改 req/test 团或 Claude Code 安装。ZCode 同步保留全部9席原 frontmatter，包括模型及思考设置。磁盘同步不证明旧会话和已有成员已热加载。
- 调度：团队业务新任务先询问总并发N，同任务续跑沿用有效答复；本轮技能维护的隔离评估不是启动业务团队。
- 下一步：按本轮记录核同步和验证结果；新会话试点核实际加载版本及组合断言，不继承本档案为生产操作授权。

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
