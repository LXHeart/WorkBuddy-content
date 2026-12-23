# pi 适配说明

包版本：2026-11-25-pi-host-v1。主会话承担主理人。

本包采用用户级 ~/.pi/agent/skills/fused-android-team 与 ~/.pi/agent/agents 布局:技能为整目录(SKILL.md、references、templates 同部署),成员为 agents/fused-android-*.md 共12个。pi 与 pi-subagents 在新进程启动时自动发现,无需注册或 /reload;改动这些文件后新开会话即生效。主会话承担主理人:先按 pi-subagents 流程授权委派(新会话先出现 subagents_enable,授权后换全量 subagent 工具),再把下表宿主角色ID(fused-android-*)填入 agent 参数按名派发;成员 frontmatter 仅 name/description、未 advertise,不进父提示目录,按名派发不受影响(advertise 只是目录展示),首次真实派发仍须新会话实测。成员不写 model/thinking 等模型字段:模型走 pi 宿主默认(settings.json 的 defaultModel)或 subagents.defaultModel / subagents.agentOverrides.<成员名>.model;pi-model-tiers 扩展只管理 task-implementer 一个文件,不接管本团成员,后续调模型经 agentOverrides 或直接编辑成员文件,不指望 /tiers 顺带同步。工具沿宿主默认集,不猜 MCP 工具:pi 前台子代理不加载环境扩展、吃不到 MCP 工具(pi-usage §8,设计如此),Android 模拟器操作由主理人代为执行并在结果中署明,或实测确认可用通道后另行约定,不照搬 ZCode 的 MCP 假设。权限按 pi-permission-system 门禁:bash 与外部目录默认 ask,弹窗由用户应答;确需放行时在 config.json 增白名单,新增条目须同时写原命令与 rtk 改写前缀两份。同一角色可同名并行多实例(默认并发4、maxTasks 8),不复制成员文件、不改宿主并发配置;不新建与内置角色或 task-implementer 同名的成员;项目 .pi/agents 同名会遮蔽用户级定义,项目信任被拒时项目级 agents/技能/设置全部失效,派发前确认运行目录无同名遮蔽。

同一角色可重复创建多个真实实例，角色ID不变，任务名与宿主agent-id分别唯一；按并发规范分工和整合。仅发多条消息不等于多个并行实例，不通过复制角色配置增加并发。

| 专业角色 | 宿主角色ID |
|---|---|
| 需求分析师 | fused-android-analyst |
| 视觉与交互设计师 | fused-android-designer |
| 交互原型师 | fused-android-prototyper |
| 系统架构师 | fused-android-architect |
| 客户端工程师 | fused-android-client |
| Web管理后台工程师 | fused-android-web |
| 后端工程师 | fused-android-backend |
| 测试设计与执行工程师 | fused-android-qa |
| 正确性审查员 | fused-android-review-correct |
| 安全审查员 | fused-android-review-security |
| 测试有效性审查员 | fused-android-review-testing |
| 独立评审与验收裁决官 | fused-android-adjudicator |

生成适配包不等于安装或注册成功；安装状态以目标目录的安装清单为准。安装必须同时复制skills和agents，保留相对目录结构；只复制SKILL会缺规范和模板。安装后在新会话验证入口、角色、MCP及独立性。不得宣称文件检查已证明完整业务运行。
