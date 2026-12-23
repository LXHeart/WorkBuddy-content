# 当前工作共识

- 建设对象：`融合/fused-android-team`；当前版本 **2026-11-25-pi-host-v1**，以 package-config.json 为版本来源。
- 本次目标：整体审查已有 ZCode 优化并直接修正。已完成规范、模板、生成/安装/回调工具审查和修复，详见 [整体优化记录](validation/2026-11-23-overall-review.md)。
- 用户基础共识：[需求共识](design/需求共识.md) D-U01 至 D-U13。后续已确认的 grill、席位来源、单会话交付门与复盘约定见 [ZCode移植说明](../移植zcode/ZCode移植说明.md) 的相应记录；本次保留这些约定。
- 编制：主理人加 12 个专业角色，同角色可多实例；QA 合并设计与执行，审查和裁决保持独立。名称/合并方式仍按现行实现建议维护，不冒记为用户逐项选择。
- 当前产物：SKILL、13 份角色源稿、运行规范与 12 份模板、四宿主适配包、ZCode 安装与快照、pi 安装与快照（移植pi/）；Flutter 经验改为按需加载的条件排查。
- 安装状态：ZCode 生效目录与移植快照逐字一致；安装只读复查 0 变更。Codex/Claude 只生成适配包，未全局安装。本次 12 席模型/思考档未变，209 个其他安装文件哈希未变。pi 侧（2026-11-25）：已安装至 ~/.pi/agent（版本 2026-11-25-pi-host-v1）并与移植pi/ 快照逐字一致；安装清单 installed、runtime_verified false；13席复述冒烟与技能发现冒烟由安装编排脚本统一执行，结果待补记。ZCode 侧仍装 2026-11-23-overall-review-v1，重同步待授权（install_zcode.py 只读复查显示待同步漂移 4 处）。
- 验证：24 项工具测试、技能格式、四宿主相对链接/TOML/哈希与四宿主清单 version/源哈希一致性、pi 安装树逐文件哈希与 12 席 frontmatter 字段集检查通过。完整记录与同步备份入口见 [优化记录](validation/2026-11-23-overall-review.md)。
- 运行证据边界：已有本机模拟器/MCP 基础验证及 CC-Helper-Android 历史实战复盘；本次未重新验证新版本 ZCode 注册、真实派发、MCP 操作或业务闭环，不将历史结果升级为本版全流程认证。安装清单 runtime_verified 保持 false。
- 下一步：下一次业务新会话加载本版，按真实工具核派发与视觉能力，观察条件排查、可见性证据和复盘归档规则；业务本期状态从业务项目自身 docs 恢复。
- 维护流程：改源稿或 package-config → build_package.py --build → install_zcode.py 只读检查 → 已授权范围内 --apply；安装与快照手改先合回源，禁止并发安装。常规业务使用不自动授权改全局技能。
- 资料归属：本文件只记录专家团建设状态，不随技能分发；业务产品各维护自身 docs。此前当前摘要保存在 [本轮前备份](history/2026-11-23-overall-review-before/source/docs/WORKING-CONTEXT.md)，历史报告保留原文。
