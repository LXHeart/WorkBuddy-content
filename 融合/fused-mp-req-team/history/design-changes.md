# 融合设计变更记录

## CHG-DESIGN-011 · 2026-11-07 · 长会话接续与状态边界

依据 D-U17 / D-A08，在既有规则上补共享入口和失权内容、首载异常、证据场景归属、并发约束恢复与增量报告；同步主理人及相关成员、模板。修正 Codex 宿主文字转换的一处可复现缺陷。版本 `2026-11-07-long-session-v1`；验证和范围边界见 [实施记录](reviews/2026-11-07-long-session-optimization.md)。

## CHG-DESIGN-010 · 2026-11-06 · SaaS 长会话的完整交付与返修口径

依据 D-U16 / D-A07，增加业务切片与共享模型集成、可裁决 AC 及验证层、共享状态与场景数据检查；需求/原型分别记录有限返修预算，行为视觉共用；冻结输入留原件，交接前检查预览。源规范、相关角色和模板同步，版本 `2026-11-06-saas-delivery-v1`。证据、备份与验证见 [实施记录](reviews/2026-11-06-saas-delivery-optimization.md)。原业务项目只读，其他团队及原始档案保留。

## CHG-DESIGN-009 · 2026-11-05 · 记账会话中的连续操作与恢复

依据 D-U15，将用户指定记账会话的可证实流程遗漏落入现有需求、原型和独立评审：补连续操作约定及序列自测，集中阶段交接，目标版本冻结后正式初审，限流先核产物再接续，历史能力限制核来源。更新模板与角色入口；同源生成三宿主安装和快照，版本2026-11-05-ledger-flow-v2。复盘、备份及验证见 [实施记录](reviews/2026-11-05-ledger-flow-optimization.md)。

## CHG-DESIGN-008 · 2026-11-05 · 根据 CC Helper 使用复盘优化

依据 D-U14，将 [使用复盘](reviews/2026-11-05-cc-helper-usage-review.md) 中的六项建议落实到现有主理人、分析师、设计师、references 和恢复模板。改版保留产品职责；视觉受阻及时交暂定稿；验证按影响及项目要求选择；只保留一个当前恢复点；阶段回传；聚合先核来源规则。维护版本为 2026-11-05-usage-optimization-v1，三宿主从同源生成，保留已核对的 ZCode 本地成员元数据。备份与验证见 [实施记录](reviews/2026-11-05-usage-optimization-validation.md)。

## CHG-DESIGN-007 · 2026-11-04 · 行为规则复审与可维护同步

依据 D-U13，在 CHG-DESIGN-006 基础上修正规则过强约束、隐藏/折叠口径及安装路径反灌源码问题；恢复相对链接，维护工具支持单团同步和保留已有 ZCode 成员元数据。原始方案归档，更新工作共识与包校验。范围、备份、验证与未验证项见 [复审修复记录](reviews/2026-11-04-behavior-review-fixes.md)。

## CHG-DESIGN-006 · 2026-11-04 · 行为验证硬出口与收口纪律强化

来源：CC Helper 项目（sess_a7177bc0）全静态闸门绿但真实浏览器点测暴露交互缺陷的根因分析；方案 /tmp/fused-mp-req-skill-opt/plan.md（主题 A–E，条目 E1–E6）。

改动：references/prototyping.md「实际走查」新增展示型交付最小交互冒烟清单（在真实交付入口执行，退役视图与走查工具不外露，可复跑记录随走查存 history/walkthroughs）；references/review.md「分维度验证」新增行为维度证据规则与硬出口（无点击走查记录不给行为 PASS）、「轮次及变更影响」新增验证按轮次分层（快检日常跑，全量回归与工具自检只在里程碑）；references/runtime.md「故障与恢复」新增大改轮完成条件与配额见底取舍、「任务上下文与工具使用」新增等待窗口正向出口；references/documents.md「编号、状态与版本」新增定稿维护期标记与校验范围限定。SKILL.md 零改动；全部通用化表述，无项目本地指纹。注：任务方原定编号 CHG-DESIGN-005 已被 2026-10-30 条目占用，本条顺延为 006。

安装：同步本机 ZCode 生效侧与融合档案 references/ 及移植 zcode 快照，三份逐字节一致；融合根 references/ 原相对链接随逐字节覆盖改为绝对链接。package-manifest.json 的 source_files 校验值未随本条更新（方案列为范围外，待下次打包核对）。原始专家档案及业务项目不修改。修改前双侧源文件见 history/design/2026-11-04-skill-optimization-before，含 SHA256SUMS.txt。

原因：行为验证无硬出口、验证成本错配、配额边缘未收口、等待空转、定稿文档锚定过刚，静态全绿掩盖真实交互缺陷。

