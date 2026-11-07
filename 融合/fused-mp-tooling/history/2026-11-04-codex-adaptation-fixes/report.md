# Codex 适配问题修复记录

修复批次：2026-11-04。依据：用户授权修复 [复核报告](../2026-11-04-codex-adaptation-review/report.md) 中的 5 项问题。已完成源维护工具修改、回归、独立正确性复核，以及三团 Codex 生效件和仓库快照同步。

## 问题闭环

| 问题 | 修复结果 | 核验 |
|---|---|---|
| CX-01 派发参数错误 | 三团入口使用 `agent_type`，Codex runtime 附录说明现场 schema 映射与 `fork_turns="none"` 独立发现 | 生成入口检查、TOML解析、正确性复核 |
| CX-02 需求团漏同步 | 从当前源稿重新生成；需求团版本为 `2026-11-04-behavior-review-v1`，补齐4份规范及原型师规则 | 源哈希、产物哈希、安装与快照逐字节核验 |
| CX-03 manifest 失真 | schema=2 登记真实 `.toml` 路径、最终产物哈希及真实源文件，保留 `test-zcode-adapter.md` 的来源身份 | 19个角色和79个非manifest产物核验；3个manifest与快照一致 |
| CX-04 无 Codex 同步 | 新增 `--target codex`/`--codex-root`；`all` 覆盖三宿主，默认仍为 ZCode | 首次安装、旧包接管、备份、漂移保护、宿主隔离和幂等回归 |
| CX-05 快照混入源扫描 | `current_sources` 排除 `移植codex`；选中宿主单独校验安装与快照 | 失效Codex快照路径不阻断仅ZCode同步的回归 |

维护入口：[team_package.py](../../team_package.py)、[维护说明](../../README.md)、[Codex运行附录](../../codex-runtime-appendix.md)。三个安装说明已更新。

Codex 专业正文由当前可维护源派生，不从旧安装拷贝。旧转换包无可靠产物清单，首次接管使用安装与快照的逐文件一致性；有本地差异、缺清单或旧已登记文件缺失时拒绝覆盖。真正空的新安装根允许首次安装，仓库携带的异机快照先备份。schema=2 后按实际 TOML 和技能产物哈希检测改动与缺失，新路径已存在不同内容也拒绝覆盖。选中多团时先检查全部，再执行写入。

## 验证结果

- **70 项自动测试全部通过**，含原49项与新增21项。覆盖换根、TOML特殊字符串、准确manifest/来源、旧清单接管及拒绝、已安装文件编辑/删除、新路径冲突、同目标跨团预检、三宿主隔离、闭合引用、只读检查和幂等。详见 [QA原始回传](qa-final.md)。
- 真实源生成的三个入口均通过 skill-creator `quick_validate.py`，见 [校验结果](skill-validation.json)。
- 独立正确性复核无未闭环阻塞；期间发现的其他宿主清单结构错误会中止 `all` 的问题已修复并回归。空安装根与旧快照边界也完成独立复核。见 [审查回传](correctness-review.md)。
- 实际 Codex 同步成功，写入前自动备份。首次同步见 [apply-result.json](apply-result.json)；最终生成器指纹同步见 [final-apply-result.json](final-apply-result.json)。
- 随后重复 `--target codex --apply` 返回 **0 改动**，见 [幂等结果](idempotence-result.json)；只读检查也通过，见 [只读结果](readonly-result.json)。
- 82个安装文件（含3个manifest）与快照一致，19个TOML可解析，254条本地引用有效；源文件与最终产物哈希均匹配。见 [实际安装核验](verification.json)。

回归中额外修复的两个接管边界：已有安装却两侧manifest均缺失时必须拒绝；安装根确实全空时不应被异机快照阻止首次安装。这些用例与其他宿主损坏清单的隔离用例均保留，避免再出现同类覆盖或阻断问题。

## 备份与范围

各团 `history/snapshots/20261104T155644772491Z-package-sync/` 保留首次同步前的安装件与快照；最终指纹更新也由工具另行备份。维护脚本、配置、说明的修前内容保存在本目录 before/。

本次实际只同步 Codex；ZCode 与 Claude Code 生效文件经修前哈希对照未变化，既有 package-config 取值全部保留，仅新增 Codex 运行附录配置。三宿主 `all` 的行为在临时目录测试，未对真实三个安装根执行 `--target all --apply`。共享生成器指纹变化可由其他宿主下次显式同步刷新，不能据本次结果声称其他宿主安装也已升级。

未修改原版提示词、原版插件/技能档案、逆向总档案或全局 Codex 配置；未提交或推送 Git。仓库内原有其他任务改动保留。

更新后请在新会话核验实际加载版本。此前已验证代表角色派发和合成图像通道；本次完成的是适配修复与安装验证，未把完整团队业务流程、微信/浏览器操作或跨会话恢复标为已验证。各manifest继续保留 `runtime_verified=false`。
