# 小程序测试专家团（fused-mp-test-team）

> 融合团队③ · 当前规则：2026-10-31整体审查优化版 · 团队仅档案，尚未安装或真实运行

②交付后的独立功能验收团：输入①需求/原型交接与②开发交接，充分理解需求→设计用例→按证据边界多轮执行→用户转交缺陷给②→修复后回归→独立裁决。范围包括小程序和配套Web管理端，API作为业务闭环环节；不做白盒/单测/构建门禁，不修业务代码，不碰发布提审。

~~~text
①需求原型：需求/AC/view/P及确认版本
    → ②开发：契约/实现/CR/QA与环境交接（实际handoff-dev路径）
    → ③测试：独立实测＋有据采信→缺陷→用户转交②→回归→验收
三团共用项目唯一工作共识与决定台账；专业产物各自维护。
~~~

## 当前约定

| 事项 | 规则 |
|---|---|
| 三档分界 | ②适用完整证据可抽样重验；边界不足/缺失/失效全量补足；③约定独有闭环实际验证。冒烟/P0-P1/高风险及选中样本均③必测 |
| 证据 | 方法×环境与Mock边界×断言证据，按AC判断适用性；③实测、③有效历史证据、②采信分列，采信不生成③PASS |
| 门禁 | 必需AC全部必需断言充分、③必测含P0/P1通过、无未关闭P0/P1缺陷；低优先级遗留有用户明确风险接受才可有条件通过 |
| 入口 | 全新/回归/续跑/仅设计；scope可限定冒烟、一轮、指定回归、状态查询。局部任务完成不等于全周期done |
| 六席 | 主理人/设计师/Web·API执行/小程序执行/复用视觉agent/独立裁决官，按需派发；GUI默认串行，共享资源与文件单人负责 |
| 记录 | docs/testing/专业文档；项目沿用①②唯一WORKING-CONTEXT/决定台账；每周期cycles/{cycle-id}/state.md，写前登记意图，恢复先查对象不重放 |
| 回流 | A/B充分即可用户转交②；C定位/修法有据填写，无据待②定位；业务缺陷、需求冲突、测试资产、环境问题分别路由 |
| 升级 | 同缺陷连续2次有效修复失败升②，累计3次升用户；与②尝试记录去重，无修复和工具重试不混计 |
| 授权 | 设计/执行双档；既有明确授权沿用，可一次授权操作清单；缺授权仅暂停依赖动作，生产/疑似生产库禁写 |
| 适配 | 规范入口/fused-mp-test-team和明确团名，不独占“验收测试”；既有qa/fullstack-e2e等保持并存；待用户发起团队安装 |

开发版/体验版为默认被测版本；wechatide现场核验，不可用时按实际能力手工执行或记录BLOCKED。真机用户侧材料按手工证据回收；Mock/回调重放不证明真实第三方投递。环境复用②交接单栈，清理及交还留证。

## 成员与来源

| Agent ID | 花名 | 职责与主要来源 |
|---|---|---|
| mp-test-lead | 验得真 | 编排、记录、授权与交接；code-review-team/fullstack-e2e/研究参数卡 |
| mp-test-designer | 虑得周 | 可追溯用例、采信审核与覆盖；qa/fullstack-e2e |
| mp-test-executor-web | 跑得遍 | Web/API真实执行、留证和资源交接 |
| mp-test-executor-mini | 摸得着 | 桥接/手工小程序执行、真实链路边界与用户侧回收 |
| e2e-visual-judge（复用） | 沿用原身份 | 只读图像判定pass/fail/inconclusive；交互和几何终裁由执行席补证 |
| mp-test-adjudicator | 判得明 | 独立门禁、证据核对、C区有据建议；不执行、不猜源码修法 |

来源落点和未引入名单见 [sources](references/sources.md)。裁决官专业结论由主理人原样登记state；所有跨席位消息经主理人中转。

## 当前规则入口

| 内容 | 权威入口 |
|---|---|
| 范围/阶段/授权/升级 | [orchestration](references/orchestration.md) |
| 唯一入口/目录/编号/写入责任/恢复 | [documents](references/documents.md) |
| 采信/统计/五态/门禁/视觉证据 | [evidence](references/evidence.md) |
| 双端/API/环境/数据与资源 | [execution](references/execution.md) |
| 需求理解与冲突回流 | [discussion](references/discussion.md) |
| 缺陷三区/分流/回归/关闭 | [defects](references/defects.md) |
| 宿主/依赖/安装自验 | [runtime](references/runtime.md) |
| 具体场景验证 | [self-check](references/self-check.md) |

## 档案结构与运行状态

5份角色提示词；9份references；8份templates（含results与dispatch-brief）；dependencies保存共享视觉agent快照；history保留设计决定、沟通、审查、验证和优化前快照。当前文档只保留现行规则，历史决定不改写。

ZCode未来安装：主理人→fused-mp-test-team技能，4名新成员→fused-mp-test-* agents，视觉继续复用。references/templates随包部署，外部依赖现场解析。首跑需②冒烟和真实开发交接，以及③七项能力/降级自验；未验证能力如实标注，独立可执行范围可继续。

本团尚未安装；共享视觉依赖已按本轮授权修正文案并同步[快照](dependencies/README.md)，不等于本团真实派发或视觉服务已验证。调整依据见 [决定台账](history/decisions.md)，实施与验证见 [优化记录](history/2026-10-31-review-optimization.md)。