验证：见 history/reviews/2026-11-04-skill-optimization-validation.md（锚点唯一命中、纯插入 diff、三份逐字节一致）；新条款在真实团队运行中的触发效果未实测。

## CHG-DESIGN-004 · 2026-10-29 · 项目视觉方向与画面验证

来源：D-U08、D-U09、D-A05；C-04/C-05。

改动：新增 visual-design 规范与 design-direction 模板；设计师负责方向/代表页面/画面反馈，原型师协作实现，评审拆分需求/行为/视觉/平台并按证据聚合结论。主理人加入轻量视觉路由，修正安装版质量门与交付当前稿冲突。更新当前文档/交接模板，按项目选风格，不固化参考作品皮肤。

安装：同步本机 ZCode 与移植快照；references 为 9 份、templates 为 6 份。原始专家档案及业务项目不修改。修改前源码与实装快照见 history/design/2026-10-29-before-visual-loop，含 SHA-256 清单。

验证：见 history/reviews/2026-10-29-visual-loop-validation.md；新版真实生成效果未验证。

## CHG-DESIGN-003 · 2026-10-29 · 安装到 ZCode（用户级）

来源：D-U07；包内移植指引（README 安装边界、references/runtime.md）。

改动：安装入口技能 `~/.zcode/skills/fused-mp-req-team/`（SKILL.md 主理人手册 + references×8 + templates×5）与成员 agents `~/.zcode/agents/fused-mp-req-{analyst,designer,prototyper,platform,reviewer}.md`。适配：fused- 前缀、frontmatter 转 ZCode name/description/tools、包内链接绝对化、TeamCreate→主会话即主理人以 Agent 工具真实派发、grill-me/grilling 在 ZCode 不可见故按 discussion 内置访谈并如实说明、浏览器走查按 runtime 降级。快照与转换细节见 `../移植zcode/安装说明.md`。

原因：用户指令把融合专家团整合到 ZCode 实际可用。

验证：静态核验通过（安装清单、绝对链接 0 MISS、agents name 与文件名一致）；新会话真实运行（技能触发/派发/子代理读规范/跨会话恢复）未实测，试跑场景见 `./reviews/2026-10-29-design-validation.md`。

## CHG-DESIGN-002 · 2026-10-29 · 当前设计优化

来源：D-U01 至 D-U06、授权决定 D-A01 至 D-A04；初始评审 12 项。

改动：重写 README 与 6 份角色提示词；人数统一为 5 位成员加主理人。分析师加入调研模式；平台席改成带适用条件与时效的证据核查；质量结论改为 PASS/REVISE/NOT-VERIFIED，有限修订不强制通过。按入口裁剪需求/原型检查，复审覆盖修改影响。

补充：discussion、documents、continuity、research、prototyping、review、runtime、sources 共 8 份参考规范；主/子需求、工作共识、交接、历史记录共 5 份模板。恢复双端联动、稳定编号、当前版本对应、原型实际走查及能力不足的诚实交付。

当前/历史：最新文件直接完整更新；原始 README 和 6 份提示词保存在 history/design/2026-10-29-initial；初始评审移动到 history/reviews；建立本项目工作共识、决定台账及沟通简介。无生产项目、原始专家档案或全局记忆写入。

原因：修复设计内部冲突、满足用户四项补充，并让跨会话恢复和局部讨论有可执行的文件依据。

验证：本次静态核验与场景推演见 history/reviews/2026-10-29-design-validation.md；未安装或运行真实团队。当前设计为本轮授权优化产物，未声称用户逐项验收。

## CHG-DESIGN-001 · 2026-10-29 · 初步设计基线

来源：初稿 README 的 Q1 至 Q12 历史摘要，原始对话未取得。

原始文件：history/design/2026-10-29-initial，含快照校验值 snapshot-manifest.json。历史快照仅用于追溯，不是当前生效设计；其中旧规则及相对引用保留原貌。

## CHG-DESIGN-005 · 2026-10-30 · 选向证据与未答状态

来源：D-U10/C-06。修正主理人、设计师、原型师、评审官与视觉/沟通/连续性规范、记录模板：实际答复/明确代选授权作为定案依据，待选不按推荐自动补全，纠正错误记录须传播到当前产物。同步 ZCode 安装与快照。

待办项目：D-011 标无效并追加 D-012，恢复 A/B 待选；A 主原型保留为待定稿，交互代码未改。修改前备份均留在各自 history/snapshots 或 history/design。验证见 history/reviews/2026-10-30-selection-evidence-validation.md。

## CHG-WORKFLOW-20261031

按 D-U12/D-A06 实施三团工作流优化，详见 [实施记录](2026-10-31-workflow-optimization.md)；当前规则在源稿，历史备份保留。
