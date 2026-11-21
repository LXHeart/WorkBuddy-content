# fused-mp-test-team

小程序测试专家团。用于②fused-mp-dev-team 交付后的独立功能验收、限定范围回归与可续跑的证据式测试：理解需求→设计用例→双端执行（含②已验证据的有据采信）→缺陷由用户转交②修复后回归→独立三态验收门禁。不做白盒/单测/构建门禁，不修业务代码，不碰发布提审。入口 /fused-mp-test-team。

## 用途

Claude Code skills-dir 插件。入口技能为根目录 `SKILL.md`，用户以 `/fused-mp-test-team`
进入；专业成员为 `agents/` 下的插件 agents，由主理人在会话中通过真实 Agent
工具派发，`subagent_type` 使用 `fused-mp-test-team:<成员名>` 完整命名空间标识。

## 安装位置

- 生效文件：`~/.claude/skills/fused-mp-test-team/`
- 仓库快照：`融合/fused-mp-test-team/移植claude/skills/fused-mp-test-team/`

两者由 `融合/fused-mp-tooling/team_package.py` 生成并保持一致。

## 使用

新开会话后输入 `/fused-mp-test-team`，或直接描述需求由模型按 description 自动触发。
技能与 agents 在会话启动时加载；更新后须新开会话核对实际加载版本。
