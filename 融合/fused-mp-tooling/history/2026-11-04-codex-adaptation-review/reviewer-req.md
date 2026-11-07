主会话原样保存 `/root/audit_req` 最终回传；角色 `fused-mp-req-reviewer`，派发使用 `fork_turns=none`。以下为原文。

结论：**REVISE**。已确认 4 项 Codex 适配问题；本次只读审查，没有修改文件或启动业务流程。

实际身份与能力：本席已加载“评审官 · 挑得准”角色指令，与 [fused-mp-req-reviewer.toml](/Users/LXH/.codex/agents/fused-mp-req-reviewer.toml:7) 一致，并实际读取源稿、安装包、快照及相关维护代码。读取能力已验证；其他成员运行、文件写入、浏览器、图片输入和跨会话恢复未实测。

| 维度 | 本次适用范围 | 结论 |
|---|---|---|
| 需求 | 编排、恢复和安装契约 | REVISE |
| 原型行为 | 制作与评审规范是否等价移植 | REVISE |
| 原型视觉 | 未请求具体原型画面评审 | N/A |
| 平台 | 未涉及微信政策事实核验 | N/A |

1. **R-CX-REQ-01：展示型原型的交互冒烟规则未同步。**  
   源 [prototyping.md:39](/Users/LXH/claude/WorkBuddy-content/融合/fused-mp-req-team/references/prototyping.md:39) 要求检查退役入口残留、默认隐藏走查工具、排查 console 错误，并限制修改过逻辑的副本证据；安装 [prototyping.md:37](/Users/LXH/.codex/skills/fused-mp-req-team/references/prototyping.md:37) 后直接进入独立复核，缺少整段。源 [原型师提示词:24](/Users/LXH/claude/WorkBuddy-content/融合/fused-mp-req-team/提示词设计稿/mp-req-prototyper.md:24) 的“默认隐藏、按需触发”也被安装 [原型师:20](/Users/LXH/.codex/agents/fused-mp-req-prototyper.toml:20) 保留为旧版“可折叠”。触发于展示型制作、导航重构或交付验证，可能遗漏残留入口与运行错误，或直接展示调试控件。建议同步原型师及对应规范，连同源 [review.md:17](/Users/LXH/claude/WorkBuddy-content/融合/fused-mp-req-team/references/review.md:17) 的行为证据判定一并恢复。责任：Codex 包维护者。

2. **R-CX-REQ-02：大改轮的回归与收口要求未同步。**  
   源 [review.md:45](/Users/LXH/claude/WorkBuddy-content/融合/fused-mp-req-team/references/review.md:45) 要求里程碑全量回归、影响无法界定时扩大回归，以及检查器变化后的针对性自检；安装 [review.md:41](/Users/LXH/.codex/skills/fused-mp-req-team/references/review.md:41) 后直接进入按功能交接。源 [runtime.md:36](/Users/LXH/claude/WorkBuddy-content/融合/fused-mp-req-team/references/runtime.md:36) 的“大改轮以评审及状态落盘完成为准、时间不足优先保评审、意外中断先核现场补记”也未出现在安装 [runtime.md:34](/Users/LXH/.codex/skills/fused-mp-req-team/references/runtime.md:34) 后。触发于多模块合并、跨范围重构或中断恢复，可能仍按日常局部复核收口，遗漏源稿要求的回归与恢复处理。建议同步这两处规则。责任：Codex 包维护者。

3. **R-CX-REQ-03：角色派发参数写错。**  
   安装 [SKILL.md:102](/Users/LXH/.codex/skills/fused-mp-req-team/SKILL.md:102) 明确要求使用 `subagent_type`；本会话真实接口 `collaboration.spawn_agent` 的角色字段是 `agent_type`，没有 `subagent_type`。触发于照入口构造派发参数时，会造成无效参数或角色映射失效。建议改为“按现场接口的角色字段传入精确 Agent ID”，并注明当前接口为 `agent_type`。本席成功加载角色，说明角色本身可运行；本项确认的是映射文案错误。责任：Codex 入口适配维护者。

4. **R-CX-REQ-04：Codex 包清单未按实际产物重建。**  
   [package-manifest.json:100](/Users/LXH/.codex/skills/fused-mp-req-team/package-manifest.json:100) 起登记 5 个 `.md` 成员文件，实际安装均为 `.toml`。只读逐项校验得到：**5 个登记路径不存在、8 个产物哈希不符、5 个源文件哈希不符**；例如 [SKILL.md 哈希条目:120](/Users/LXH/.codex/skills/fused-mp-req-team/package-manifest.json:120) 与当前文件不符。触发于完整性校验或后续按清单进行漂移检测时，无法可靠识别安装基线，也没有覆盖实际 TOML 成员。建议根据最终 Codex 产物重新生成路径及哈希，再同步快照；不能仅修改 `install_root` 和 `target`。责任：Codex 生成与安装维护者。

已核实的正常项：23 个安装文件与对应 Codex 快照逐字节一致；扫描到的本地 Markdown 引用均存在；共用交接约定与源文件逐字节一致，`requirements_handoff_path`、原型、设计与平台路径字段完整。主理人入口化、成员 TOML 化、路径绝对化属于合理宿主适配，未计为问题。

未验证边界：未执行完整团队业务流程、升级写入、真实交互或恢复演练；没有据此宣称这些能力通过。建议先修正上述适配与清单，再在新会话核验角色加载和限定范围的运行自验。
