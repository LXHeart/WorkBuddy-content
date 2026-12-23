# 三阶段最小交接约定

在跨团接入、恢复核对、修复回流或路径变化时按需读取。映射写入项目已有工作共识与交接报告，不另建状态库。以下路径相对 `project_root`，默认值只用于查找，核实存在与版本后才能登记；缺失记 unknown，N/A 须理由。旧记录保留，更新当前映射时使用规范字段。

## 本次版本与唯一当前摘要

在既有版本字段中区分下列四项，已有权威表直接引用，不要求换字段名或复制全量明细：

| 项目 | 应记录的内容 |
|---|---|
| 本次需求基线 | 本次实施/验收的需求版本、F/AC 范围与确认来源；“最新文档”不自动成为已实现或已验版本 |
| 实现与运行基线 | 源码内容快照（含本次未提交内容）、测试资产及实际运行构建/环境；未实现或未运行明确标注 |
| 待实施的新需求 | 已有更新版本、相对本次基线的差异及未实施/实施中/已实施待验状态；没有则写无，未知写 unknown |
| 沿用证据 | 原需求/源码/测试/构建版本、原记录指针与当前无影响依据；只重验受影响范围，旧 PASS 不覆盖新增要求 |

“旧版已通过 + 新版待实施”可以同时成立；本次新发现旧要求缺陷须单列当前影响，不能归给尚未实施的新需求，也不能改写原运行结果。①只登记已知的实现/验收信息与来源；没有证据不代②③宣告完成。

同一职责、同一周期只保留一个当前摘要，原位替换字段；已关闭轮次移 history 或链接原件。①新需求、②开发批次、③独立验收可有不同状态，分别标明范围/版本和权威入口，不能相互覆盖。交接或恢复时核对：

1. 当前块没有重复状态键或第二套同范围结论；有冲突先核原证据，不能按最后一段、mtime 或最大通过数裁定。
2. 本次版本、源码/运行边界、责任入口、下一步及必需指针齐备且可解析；缺失明确标 unknown/受阻及解除条件。
3. 若有统计，唯一对象/TC 的分母与明细、五态合计一致；断言、尝试次数、②采信与③实测不混算。报告摘要引用同一统计来源。

此核对不新增手工 JSON 台账、固定行数门槛或自动裁决器；专业结果仍由原责任方据证据判断。

## 路径与旧字段映射

| 规范字段 | 旧字段兼容 | 含义 / 默认查找位置 |
|---|---|---|
| requirements_path | 无 | ①需求：`docs/requirements/{模块}/prd.md`，或已有等价依据 |
| requirements_handoff_path | ②旧 `handoff_path` | ①交接：`docs/requirements/{模块}/handoff.md` |
| development_handoff_path | 无 | ②交接：`docs/development/{模块}/handoff-dev.md` |
| prototype_path | 无 | ①原型：`docs/requirements/{模块}/prototypes/prototype.html`，或已有工程入口 |
| design_direction_path | ③旧 `direction_path` | ①方向：`docs/requirements/{模块}/prototypes/design-direction.md` |
| design_tokens_path | ③旧 `tokens_path` | ①令牌：`docs/requirements/{模块}/prototypes/design-tokens.md` |
| platform_risks_path | 无 | ①风险：`docs/requirements/{模块}/platform-risks.md` |
| contract_path | 无 | ②接口契约：`docs/development/{模块}/api-contract.md` |
| development_reviews_path | 无 | ②评审：`docs/development/{模块}/reviews/{development_cycle}/` |
| legacy_code_review_path | 无 | 既有 miniprogram-code-review 的 `.e2e/reviews/`，仅实际存在且相关时映射 |

`handoff_path` 仅在已确认是②旧需求接入字段时映射到 requirements_handoff_path；其他上下文先核内容，不能猜。新旧字段同时存在时，按项目根解析后须指向同一产物和版本；冲突登记来源并核对，仅暂停依赖项，不静默取其中一个。每个映射保留版本/确认依据或缺失状态；多个模块逐模块列出。

②评审与旧 CR 输入分别保留来源、review/cycle-ID、版本和证据路径；③可同时引用，不把一个目录当另一个的替代默认值。静态评审不能转换成执行 PASS。

## 缺陷与修复尝试回流

- `e2e_bug_id` 对齐③ E2E-BUG，`development_bug_id` 对齐② BUG，连同各自原记录路径保存；尚未分配填 unknown，不创建占位编号。本团由总主理人按 G5/G6 核适用用户决定后内部交接，用户无需手动搬运材料。
- `fix_attempt_id` 是同一缺陷一次实际修复的稳定标识，由②沿用已有记录或首次修复时分配；`attempt_record_ref` 指向②已有修改单/BUG/测试记录中的该次修复条目，保留修复差异、源码/构建基线及内部验证。没有实际修复不新建修复次数。
- ③在现有 state 的计数索引引用同一 `fix_attempt_id` 与 `attempt_record_ref`，追加自身回归 run/结果/证据。②回收③结果时引用原记录，不再复制一份独立计数台账。索引冲突以原修复和执行记录核对，unknown 不按 0 处理。
- `run_id`/执行重试、报告文件的 attempt 后缀、CR 轮次与 `fix_attempt_id` 含义不同。②内部复核和③独立回归可以分别保留结果，但不能把同一次修复算成两次；环境/工具重试不计有效修复。有效次数仍按各团既定编排规则认定，不把两个计数直接相加。
- 交接同时携带连续/累计有效失败数及原记录指针、`architecture_escalation_ref`（已用正式架构升级记录，或明确未用/unknown）、`user_decision_ref`（用户 D-ID，或无/unknown）、当前阶段和下一步。已用层级跨团沿用；②已进入架构升级的同一问题，不因③连续两次阈值再次获得架构轮次。已有用户裁决/终局记录先核对，按原出口处理，不重新开启升级循环。

## 字段语义

用例优先级用 `case_priority`，缺陷严重度用 `defect_severity`；均可保留 P0–P3，但不可互相推断。平台风险 `platform_risk_id` 与项目习惯 `project_preference_id` 即使沿用 P-ID，也须带原文件路径区分，不重编号历史文档。

各团原有状态集保留：需求就绪、②交付状态、③执行五态和验收裁决各写各的，不互相代换。本约定只统一交接字段，不证明记录真实，不新增自动裁决或宿主权限能力。
