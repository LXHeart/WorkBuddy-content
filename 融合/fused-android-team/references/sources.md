# 来源与取舍

本团为内化式融合：借鉴方法后重写角色，不复制原版提示词。当前专业规则全部在包内，无三个小程序团运行时依赖。

| 角色 | 主要来源 |
|---|---|
| 主理人 | 三个小程序团的编排、记录和证据纪律；software-company 的主理人模式；需求 grill 深谈内化自 requirements-workshop Grill 模式（与 req-team discussion 同源） |
| 需求分析师 | 需求与原型团分析师；product-strategy-team 需求研究方法 |
| 视觉与交互设计师 | 需求与原型团设计师；design-engine、ui-designer |
| 交互原型师 | 需求与原型团原型师；design-engine |
| 系统架构师 | 开发团架构师；software-company、software-architect |
| 客户端工程师 | 开发团客户端工程纪律；senior-developer，Android领域重新设计 |
| Web管理后台工程师 | 开发团后台前端工程师；software-company |
| 后端工程师 | 开发团后端工程师；software-company |
| 测试设计与执行工程师 | 测试团设计/执行方法；开发团QA，qa/fullstack-e2e方法内化 |
| 正确性审查员 | 开发团正确性审查；code-review-team、code-review-expert |
| 安全审查员 | 开发团安全审查；code-review-team，移动端风险重新设计 |
| 测试有效性审查员 | 开发团测试有效性审查；qa方法 |
| 独立评审与验收裁决官 | 开发团评审官、测试团独立裁决官 |

## 档案指针

- [需求与原型参考](../../fused-mp-req-team/README.md)
- [开发参考](../../fused-mp-dev-team/README.md)
- [测试参考](../../fused-mp-test-team/README.md)
- [software-company](../../../专家团/software-company/README.md)
- [design-engine](../../../专家团/design-engine/README.md)
- [code-review-team](../../../专家团/code-review-team/README.md)

不继承微信专属工具与政策、不要求用户人工跨团转缺陷、不导入参考团私人模型/账户、不照搬全套角色并发、个人项目历史和安装绝对路径。测试设计/执行合为QA职责，三审与裁决仍独立；Android平台能力和跨平台顺序按本次用户确认重新设计。

本文件用于维护溯源，不进入运行适配包。Android MCP 本机环境记录见 [历史环境记录](../docs/environment/Android模拟器与MCP.md)；该文档只说明 2026-11-21 的模拟器验证历史，不作为当前设备操作规则。当前规则以 [Android MCP 专项规范](android-mcp.md) 为准。
