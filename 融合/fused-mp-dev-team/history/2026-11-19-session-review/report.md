# 开发团会话复盘与优化

日期：2026-11-19（Asia/Shanghai）。对象：会话「根据审查结果优化小程序」，ID `01a1e629-51d7-7bd2-aad8-2b0bec3044d6`。用户授权检查执行过程并优化 `/Users/LXH/claude/WorkBuddy-content/融合/fused-mp-dev-team`。业务项目只读，不在本次维护中重判或关闭业务 AD。

## 证据范围与结论

通过 read_thread 从最后一轮逐页读取到首次请求，检查用户指令、有效进度/终答与任务轨迹；大轮次先结构化筛选，未把所有工具输出读成全文。再定点读取本地原始会话及业务任务书、首轮 testing、修改单、R4 testing。原始会话：`/Users/LXH/.codex/sessions/2026/11/17/rollout-2026-11-17T05-00-30-01a1e629-51d7-7bd2-aad8-2b0bec3044d6.jsonl`。业务证据根：`/Users/LXH/claude/CC Helper/docs/development/project/`。

会话有实际修复、原症状回归和失败保留，不能把耗时全部归于技能。多次 429、运行服务错误、锁屏及窗口丢失是实际外部限制；旧规则也已要求有据恢复、避免空轮询和限定增量复核。本次针对仍反复出现的决策缺口，不新增一套审批/证明系统。

| 观察 | 依据 | 调整 |
|---|---|---|
| 已保存的 123.45 账目一度替代未保存新增表单，R3 后又需要 R4 组合补测 | 会话 2026-11-18 续跑末尾 testing 指出对象偏差；任务书 `tasks/T-review-001.md` §3 A2 指定未保存草稿、组合表单与三分支 | QA 执行前将原关闭条件拆成对象/初态/分支/观察时点；不以相同数值替代对象身份 |
| R4 三分支读到原对象仍在栈，却未实际返回并新读；直接回 overview | `reviews/DEV-review-20261117-01/recheck-4-testing.md` TC02–04、原日志行 64/68/71/75 | 每分支完成真实返回及生命周期后的断言，再切下一分支；执行段结束按闭合表查漏 |
| 后续复核提升了方法要求，但原有采信依据没有充分对账 | 首轮 `round-1-testing.md` testing-003 明写“现有栈外草稿、晚到识别与撤销矩阵直接复用”；任务书第 48 行区分真实识别与回填修复前提；R4 却将真实 AI key/真实请求及旧撤销真实触发列缺口 | 原条件漏执行与新增要求分列；逐断言核真实接线/受控回调/外部契约。新增阻塞要依据和可达风险，撤回采信要反证。不直接据此宣布原 AD 通过 |
| 缺失临时源码后，反复在沿用运行实例和重建之间切换 | 2026-11-19 会话多次记录隔离工程缺 app.json、ledger/add JS/WXML；随后重建副本并重新验证窗口/键空间 | 隔离工程保留至下游消费者与恢复确认结束；运行页存在不等于当前版本可核；特殊观察通道先最小验证 |
| 并发已变更为 N=10，压缩后又回报 N=2；之后自行纠正 | 原始会话行 11731 为侧对话转交变更，11749 确认 N=10/宿主4；后续恢复消息回退到2 | 同任务最新明确修改带来源/时间及替代旧值，用户预算与宿主上限分列 |
| 多份状态文档反复更新，并出现与评审官文本竞争；最后仍以等待裁定结束 | 会话后段明确报告补丁未命中/文本竞争；最后终答是 testing 完成、已交评审官等待回传 | 原件各自单写，主理人只更新恢复指针，阶段交付再汇总；无新事实不写。计划内任务仍在执行或有未消费结果时继续消费收尾 |

## 实施范围

- `references/testing.md` 与 `templates/test-record.md`：组合/补测闭合表、逐分支返回新读、分层验证；仅有争议、方法失效或高成本原生复测时校准计划，普通用例不强制新增预审。
- `references/review.md` 与 testing 成员：一次列全已知缺口、要求变更依据、旧采信适用性与可达性分流。
- `references/wechatide.md` 与 QA 成员：测试工程生命周期、运行版本边界、特殊观测前置。
- `references/runtime.md`、`references/documents.md`、当前检查点模板及 lead：最新授权、诊断停止条件、单一写入和实际收尾。
- `package-config.json` 仅修改 dev 版本；更新维护入口，通过原生成器同步本团 Codex 安装/快照。其他团队及其他宿主安装保持不变。

