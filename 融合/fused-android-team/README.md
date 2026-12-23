# 安卓应用专家团 · fused-android-team

当前版本：`2026-11-25-pi-host-v1`。ZCode 用户级技能与 12 个成员已安装并同步移植快照，现装版本 `2026-11-23-overall-review-v1`，重同步至新版须经用户授权走 `tooling/install_zcode.py` 管线；Codex 与 Claude Code 仅生成适配包；pi 用户级技能与 12 个成员已于 2026-11-25 安装至 `~/.pi/agent` 并同步 [移植pi](移植pi/PI移植说明.md) 快照（安装信息见 [PI移植说明](移植pi/PI移植说明.md)，新会话冒烟由安装编排脚本统一执行待补记）。最新整体审查与验证边界见 [整体优化记录](docs/validation/2026-11-23-overall-review.md)，ZCode 安装信息见 [ZCode移植说明](移植zcode/ZCode移植说明.md)。

## 定位与已确认范围

一个入口贯穿需求、设计、客户端、业务需要的后端及 Web 管理后台开发、代码审查、测试与缺陷闭环。已有项目沿用适用技术栈，新项目评估 Flutter 等跨平台与原生方案。

Android 优先，用户确认 Android 完成后才实施和测试获准的其他平台。开发前先提供详细需求与可点击高保真原型，由用户确认；原型只做必要模拟交互，不承载复杂正式开发。确认后自动推进本期开发、审查、测试和修复，重要决策或修复上限才请用户介入。生产部署、签名发布、商店提交及其准备不在范围。

业务项目文档与原型统一在 `docs/`。Android GUI 仅在用户授权下通过 MCP 操作已连接的真实设备；禁止本机模拟器/AVD和远程云设备，MCP 不可用时按受影响断言记录 BLOCKED。设备操作边界见 [运行规则](references/android-mcp.md)，[环境说明](docs/environment/Android模拟器与MCP.md)仅为历史环境记录。

## 主理人与成员建议

13席为职责类型，同一角色可同时派多个实例，总数受宿主、用户限制和资源约束，不受角色类型数量限制；名字与人数属于本轮设计建议，不记作用户已确认。

| 角色ID | 花名 | 职责 | 方法来源 |
|---|---|---|---|
| android-lead | 统得好 | 用户沟通、编排、确认与当前记录 | 三个小程序团主理人；software-company |
| android-analyst | 写得清 | 详细需求、业务规则与AC | req-team；product-strategy-team |
| android-designer | 看得舒 | 视觉、交互和必要设计规范 | req-team；design-engine、ui-designer |
| android-prototyper | 点得通 | 轻量可点击高保真原型 | req-team；design-engine |
| android-architect | 立得稳 | 选型、契约、数据模型和架构升级 | dev-team；software-company、software-architect |
| android-client | 跑得顺 | Android及后续获准平台客户端 | dev-team工程纪律；senior-developer，移动端重设计 |
| android-web | 摆得齐 | Web管理后台 | dev-team；software-company |
| android-backend | 撑得起 | 后端业务、数据与联调 | dev-team；software-company |
| android-qa | 测得实 | 用例设计、工程/业务执行与回归 | test-team；dev-team QA，qa/fullstack-e2e方法 |
| android-review-correct | 挑得细 | 正确性独立审查 | dev-team；code-review-team、code-review-expert |
| android-review-security | 守得严 | 安全与权限独立审查 | dev-team；code-review-team |
| android-review-testing | 疑得深 | 断言、覆盖和证据有效性审查 | dev-team；qa方法 |
| android-adjudicator | 判得明 | 审查裁定与独立验收 | dev-team评审官；test-team裁决官 |

主理人不代专业成员下结论；QA不修业务源码，三审不互相提前看发现，裁决官只裁不执行。成员均为内化式融合重写人格；原版提示词只引用，完整档案指针与取舍见 [sources](references/sources.md)。

## 工作流与量化约束

接入/环境预检 → 需求与轻量高保真原型 → 用户确认 → 契约与分批开发 → 风险对应审查/QA → 缺陷自动回流 → 独立裁决 → Android交付 → 用户确认与下一平台授权。

- 简单咨询、已有需求、局部变更、缺陷修复、仅测试和续跑分别路由，不一律从头做PRD。
- 需求澄清默认 grill 式分轮深谈，frontier 收敛后才请求版本确认；已有有效确认沿用，缺陷修复与状态查询不触发。
- 新产品完整首期按三类审查；局部变更依据风险裁剪。
- 同一问题最多两轮常规修复，再一次架构介入修复，仍失败交用户；环境重试不扣轮，跨阶段和会话不重置。
- 默认并行推进独立就绪任务，同角色支持多实例。需求、设计、架构和审查也按可拆范围并行；共享文件与每个GUI仍唯一操作者，用户沟通和周期最终裁决唯一汇总。详见 [多实例并发](references/parallel.md)。
- 工程PASS、用户确认、下一平台授权分别记录。缺证、范围受限、模拟能力和真正执行分别说明。

## 文件导航

| 入口 | 用途 |
|---|---|
| [SKILL.md](SKILL.md) | 主理人执行入口，专业规则按需加载 |
| [提示词设计稿](提示词设计稿/) | 13个角色源稿，lead身份卡指向唯一SKILL |
| [references](references/) | 工作流、需求原型、工程、质量、Android MCP、协作和文档规范 |
| [templates](templates/) | 12份按需使用的业务项目文档模板 |
| [需求共识](docs/design/需求共识.md) | 用户确认内容与本轮设计建议分开记录 |
| [当前工作共识](docs/WORKING-CONTEXT.md) | 本专家团建设的恢复入口，不复制到业务项目 |
| [四宿主适配说明](docs/适配与验证.md) | 生成、检查、安装边界与待验场景 |
| [验证记录](docs/validation/2026-11-21-parallel.md) | 本轮机械检查和场景走查，不冒充运行试点 |
| [技能使用回调钩子](tooling/skill_usage_callback.py) | 技能加载即注入收尾复盘指令，使用留痕于 docs/validation/skill-usage.log |

运行包只包含入口、成员、规则和模板；不携带本机环境日志、截图、个人决定记录或参考团文件。
