# 软件开发团队 → ZCode 移植说明

WorkBuddy 的运行时(TeamCreate/SendMessage/插件机制)与 ZCode 不同,移植采用**机制等价替换**,设计本身(SOP、角色分工、质量关卡、轮次上限)原样保留。

## 安装位置(已完成)

| 文件 | 作用 |
|---|---|
| `~/.zcode/agents/software-pm.md` | 产品经理 许清楚(PRD / 市场调研) |
| `~/.zcode/agents/software-architect.md` | 架构师 高见远(设计 + 任务分解) |
| `~/.zcode/agents/software-engineer.md` | 工程师 寇豆码(批量实现 + IS_PASS 审查) |
| `~/.zcode/agents/software-qa.md` | QA 严过关(测试 + 智能路由,≤2 轮) |
| `~/.zcode/skills/software-team/SKILL.md` | 主理人手册(工作流路由 + 编排规则),入口 `/software-team` |

## 机制映射

| WorkBuddy | ZCode 移植 |
|---|---|
| 主理人 = 独立 agent(注入 `workbuddy-expert-prompt.tpl`) | 主会话加载 `/software-team` skill 后扮演主理人 |
| `TeamCreate` 建团队 | 不需要:主会话 + Agent 工具天然构成团队;用 TodoWrite 展示阶段 |
| `Agent` 工具按 `subagent_type` 派成员 | 相同:`subagent_type: software-pm/architect/engineer/qa` |
| 成员 `SendMessage` 回传产出 | 子代理的**最终消息自动返回给派发者**,输出契约写在成员 prompt 里 |
| `shutdown_request` 收尾退出 | 子代理任务结束自动退出 |
| 成员互不直连、信息经主理人中转 | 相同规则写在 skill 派发纪律里 |
| 快速模式 / BugFix / 标准 SOP / 部分工作流 | 原样保留在 skill 路由表 |
| IS_PASS、QA 2 轮上限、反馈回路(打回路径) | 原样保留;QA 的路由判定由主会话执行(重新派发对应成员) |
| 默认技术栈 Vite + React + MUI + Tailwind | 原样保留 |

## 使用方法

1. **新开会话**(agent/skill 在会话启动时注册,建文件的当个会话不可见)
2. 输入 `/software-team 帮我开发一个贪吃蛇游戏`,或自然语言:"用软件开发团队做个 Todo 应用"
3. 主会话按路由表选择工作流(该需求 → 快速模式:工程师 → QA),串行派发成员,逐阶段汇报,最后输出 TL;DR/文件清单/测试结果/下一步建议

## 验证状态

- 5 个文件已创建,格式与现有可用的 `e2e-visual-judge`(agent)、`qa`(skill)一致
- 冒烟测试:本会话派发 `software-pm` 返回 "Agent type not found"——符合预期(注册表会话级快照),**新会话即生效**
- 未跑端到端完整交付(会跑完整开发流程,重);建议新会话用一个小需求实测
