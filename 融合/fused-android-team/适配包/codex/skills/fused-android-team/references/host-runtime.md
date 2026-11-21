# codex 适配说明

包版本：2026-11-21-zcode-model-v1。主会话承担主理人。

成员配置为用户级 agents/*.toml。使用本会话真实派发工具；若提供 agent_type 则传下表ID，task_name用于任务名。独立发现需要新上下文；若接口支持 fork_turns="none" 则显式使用，并提供完整最小简报。工具/schema变化以现场为准。模型和工具沿宿主配置，不写入ZCode字段。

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
