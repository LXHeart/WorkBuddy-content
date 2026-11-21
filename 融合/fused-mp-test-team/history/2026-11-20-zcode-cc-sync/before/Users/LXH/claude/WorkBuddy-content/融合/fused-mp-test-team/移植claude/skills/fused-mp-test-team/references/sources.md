# 来源与取舍：机制落点

仅维护溯源时阅读本页，业务运行不要求读取原技能或历史档案。③机制级吸收，不整档移植原专家。历史预研见 [预研稿](/Users/LXH/claude/WorkBuddy-content/融合/fused-mp-test-team/history/2026-10-31-pre-research-梳理.md)；当前下表区分已落实规则与仅供参考的思想，文本落地不代表运行能力已验证。

| 来源 | 吸收与状态 | 当前落点及边界 |
|---|---|---|
| [code-review-team](/Users/LXH/claude/WorkBuddy-content/专家团/code-review-team/README.md) | 已落实：确认闸门、受控执行、证据不足不放行、问题结构和防注入 | orchestration/evidence/defects/runtime；不照搬9席、Python工具链或无据源码定位要求 |
| fullstack-e2e（历史方法来源） | 已落实：生命周期、scope/depth、phase/status/verdict、必需项/P0-P1门槛、deferred、恢复和GUI串行 | orchestration/discussion/execution/evidence与state/results；原技能并存，③不双写.e2e |
| qa（历史方法来源） | 已落实：六类覆盖、风险定深度、API清单、探索置信度、影响分析回归 | test-design/设计师/用例模板/execution/defects；运行不调用原技能，不因固定轮数机械全量 |
| [software-company](/Users/LXH/claude/WorkBuddy-content/专家团/software-company/README.md) | 已落实：分级入口和修复回归纪律思想 | orchestration/defects；不引入业务自修席位、不照搬固定轮数通过 |
| [product-pm-expert](/Users/LXH/claude/WorkBuddy-content/专家/product-pm-expert/README.md) | 已落实：按既定需求的业务风险检查；仅参考：review-corpus话术、专家包regression-checklist | execution/设计师/计划：资金幂等、对账/资损告警等按AC/P适用；影响回归主要来源是qa/fullstack-e2e，非司南包自检清单 |
| [design-engine](/Users/LXH/claude/WorkBuddy-content/专家团/design-engine/README.md) | 仅参考：多维质量检查思想；不采用固定3/5分值门禁 | 本团以可判定AC/证据规则验收，不照搬第3轮强制通过 |
| [gpt-researcher-team](/Users/LXH/claude/WorkBuddy-content/专家团/gpt-researcher-team/README.md) | 已落实：参数卡跨席位传递 | dispatch-brief；增加基线、范围、授权、资源和写入责任 |
| [小程达](/Users/LXH/claude/WorkBuddy-content/专家/we-chat-mini-program-developer/README.md)、[云开发工程师](/Users/LXH/claude/WorkBuddy-content/专家/miniprogram-clouddev-expert/README.md) | 已落实：平台风险现场核验、故障换路由；历史限制仅作核验线索 | execution/runtime；不承诺历史工具版本和平台规则永久有效 |
| [ui-designer](/Users/LXH/claude/WorkBuddy-content/专家/ui-designer/README.md) | 仅参考：可量化视觉/无障碍标准 | 设计师按用户已确认标准和适用端生成断言，不机械把Web规则套到小程序 |
| [workspace-builder](/Users/LXH/claude/WorkBuddy-content/专家/workspace-builder/README.md) | 已落实：空数据/日期/初始化冒烟检查思想 | execution；不引入整套单文件工作台 |
| [product-strategy-team](/Users/LXH/claude/WorkBuddy-content/专家团/product-strategy-team/README.md) | 已落实：四固定区报告与摘要交付 | acceptance-report；本团门禁仍由evidence定义 |
| [ai-content-creator-team](/Users/LXH/claude/WorkBuddy-content/专家团/ai-content-creator-team/README.md)、[senior-developer](/Users/LXH/claude/WorkBuddy-content/专家/senior-developer/README.md)、[code-review-expert](/Users/LXH/claude/WorkBuddy-content/专家/code-review-expert/README.md) | 已落实：能力预检、超时通报、禁止原样重派、升级求助与证据定位思想 | runtime/orchestration/defects；事实与推测分开，缺行号不阻塞黑盒缺陷 |
| e2e-visual-judge（历史协议来源） | 已内化为本团 mp-test-visual-judge；不再调用外部 agent | [视觉协议](/Users/LXH/.claude/skills/fused-mp-test-team/references/visual.md)；原生读图、只读JSON与几何复核，未实测不宣称可用 |
| wechatide 随工具分发的官方接口说明（本机 v0.3.11，2026-11-01 核对） | 测试操作指南内置，实际 CLI/权限仍须宿主提供 | [微信指南](/Users/LXH/.claude/skills/fused-mp-test-team/references/wechatide.md)；不加载外部测试技能 |

规则目录中每项具体执行语义以对应权威规范为准，来源文档不自动给当前任务新增范围或授权。

## 未引入与并存

content-writer属于内容写作，未引入；xhs-copywriting-team的落盘沉淀思想已由共享记录/state覆盖，不引入其工作流。software-team/verify仍属开发内环节，③不重复单测/构建门禁。miniprogram-code-review并存，其交接只作风险线索，静态结论不转执行PASS。记忆三库继续待首次真实运行后按痛点评估。

当前版本仅维护本团规则与本团专属视觉agent；外部共享视觉agent保持原样，原版专家档案与上述既有技能正文/触发词不改。其他团队的领域工作流、席位数量和强制通过机制不引入。

## 六席与花名

①问到底/写明白/有格调/造得出/守得住/挑得准；②办得成/立得住/跑得顺/摆得平/撑得起/挑得细/守得牢/疑得深/裁得准/测得全。
③验得真/虑得周/跑得遍/摸得着/看得清/判得明；视觉席为本团 mp-test-visual-judge，ZCode 为 fused-mp-test-visual-judge。

## 2026-10-31 工作流补充来源

本轮借鉴范围、固定上游版本与未验证边界见 [工作流实施记录](/Users/LXH/claude/WorkBuddy-content/融合/fused-mp-test-team/history/2026-10-31-workflow-optimization.md)。资料是研究证据，不赋予子代理、安装、Git 推送或外发权限。包升级时按 [维护工具](/Users/LXH/claude/WorkBuddy-content/融合/fused-mp-tooling/README.md) 核源稿/安装/快照；实际业务不必每次重读来源库。
