# 工作共识

适用项目：小程序需求与原型融合专家团维护（`fused-mp-req-team`）。
当前目标：根据指定记账优化会话改进需求团；版本 `2026-11-05-ledger-flow-v2`。
当前状态：已完成源优化、两组独立隔离场景核读及三宿主安装/快照同步核验；收口日期2026-11-06，Asia/Shanghai。

## 个人协作偏好

| ID | 当前偏好 | 适用范围 | 依据 |
|---|---|---|---|
| H-01 | 需求梳理充分沟通，可借助 grill me 深入追问，避免需求走偏 | 本使用者的需求梳理协作；不硬编码给其他用户 | D-U02 |
| H-02 | 最新文档和原型保持完整干净，变化另存专门目录 | 本团队生成的需求与原型 | D-U04 |
| H-03 | 讨论单功能时少读无关需求，以主文档索引与功能子文档节省上下文 | 需求组织与读取 | D-U05 |
| H-04 | 保存每项决定和沟通简介，沉淀个人/项目习惯，避免压缩丢细节 | 本项目记录及团队的持续记录机制 | D-U06 |

| H-05 | 根据每个项目选择合适视觉风格，不把喜欢的单一作品固定为所有项目模板 | 本融合团队的设计方法 | D-U09 |

## 项目习惯

| ID | 当前约定 | 依据 |
|---|---|---|
| P-01 | 保留开发前边界；档案已安装到本机 ZCode 用户级（入口技能 + 5 成员 agents），服务边界仍止于开发前 | 初稿 Q1/Q3，D-I01/D-I03、D-U07 |
| P-02 | 5 位专业成员加主理人，分析师兼具调研模式 | D-A01 |
| P-03 | 当前 README、提示词与配套规范为唯一有效设计；旧稿和过程进 history | D-U04、D-A02 |
| P-04 | 外部原版专家/专家团档案只读，引用其机制并重新设计 | 仓库 AGENTS.md / README.md |
| P-05 | 记录留在本项目；跨项目复用个人习惯先核对，不自动改全局记忆 | D-A03 |

## 当前关键决定索引

| D-ID | 生效结论简述 | 权威位置 |
|---|---|---|
| D-U15 | 根据指定记账会话优化技能，维护已有安装与快照 | [本轮沟通](history/conversations/2026-11-05-ledger-flow-optimization.md) |
| D-U04 / D-U05 / D-U06 | 当前稿与历史分层、按需读取、完整保存决定 | references/documents.md、references/continuity.md |
| D-U10 | 未答不能当选定，沿用明确代选授权 | references/visual-design.md |
| D-A01 / D-A04 | 六人专业分工，质量结论与修订预算分开 | README.md、references/review.md |

完整历史决定保留在[台账](history/decisions.md)。旧工作共识已[归档](history/snapshots/20261105T154626Z-ledger-flow-before/files/Users/LXH/claude/WorkBuddy-content/融合/fused-mp-req-team/WORKING-CONTEXT.md)，仅供溯源。

## 当前未决与依赖

- 本轮无需新增业务决定；CC Helper 仅作为复盘来源，业务授权和用户偏好不从本维护档案自动传播。
- 新版本完整业务流程、真实浏览器/图像读取与跨会话加载仍待实际项目验证；当前场景试跑只覆盖指定决策与记录动作。

## 产物与恢复指针

- 当前入口：[主理人](提示词设计稿/mp-req-lead.md)、[团队说明](README.md)。
- 本轮依据：[使用复盘](history/reviews/2026-11-05-ledger-flow-optimization.md)。
- 唯一实施/验证记录：[本轮验证](history/reviews/2026-11-05-ledger-flow-optimization.md)。
- 沟通/决定：C-20261105-ledger-flow / D-U15；变更：CHG-DESIGN-009。
- 维护命令：从融合目录运行 `python3 fused-mp-tooling/team_package.py --target all --team req`；需同步时加 `--apply`。
- 安装与快照：Codex `.codex` / 移植codex，ZCode `.zcode` / 移植zcode，Claude Code `.claude` / 移植claude；当前是否同步以本轮验证记录为准。
- 本轮维护未完成项：无；70项工具回归、三宿主零差异、技能/TOML检查及431份非目标哈希核对通过。完整业务原型与GUI仍待另行实跑。
- 下一步：在后续实际需求任务使用新版本，验证真实入口、画面与完整专业链；本轮没有正在执行的业务任务。

## 活动任务检查点

| task-id/执行席 | 动作与范围 | 状态 | 结果是否消费 | 副作用/恢复条件 |
|---|---|---|---|---|
| req_flow_trial | 隔离多入口需求与制作简报 | 已完成 | 是，限定场景符合预期 | 产物已归本轮证据目录；未制作真实产品 |
| req_recovery_trial | 隔离429中断与历史限制恢复 | 已完成 | 是，限定场景符合预期 | 产物已归本轮证据目录；未真实导出/访问浏览器 |