维护前 Codex 磁盘包/快照版本为 `2026-11-16-channel-boundaries-v4`，源配置为 `2026-11-17-audit-v1`；只读包检查列出 24 个不同步路径（安装/快照合计），不是安装遭篡改的判定。本次同步也带入源稿已有的异步语义、改动覆盖、验证成本等更新。旧会话开场加载的入口可从原始会话确认，不能据磁盘版本断言它后来已加载所有新引用。

修改前 109 个文件备份与 SHA-256 在 [before-manifest.json](before-manifest.json)，243 个非目标安装文件摘要在 [protected-installations.json](protected-installations.json)。自动同步备份另由生成器保留，本次禁用滚动删除历史备份。

## 验证

已完成源稿修改与 Codex 安装/快照同步，版本 `2026-11-19-evidence-closure-v1`。

| 检查 | 结果/证据 |
|---|---|
| `python3 -m unittest discover -s fused-mp-tooling -p 'test_*.py' -v`（cwd 为融合目录） | 86/86，通过；[完整日志](tooling-tests.log)。验证维护工具的生成/迁移/漂移保护等机械行为，不证明新增规则的执行效果 |
| `quick_validate.py /Users/LXH/.codex/skills/fused-mp-dev-team` | `Skill is valid!` |
| `team_package.py --target codex --team dev --apply --keep-snapshots 0` | 成功同步34个路径，未滚动删除备份；[同步结果](sync-result.json) |
| 同步后相同目标只读检查 | `ok=true`，0差异/0错误；192个源链接、137个安装链接；[原输出](post-sync-check.json) |
| 安装件与快照、manifest、成员配置 | 36个产物哈希与快照字节全部相符，9个TOML解析通过；[核验摘要](validation-summary.json) |
| 非目标范围 | 243个预存安装文件全部无变化，配置仅dev.version发生变化；同上核验摘要 |
| 本次差异 | 对修改前备份检查实际差异，[维护差异](source-changes.patch)；`git diff --check`通过 |

另对新规则做人工情景审阅（不是代理运行测试）：单条低风险验证不需组合表或方法预审；需求明示真实服务时仍须实际链路；已接受的受控回调仅在边界成立时复用；未返回原实例的分支仍不能PASS；同任务N变更与宿主容量分别恢复；环境受阻不重放未知写入，已就绪的其他工作继续；有待消费的评审回传时不能以“等待”作为已完成终答。各情景未发现与现有四要件/原维度独立核证冲突。

实际新会话派发、真实 GUI 与长期恢复仍为 **NOT-VERIFIED**，`runtime_verified=false`；不声称已证明提速，也不将原会话的AD016/AD017改为通过。旧会话及已创建成员没有热加载验证；再次使用时应核实际加载版本。

## 用户追加：同步 ZCode

2026-11-19 用户追加“zcode也帮我同步改掉”。沿用同一源版本，通过 `team_package.py --target zcode --team dev --apply --keep-snapshots 0` 将 ZCode 从 `2026-11-17-audit-v1` 更新为 `2026-11-19-evidence-closure-v1`；同步22个路径，自动保留覆盖前备份，未删除历史备份。前文“其他宿主未变”是第一阶段 Codex 同步的范围与结果，本追加阶段只更新 ZCode 开发团。

- 同步后只读包检查通过：0差异/0错误，192个源链接、137个安装链接。
- 36个产物全部与清单哈希及快照字节一致，安装/快照 manifest 也相同。
- 9个成员的完整 frontmatter 与同步前一致，模型、思考等级及工具设置均保留。
- 本阶段243个非目标安装文件（含Codex开发团）全部无变化。
- 生成器与业务规则未再修改，沿用本轮86项维护测试结果；ZCode真实运行仍未验证。

证据：[同步前状态](zcode-before.json)、[同步输出](zcode-sync-result.json)、[同步后检查](zcode-post-sync-check.json)、[核验摘要](zcode-validation-summary.json)。
