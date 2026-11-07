# 长会话优化与验证 · 2026-11-07

版本 `2026-11-07-long-session-v1`。源优化、同步与限定验证已完成。

## 来源与现状

完整分页读取两段指定会话（7与8个turn），提取用户指令、最终交付与定向过程，另核对应项目round7/8及设置优化初审/复审材料。摘要见 [沟通记录](../conversations/2026-11-07-long-session-optimization.md)，原摘录见 [会话证据](2026-11-07-long-session-evidence/thread-excerpt.json)。SaaS最终PASS但首载原始根因未知；另一项目逻辑缺陷关闭但真实入口/视觉未验证。技能维护不改变这些业务结论。

## 实际修改

- 调度：有效并发限制进入简报、恢复点与整个子任务树；串行时等前席结束、消费结果及释放资源。未设所有用户默认单席。
- 状态：共享设置的归属/消费端/草稿与失败语义，失权后已打开内容及正常外部失败的区别，直接补在既有连续操作规范。
- 证据：实际版本、场景重置批次和对象号共同定位，标签错用追加勘误，跨场景同号对象不能拼接。
- 首载：真实失败保留稳定问题；后续刷新成功不抹除，根因未知与可恢复保护分别裁决。
- 交接：最小报告及时落盘，复审只写本轮增量与基线引用，避免重复覆盖表/指纹/派生统计占席；不降低必要证据门槛。
- 打包：修复代码围栏后的普通文本被误当行内路径，导致Codex安装稿漏转换ZCode宿主名称；独立回归已观察修前失败、修后通过。

## 验证

- 独立前向验证：一个无父历史代理，仅候选技能与4个虚构请求；首次429且无产物，确认停止后同席接续一次。4个情景均形成符合范围的交接决策，见 [原输出](2026-11-07-long-session-evidence/trial-output.md) 与 [核读结果](2026-11-07-long-session-evidence/scenario-assessment.json)。未模拟声称实际调度或GUI成功。
- 工具回归 **71/71**，见 [日志](2026-11-07-long-session-evidence/package-tests.log)。新增生成器用例在本轮前源码上失败、修后通过，见 [对照](2026-11-07-long-session-evidence/host-mapping-regression.json)。
- 候选及最终安装技能 `quick_validate` 通过；5个Codex成员TOML可解析、必需字段非空，Codex入口宿主说明已正确。
- 三宿主同步成功：ZCode24、Claude Code26、Codex24个文件变化（各含安装与快照），见 [同步](2026-11-07-long-session-evidence/package-apply.json)。仅选择req团队，模型配置不变。
- 最终只读检查 **29份源Markdown、107条源本地链接、每宿主60条安装链接**，三宿主零差异、错误为空；准确计数以 [最终包结果](2026-11-07-long-session-evidence/package-final.json) 为准，`runtime_verified=false`。
- **2223份**其他团源/安装及两项目需求证据哈希未变，配置仅req版本变化，见 [完整性核验](2026-11-07-long-session-evidence/integrity-check.json)。`git diff --check`通过。
- 本轮前快照和差异独立于已有未提交改动，见 [备份索引](2026-11-07-long-session-evidence/baseline.json) 和 [本轮源差异](2026-11-07-long-session-evidence/source.diff)。修改前已有cc/codex清单与当前生成器指纹差异，本轮重新生成后已消除，未绕过漂移保护。

## 范围与限制

只修改需求团维护源及必要生成器/回归，按目标req同步已有ZCode、Claude Code、Codex安装与快照。原业务项目、其他团安装和原版档案不修改；既有未提交修改以本轮前快照作比较，不覆盖。未运行完整真实需求/多端原型链，不据此声称耗时或token已减少。
