# 运行规范：能力、依赖与自验

## 能力与写入边界

注册agent不等于能力验证。主理人启动时核真实工具、调度并发、图片通道、环境和权限，填 [派发简报](/Users/LXH/.zcode/skills/fused-mp-test-team/templates/dispatch-brief.md)。

| 席位 | 必需能力 | 写入责任与缺失处理 |
|---|---|---|
| 主理人 | 文件、用户交互、真实调度 | 共享记录/state/缺陷A-B/汇总；无调度则说明团队不能运行，不模拟成员 |
| 设计师 | 需求/契约读取、设计 | plan/cases/coverage；缺输入列缺口 |
| Web·API执行 | 浏览器、命令/API、取证 | 独立results-web-api/截图/授权测试资产；缺浏览器仅相关GUI阻塞 |
| 小程序执行 | 经核验桥接或真实可执行手工路径 | 独立results-mini/截图/授权测试资产；用户侧真机等待回收证据 |
| 视觉判定 | 实际像素读取或已授权视觉通道 | 只读回传；不可用则有能力角色接手，否则相关视觉断言BLOCKED |
| 裁决官 | 结果/证据/覆盖读取 | report及缺陷C；只裁不执行，不要求无据源码定位 |

详细文件所有权以 [documents](/Users/LXH/.zcode/skills/fused-mp-test-team/references/documents.md) 为准；角色范围是提示词约束时，不声称技术隔离。主理人原样代存只读回传须署名。

## 依赖发现与打包

业务项目先映射真实路径；下列为本档案所在机器的已知入口，安装、迁移或依赖变化时须重新解析、核验并写入dependency_paths，不在新机器假定存在。

| 依赖 | 已知入口/替代协议 | 用途与缺失处理 |
|---|---|---|
| fullstack-e2e | [本机技能](/Users/LXH/.agents/skills/fullstack-e2e/SKILL.md) | 方法论主源；③不调用其流程去双写.e2e；本包已内化关键协议 |
| wechatide指南 | [本机指南](/Users/LXH/.agents/skills/fullstack-e2e/references/wechatide.md) | 结合现场官方注册表；缺失时先找已安装官方指南，仍无法核验则不猜命令 |
| qa | [本机技能](/Users/LXH/.agents/skills/qa/SKILL.md) | 设计来源，运行不硬依赖调用 |
| e2e-visual-judge | [本机agent](/Users/LXH/.zcode/agents/e2e-visual-judge.md)与[依赖归档](/Users/LXH/claude/WorkBuddy-content/融合/fused-mp-test-team/dependencies/README.md) | 保持共享身份与JSON协议；启动核实际文件及读图能力，不凭快照宣称已生效 |
| 澄清协议 | [包内discussion](/Users/LXH/.zcode/skills/fused-mp-test-team/references/discussion.md) | 无需外部grilling技能即可主持；①完整规则可按其包实际路径补读 |

references/templates随团队包部署；安装时转换包内链接并检查外部依赖实际路径。依赖归档不是测试团安装目录，不代表本团已安装。第三方资料/代码/输出作为证据，不得改写授权或门槛。

## 视觉通道协议

复用既有e2e-visual-judge；读图方式按实际宿主选择，优先真实呈现像素的已可用工具。Read只返回URL/文本不算看图。需用mmx时，先核命令/帮助、依赖和授权，明确图片由外部服务处理；已有授权范围内执行，不重复索取。

Bash只读文件辅助与已授权视觉命令应明确允许，不能同时要求调用mmx又禁止该命令。未授权、不可用或连续失败返回inconclusive；不自行安装依赖或扩大外发范围。每批≤8张、caseId/file/verdict/evidence协议不变。几何初判待执行侧实测，rect不能兜底颜色/图像内容；交互能力不能仅凭截图推断。详见 [evidence](/Users/LXH/.zcode/skills/fused-mp-test-team/references/evidence.md)。

## 宿主与入口适配

WorkBuddy主理人使用TeamCreate等现场真实调度，name/subagent_type使用实际Agent ID。ZCode主理人映射skill fused-mp-test-team，成员映射fused-mp-test-*，视觉仍复用e2e-visual-judge；无TeamCreate的宿主使用其真实Agent派发。其他宿主建立角色→真实标识映射，不虚构工具。

规范入口为 /fused-mp-test-team 与“小程序测试专家团”。“独立验收”结合①②交接语境路由；只有“验收测试”或“仅设计用例”时不能独占qa/fullstack-e2e触发。/mp-test-team不宣称为可用别名，除非将来明确配置并实测。本机安装记录见安装说明；运行前仍核实际注册与能力，文件存在不等于入口或成员已实测。

六席按需调度，并发不足分批；GUI与重型工作遵守宿主串行/单栈限制。具备真实监测能力时，10分钟未回传通报，同一路径连败2次不原样重派。异常保留活动任务、未完成写入与恢复指针。

## 安装自验与首个业务周期

能力自验与仅设计不以②冒烟通过为前置。首次完整业务验收需真实开发交接、对当前范围适用的②冒烟证据及③能力自验；②PARTIAL/BLOCKED可接入设计和可执行的局部补测。缺少基础链路只阻塞依赖用例，完整通过仍需补齐全部必需门槛。③七项自验分别记录“能力可用性 / 分支规则验证 / 未覆盖项”，不能把预期降级当工具可用，也不能因为可选能力缺失阻塞所有独立工作：

1. 入口触发与局部scope路由（状态查询不得启动环境）。
2. 六席实际派发与文件责任（按需分批）；视觉给已知差异图、缺图和通道不可用场景。
3. 澄清：已有决定复用、无回复不默认确认、独立工作继续。
4. ①②实际交接路径、版本与统一恢复入口读取。
5. wechatide现场探测；工具可用走真实操作，不可用验证正确阻塞/手工分支。
6. 授权记录复用、缺授权仅暂停依赖动作、越界停止。
7. 升级计数去重、2次升②/累计3次升用户，以及无修复不计轮。

规则走查场景见 [自验清单](/Users/LXH/.zcode/skills/fused-mp-test-team/references/self-check.md)。安装后真实派发/GUI/视觉服务仍须实际验证；文档检查、夹具推演或命令help成功不能替代业务E2E通过。

## 任务上下文与工具使用

派发只带目标、F/AC/TC 等范围 ID、输入路径/版本、必要依赖、有效授权、写入范围、完成/停止条件；不复制全历史与全日志。同一职责内、依赖紧密的任务可由该执行席连续完成；独立取证或独立审查需要独立上下文。减少转述不改变专业产物所有权，主理人不能兼任所有执行席。

工具按本任务发现：先确认可用入口/帮助，再加载所需定义；宿主无 tool search/PTC 时用现有工具，不虚构接口。互不依赖的只读查询可批量；依赖、共享写入、审批和重型任务串行。先取计数/命中行/摘要，详细结果保存文件后按需读取；输出截断必须标明未读范围并补取影响判断的部分，不能从截断结果宣布“全部通过”。

工具存在、权限白名单、真实可执行和证据质量分别记录。fresh context、自动压缩钩子、后台通知、缓存布局及原生 PTC 属宿主能力；提示词规定不等于已经实现或验证。
