# 2026-11-24 批6+批7 续跑诊断复盘与建议处置

## 一、诊断概要

第二轮实战诊断针对会话 sess_3c823b94（批6+批7 续跑）。核心事实：33 个回合中 16 个死于模型报错；用户 14 次手动发送「请继续执行任务」维持推进；审查席绑同一供应商路由，凭据失效致 4 次派发即败；主理人误报「无预配降级链」并将该误记持久化进项目记忆；对诊断产出的 15 条关键判断逐条独立核实，全部证实；独立评审 2 轮通过。

## 二、上轮建议处置表（R1~R6）

可追溯性注记：既定诊断报告与裁决书未落盘于本档案 docs/validation/（目录核实仅含本复盘），本表按既定诊断材料逐条登记，R3 编号分歧以内容为准。按「处置闭环」条款精神，上轮建议原文标记待归档；未处置部分（R1 全项、R4 并行自报、R6 时序默认）自动滚入下轮对照表。本表所称「已落」均指技能源档案层源文件，快照与生效副本同步状态见第五节实测。

| 编号 | 建议 | 处置 | 说明与落点 |
|---|---|---|---|
| R1 | 并行默认值+派发前就绪队列核对 | 搁置 | 受 U1 前置条件约束：须先论证条件化默认与 [2026-11-21 并行评审](2026-11-21-parallel.md) 撤销的默认人数类条款不属同类，并经用户确认；本轮未夹带任何时序默认变体 |
| R2① | 席位可用性预检 | 采纳并改形 | 改形为「最小活探针+自身可见报错原文」→ 已落 [runtime](../../references/runtime.md) |
| R2② | 失败显式登记 | 采纳 | 偏差登记字段已落 [documents](../../references/documents.md) 检查点节 |
| R3 | 只读类简报精简档 | 采纳 | 已落 [dispatch](../../templates/dispatch.md)（按内容定位；上轮诊断报告与裁决书编号有分歧，以内容为准） |
| R4 | 并行自报+下一就绪批次指针 | 部分采纳 | 教训留痕字段已落 documents.md；并行自报与「同步派时序默认」属并行默认类，随 R1 受 U1 门控一并送确认 |
| R5 | 标注 MCP 仅主会话吞吐瓶颈 | 采纳并升级 | 额度代价条款已落 [android-mcp](../../references/android-mcp.md)；设备操作分流前提=宿主项 H2 |
| R6 | 批内 QA 流水时间窗 | 部分采纳 | 「TEST-PLAN 与用例集由 qa 席产出」单席义务已落 [workflow](../../references/workflow.md)（不含时序默认）；时序默认随 R1/U1 送确认 |

## 三、本轮建议与落地（R7~R12）

| 编号 | 问题一句话 | 落点文件 | 状态 |
|---|---|---|---|
| R7 | 主会话故障韧性条款组缺失 | SKILL.md、references/runtime.md、references/documents.md、references/android-mcp.md | 已落地并经安装管线同步（2026-11-25） |
| R8 | 席位认证/配置类故障缺处置协议、降级链缺真源指针 | references/runtime.md、references/documents.md、tooling/build_package.py（host_docs zcode 宿主） | 已落地并经安装管线同步（2026-11-25） |
| R9 | 三职派发触发点未定向：终裁回 adjudicator 席、用例设计与走查断言回 qa 席 | references/quality.md、references/workflow.md | 已落地并经安装管线同步（2026-11-25） |
| R10 | 诊断建议缺逐条处置台账 | references/documents.md + 本文件（首个台账实例） | 已落地并经安装管线同步（2026-11-25） |
| R11 | 批内教训缺轻量留痕、release 产物缺资源抽验门禁 | references/documents.md、templates/development.md、templates/acceptance.md | 已落地并经安装管线同步（2026-11-25） |
| R12 | 派发简报冗长、审查报告未强制落盘 | templates/dispatch.md、references/runtime.md | 已落地并经安装管线同步（2026-11-25） |

规格外改动补登：tooling/build_package.py（mtime 2026-11-25 01:01，属本批时间窗）含 write_bundle 输出 symlink 拒写检查（第 166-168、173-174、186-187、216-217 行），超出 R8 规格文本（仅授权 host_docs zcode 宿主补降级链真源指针），且未见于既往批次台账；经 python3 -m py_compile 通过、python3 -m unittest discover -s tooling 23/23 PASS，功能影响排除。该改动的规格归属（收回或补授权）待该文件责任方确认，本台账先行如实登记。

## 四、宿主与配置项

- H1（回合因模型错误死亡时的通知与限额重置后自动唤醒）：宿主能力缺口，待宿主演进；技能侧已由 R7 补齐活回合内协议。
- H2（子代理 mobile-mcp 工具可见性）：待宿主支持；android-mcp.md 已留分流条款。
- H3（CC-Helper-Android 项目记忆 fused-android-seats-reconfigured-2026-11-23.md 第 20 行污染）：已于 2026-11-25 经用户授权更正——更正误记「无预配 fallbackChain」，写明降级链唯一真源=package-config.json 的 roles[].fallbackChain、席位键为 id、链不渲染进安装件。

## 五、管线与核验（已完成同步）

档案层条款落地执行日期为 2026-11-25。安装管线已于同日执行并全部通过：python3 -m py_compile build_package.py → build_package.py --build → install_zcode.py（只读检查）→ install_zcode.py --apply，四步退出码 0/0/0/0；安装备份自动写入 docs/history/20261124T171410330538Z-zcode-sync/。同步后确定性核验 16/16 通过（python3 -I 只读脚本）：移植zcode 快照 vs ~/.zcode 生效副本逐字节一致（skills 与 agents 全部文件）；生效副本 10 个文件新条款关键词（活探针、认证/配置类错误、唯一真源、报告必须落盘、账户窗口、短报、本批可复用教训、承载替代、逐条登记处置状态、重启或续跑后的首条消息、统一终裁、不由主理人亲写、精简档、资源抽验×2）逐一命中；build_package.py 语法完好且含链真源指针；适配包 zcode 版 host-runtime.md 含链真源、claude/codex 版未混入。管线未执行前的历史实测记录（生效副本关键词 0 命中、mtime 停留 11-23 等）已被本次执行取代。本台账的静态成文不等同于新会话运行时验证——落地效果待开新会话实测。
