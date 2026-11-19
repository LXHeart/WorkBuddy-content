## ZCode 适配与真实能力

包根：`{{skill_root}}`。主会话即主理人，用真实 Agent 工具派发下表成员，`subagent_type` 取精确标识；不虚构 TeamCreate。视觉判定席为**本团 `fused-mp-test-visual-judge` agent「看得清」**（只读截图判定 pass/fail/inconclusive，每批≤8 张）；其读图通道、能力与 JSON 协议按 [运行规范](../fused-mp-test-team/references/runtime.md) 现场核验，不凭档案快照宣称已生效。

| 席位 | Agent ID |
|---|---|
| 测试设计师 虑得周 | `fused-mp-test-designer` |
| 执行工程师(Web·API) 跑得遍 | `fused-mp-test-executor-web` |
| 执行工程师(小程序端) 摸得着 | `fused-mp-test-executor-mini` |
| 裁决官 判得明 | `fused-mp-test-adjudicator` |
| 视觉判定员 看得清 | `fused-mp-test-visual-judge` |

测试生命周期与澄清已内置；设计读 [test-design](../fused-mp-test-team/references/test-design.md)，微信操作读 [wechatide](../fused-mp-test-team/references/wechatide.md)，视觉读 [visual](../fused-mp-test-team/references/visual.md)。不加载 fullstack-e2e、qa 或共享视觉 agent；微信优先官方MCP，未暴露则查wechatide CLI，无需Computer Use前置。可按包内指南读取开发者工具自带SKILL/schema/help核实接口，不引入其他测试生命周期。派发卡 runtime_capabilities 记录实际入口、clientName、版本/授权/原生读图及核验结果。

能力自验/仅设计不以②冒烟为前置；首次完整业务验收需真实开发交接、适用冒烟证据与③能力自验（七项清单见 [运行规范](../fused-mp-test-team/references/runtime.md)，场景见 [自验清单](../fused-mp-test-team/references/self-check.md)）。与既有技能并存：只有"验收测试/仅设计用例"诉求且无①②交接语境时，不抢占 qa/fullstack-e2e 的触发。
