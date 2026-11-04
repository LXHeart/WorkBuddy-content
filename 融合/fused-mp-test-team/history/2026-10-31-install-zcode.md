# 2026-10-31 · ZCode 安装实施记录

依据 D-U21/D-A05。安装范围：优化后当前稿（2026-10-31-workflow-v1）整体，经评审通过后手动安装（共享维护工具按设计不安装测试团）。

## 部署内容

- `~/.zcode/skills/fused-mp-test-team/`：SKILL.md（主理人源稿派生 + 「ZCode 适配与真实能力」段：成员表/视觉席复用/依赖现场解析/并存边界）、references ×9、templates ×8。
- `~/.zcode/agents/fused-mp-test-{designer,executor-web,executor-mini,adjudicator}.md`：4 名新成员，frontmatter 按工具链统一句式，tools 按 runtime 能力矩阵（设计师/裁决官 Read,Write,Glob,Grep；双执行席加 Edit,Bash）。
- 视觉判定席复用现有 `e2e-visual-judge`，零改动；与 `dependencies/` 快照 diff 核对一致。
- 快照：`移植zcode/`（skills+agents 逐字节一致）+ [安装说明](../移植zcode/安装说明.md)。

## 适配差异（仅三类）

主理人→SKILL（附适配段）；成员→agents（frontmatter 重写、正文派生）；链接绝对化（含 `../../../专家(团)/`、`../../fused-mp-tooling/`）。源档案相对链接不动。

## 验证与修复

- 评审前置：两轮变更记录通读 + 新文件抽查 + `fused-mp-tooling/team_package.py` 只读检查 ok:true + 线上视觉 agent 与快照 diff 一致。
- 部署验证：技能包 18 份 Markdown 61 个本地链接全部解析（0 缺失、0 相对残留，含 4 份 agent 正文）；agent frontmatter 全过；快照 filecmp 逐字节一致。
- **修复一处安装脚本缺陷**：首轮同级链接替换模板丢失右括号，4 份 references 约 8 处链接损坏；重装修正后复验归零。缺陷仅存在于安装副本，源稿未受影响。

## 未验证边界

技能触发、六席真实派发（含视觉席喂图）、scope 路由、①②产物衔接读取、wechatide 现场核验、授权双档、升级计数去重、跨会话恢复——待 ZCode 新会话按 runtime 七项自验与 SC01-SC18 场景实测。本安装会话内 agents/skills 不可见属预期。未启动任何服务。
