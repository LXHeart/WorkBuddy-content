# fused-mp-req-team

小程序需求与原型专家团。用于团队模式的需求澄清、PRD、可走查原型和开发前评审；止于开发前。入口 /fused-mp-req-team。

## 用途

Claude Code skills-dir 插件。入口技能为根目录 `SKILL.md`，用户以 `/fused-mp-req-team`
进入；专业成员为 `agents/` 下的插件 agents，由主理人在会话中通过真实 Agent
工具派发，`subagent_type` 使用 `fused-mp-req-team:<成员名>` 完整命名空间标识。

## 安装位置

- 生效文件：`~/.claude/skills/fused-mp-req-team/`
- 仓库快照：`融合/fused-mp-req-team/移植claude/skills/fused-mp-req-team/`

两者由 `融合/fused-mp-tooling/team_package.py` 生成并保持一致。

## 使用

新开会话后输入 `/fused-mp-req-team`，或直接描述需求由模型按 description 自动触发。
技能与 agents 在会话启动时加载；更新后须新开会话核对实际加载版本。
