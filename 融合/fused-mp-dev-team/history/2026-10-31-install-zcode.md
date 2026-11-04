# 2026-10-31 安装到 ZCode 用户级

依据 D-U17/D-A08。对 F01～F10 优化后的当前稿整体评审通过后执行安装；本记录同时说明验证范围与未实测边界。设计规则本身无变化，无新增快照批次。

## 评审结论（安装前置条件）

- 独立复核：37 份当前 Markdown、126 个本地链接 0 缺失；10 份提示词 frontmatter name=文件名且唯一；`snapshots/2026-10-31-before-six-rule-fixes/` 27 份、`before-four-improvements/` 32 份与两份变更记录声明吻合。
- 抽查主理人/架构师/三端/三审/评审官/QA 当前提示词与 runtime/delivery/visual 规范及三份新模板（dispatch-brief/test-record/visual-check），F01～F10 落点一致、未见互相冲突或旧口径残留。
- 结论：通过，满足"没问题就安装"的前置条件。

## 安装内容

| 位置 | 内容 |
|---|---|
| `~/.zcode/skills/fused-mp-dev-team/` | SKILL.md（主理人手册，主会话扮演办得成）+ references×10 + templates×9，链接全部绝对化 |
| `~/.zcode/agents/fused-mp-dev-*.md` | 9 成员（architect/mini-frontend/admin-frontend/backend/reviewer-correct/reviewer-security/reviewer-testing/adjudicator/qa），tools 按 runtime 能力矩阵 |
| `移植zcode/` | skills/agents 逐字节快照 + 安装说明.md（适配差异/工具矩阵/验证/边界） |

与设计稿的差异仅三类：主理人改写为技能入口（TeamCreate→Agent 工具派发等 ZCode 映射）、成员换 ZCode frontmatter 并补注派发主体、链接绝对化；成员正文未改写。源档案相对链接保持不动。

## 安装时验证与修复

- 技能包 20 份 Markdown、32 个本地链接全部解析，0 缺失、0 残留相对链接。
- 9 个 agent frontmatter（name=文件名、description、tools 合法）全过；派发主体补注齐备。
- 快照与生效文件逐字节一致。
- 发现并修复一处：sources.md 的 8 个三层 `../../../专家(团)/` 相对链接在初装 absolutization 中遗漏（替换规则只覆盖两层），已修复并复验。

## 未验证边界

静态安装验证不等于运行验证。技能触发、9 席真实派发与报告落盘、盲审上下文隔离/污染重建、两轮升级梯子、req-team 产物衔接读取、跨会话恢复均未实测，待 ZCode 新会话按 SKILL.md 末节清单逐项执行。安装会话内 agents/skills 不可见属预期。software-team 未做任何改动。
