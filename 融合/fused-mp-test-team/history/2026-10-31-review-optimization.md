# 2026-10-31 整体审查优化记录

依据D-U19（用户：「帮我按照优化建议进行优化吧」）与D-A03。团队仍未安装、未实跑。本记录说明已实施文本与静态走查，不代表业务验收通过。

## 变更映射

| 审查项 | 实施位置 | 具体结果 |
|---|---|---|
| R01门禁 | evidence、orchestration、裁决官、计划/报告/state | 必需AC逐断言、③必测/P0-P1、缺陷与风险接受完整判定；pending和局部任务分离 |
| R02抽样与统计 | evidence、orchestration、设计师、coverage/计划/报告 | ③实测与②采信分列；采信审核字段、原版本/无影响依据、样本失败扩测、分母与attempt去重 |
| R03用例字段 | 设计师、test-cases/test-plan/coverage | 优先级、必需/冒烟、P-ID、角色/对象/租户、依赖与清理；core/full-matrix范围定义 |
| R04恢复入口 | documents、主理人、state/dispatch-brief | 沿用①②唯一context/decision路径；实际handoff-dev映射；不创建竞争工作共识 |
| R05可续跑 | documents/execution、state/results、执行席 | 固定周期state；写前意图/业务号/pendingTask、实际构建、Mock与资源；unknown先查不重放 |
| R06资源与单写者 | documents/execution/orchestration、参数卡及角色 | GUI串行、持有者与对象交接、独立结果文件、同文件串行移交 |
| R07视觉依赖 | evidence/runtime、共享agent与dependencies | 统一真实像素或授权mmx通道、不可用inconclusive、几何待复核、截图不证明点击 |
| R08黑盒缺陷职责 | defects、缺陷模板、裁决官 | A/B充分即可转交；C无据待定位；测试/环境/需求分流、延期/拒绝、regressed与行政关闭分列 |
| R09证据模型 | evidence、全体角色与相关模板 | 方法×环境/Mock×断言；记录新决定，旧D-U09原文保留 |
| R10三团冲突 | 新discussion、主理人/设计师/execution | 事实先查/决定复用/无回复不默认；Q/D与AC/IF影响回流，①②同步后更新基线 |

其他建议同时落实：来源落点去虚化；资金/权限专项按已确认需求适用；专属入口/fused-mp-test-team；局部scope与停止条件；能力自验与降级分开；修复计数去重；授权整单沿用；适用端裁剪和平台规则现场核验。

## 归档与兼容

- [优化前快照](snapshots/2026-10-31-before-review-optimization/manifest.json)：23个文件及SHA-256，含20份原当前稿、原决定台账、融合索引和共享视觉agent。
- [原审查稿](reviews/2026-10-31-pre-optimization-review.md)逐字归档；其中行号指向审查时旧版，需结合上述snapshot/source查看原规则，不能当当前行号。
- 更新全部20份原当前文档，新增discussion/self-check两份规范、results/dispatch-brief两份模板；另增dependencies说明及视觉快照。当前共26份Markdown（不含history）。
- 追加D-U19/D-A03和[沟通记录](conversations/2026-10-31-review-optimization.md)，不改写已有决定。
- 融合总索引与《专家与专家团逆向介绍》的③目录条目同步，纠正原席位数并更新规范/模板数量；介绍文档修改前另存[快照](snapshots/2026-10-31-overview-before-review-optimization.md)与[哈希](snapshots/2026-10-31-overview-before-review-optimization.json)。原版专家档案、①②团队当前规则与已安装包、现有fullstack-e2e/qa等技能未编辑。
- 共享视觉生效文件与dependencies快照一致；name、model、tools及caseId/file/verdict/evidence字段和pass/fail/inconclusive枚举保持。新增授权/图像事实约束按现有来源原则收口。未创建③ZCode技能或新成员安装文件。

## 静态场景走查

下表以修订后的规范和模板逐项推演，结论是“规则能够表达预期结果”，不是已执行真实工具的测试结果。场景定义见[self-check](../references/self-check.md)。

| 场景 | 推演输入与实际规则出口 | 检查结果 |
|---|---|---|
| SC01 PARTIAL | 真机项BLOCKED且优先补测；无依赖API/Web继续 | 与入口/局部阻塞规则一致 |
| SC02 抽3采7 | 10个适用AC，各一必需断言；选3实测PASS，7条有效②证据。设计10/10、③本轮N=3/PASS=3、采信7条、AC满足10/10；不填③PASS=10 | 模板可分别记录，无分母混算 |
| SC03 门禁 | P1 BLOCKED导致完整周期不通过；可选P2未获接受也不得conditional；执行中仍pending | 不被责任人/日期替代风险接受 |
| SC04 多断言 | 同AC正向PASS、必需负向FAIL，AC不满足 | 不以单一PASS覆盖失败 |
| SC05 中断 | 已登记业务号与提交意图，回包未落盘；先查对象与pendingTask，再补断言和结果 | 有恢复字段，不直接重放 |
| SC06 旧构建 | 源码更新而实际小程序产物旧版，相关TC待复核；未受影响项须无影响依据 | 源码/实际构建分别记录 |
| SC07 共享资源 | Web持有订单与会话，小程序待交接；两席各写独立results | 有持有者/交接条件与单写者 |
| SC08 无视觉 | rect正常只支撑几何，颜色内容缺像素仍BLOCKED | 无通用rect视觉兜底 |
| SC09 无源码 | A/B有复现与预期，C定位待② | 可以用户转交，不被行号阻塞 |
| SC10 语义冲突 | 契约取消成功、AC要求库存释放未明确；记Q/IF/AC与①②同步，暂停依赖断言 | 契约成功不自动判业务满足 |
| SC11 升级 | 同attempt跨团重复引用不重复计；两次有效失败升②，第三次升用户；环境重试不计 | state有尝试/基线/累计与连续计数 |
| SC12 局部任务 | 状态查询只读；冒烟或指定回归结束task_status可completed，周期不自动done | scope与周期出口分离 |
| SC13 无答复 | 未决问题保持Q/BLOCKED，独立模块继续 | 不把推荐或沉默当同意 |
| SC14 采信失效 | 样本失败撤销同影响范围采信并扩大，原样本/失败保留；不能确定影响则该组全量 | 有扩测和撤销字段 |
| SC15 图像边界 | 对比缺一图为inconclusive；按钮颜色与点击断言分开；几何疑点待测 | 共享JSON协议与调用说明一致 |
| SC16 清理失败 | 保留残留对象/Mock状态、负责人及恢复办法 | 报告无预填已清理/已脱敏 |
| SC17 关闭状态 | ③已有适用regressed，②仅行政状态未更新；保留回归通过，整链closed待核对。缺技术证据则仍缺口 | 不为等关单重跑，也不掩盖技术缺口 |
| SC18 条件通过 | 全部必需门槛满足，唯一可选P2有明确风险接受D-ID | conditional成立，原FAIL/影响保留 |

## 机械检查与未验证边界

链接、角色frontmatter、旧规则残留、快照哈希、原决定前缀及视觉双份一致性由本轮只读文件检查核验；最终结果收档于[检查数据](reviews/2026-10-31-optimization-checks.json)。本机mmx可找到，mmx vision describe --help成功，确认本机支持--image/--prompt参数；未调用远程视觉服务或上传图片。

未执行：测试团安装、真实六席派发、微信/浏览器GUI、真实数据库写入、支付/第三方链路、视觉服务推理、三团真实业务冒烟。18项静态推演不能替代这些验证。后续按runtime的首跑前置在明确项目、环境与授权下执行。
