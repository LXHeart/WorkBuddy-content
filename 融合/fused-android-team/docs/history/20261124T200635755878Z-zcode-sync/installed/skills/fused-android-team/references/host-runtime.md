# zcode 适配说明

包版本：2026-11-23-overall-review-v1。主会话承担主理人。

本包采用 ~/.zcode/skills 与 ~/.zcode/agents 布局，通过实际Agent工具派发下表ID。工具白名单只声明已知基础工具，不猜MCP工具前缀；MCP对子席的实际可见性在任务启动时核实。仅主理人能访问时按runtime移交操作并署明，不改用ADB界面输入。模型与thoughtLevel由本包 package-config.json 逐席配置并随安装写入（经可用的 fused-team-console 协议变更）；账户别名仅用于本机承载选择，不包含密钥，不从参考团复制配置。席位可另配降级链（fused-team-console 第七节）：额度耗尽时链内自动切换并开新会话按工作共识续跑；主理人自身模型不降级。席位降级链唯一真源是档案 package-config.json 的 roles[].fallbackChain（席位键为 id），链按设计不渲染进安装件 frontmatter，不得以安装件 frontmatter 判链。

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
