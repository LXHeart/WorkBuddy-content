# 小程序测试专家团（fused-mp-test-team）

> 融合团队 ③ · 2026-10-31 建档（预研工作流+grill 四轮 16 问定案）· 仅档案未安装

**一句话定位**：②交付后的**独立功能验收测试团**——输入①的需求/原型（handoff 版本基线）与②的 dev-handoff（环境/AC 回链/未验证边界），对小程序端+后台 Web 端按需求做功能测试：理解需求（不懂就 grill 用户）→ 设计用例 → 多轮执行（双端自动化+真实链路）→ 缺陷回流②修复后回归 → 三态验收结论。不做白盒/单测（归②），不碰发布提审。

```text
① fused-mp-req-team（问到底团）   ② fused-mp-dev-team（办得成团）    ③ fused-mp-test-team（验得真团，本团）
  需求共识 + 可走查原型  ──PRD/AC/view/P-ID──▶ 三端开发+三审CR+QA四要件 ──dev-handoff──▶ 独立功能验收测试
  止于开发前                       契约冻结(IF-ID)、测试留证            业务闭环+多轮执行+缺陷回归+验收结论
```

## 当前设计约定（grill G1-G16 全部定案，2026-10-31）

| 组 | 结论 |
|---|---|
| 定位 | 独立验收层+**三档分界**（②证据完整→抽样重验 / Mock·模拟器边界→全量补测 / 真实链路与跨端闭环→③独有）；与 fullstack-e2e **兼容并存**（方法论主源，不替代）；功能域裁剪+API 作闭环验证环节（契约缺陷回流②架构师）；②受阻交付=优先必测项不前置阻断 |
| 席位 | **6 席**：主理人验得真/测试设计师虑得周/执行Web·API 跑得遍/执行小程序 摸得着/视觉判定**复用 e2e-visual-judge**/裁决官判得明（与主理人分设）；记忆=state 续跑+WORKING-CONTEXT（教训库首跑后再评估） |
| 手段 | 小程序端 wechatide 桥接主路径（现场核验、禁沙箱）+手工降级；证据三级（自动化＞手工+截图＞静态）+五态结果；真机用户侧用例「阻塞+解除条件」为主、录屏代执行为辅；被测=开发版/体验版，发布不在③；环境复用②交接+登记（单栈约束），凭据按安全引用向用户索取 |
| 文档 | `docs/testing/` 与①②同构；E2E-TC/E2E-BUG 新建命名空间+与②映射（追溯对齐非执行依据）；**AC-ID 直接追溯基准**（仅非①产物才拆 REQ）；CR 交接件只读收档不转为 pass |
| 回流 | ③纯报告+**用户转交②**（不代②发起/核对闭环）；缺陷单三区（A 四要素回流合规/B 管理字段/C 五要素修复建议）；升级梯子「同缺陷 2 次升②、累计 3 次升用户」，不凭轮数通过 |
| 安装 | 沿用①②先例（skill fused-mp-test-team+agents，未安装）；触发词建议 `/mp-test-team`、小程序测试专家团、验收测试、独立验收（qa/fullstack-e2e 原词不动）；首跑双前置：②完成冒烟有真实 dev-handoff + ③七项自验 |

完整决策与四轮讨论见 [history/decisions.md](history/decisions.md) 与 [沟通记录](history/conversations/2026-10-31-grill-design.md)。

## 成员与血统

| Agent ID | 花名 | 职业 | 血统来源（详见 [来源与取舍](references/sources.md)） |
|---|---|---|---|
| `mp-test-lead` | 验得真 | 测试总监 | code-review-team 主理人闸门×fullstack-e2e 主线×gpt-researcher-team 参数卡 |
| `mp-test-designer` | 虑得周 | 测试设计师 | qa 方法论内化×fullstack-e2e 用例纪律×code-review-team 覆盖矩阵三态 |
| `mp-test-executor-web` | 跑得遍 | 执行工程师(Web·API) | fullstack-e2e 执行取证×qa 执行顺序（API 先行） |
| `mp-test-executor-mini` | 摸得着 | 执行工程师(小程序端) | fullstack-e2e wechatide 桥接×小程达/云开发工程师平台坑清单 |
| （复用 `e2e-visual-judge`） | 看得清 | 视觉判定员 | 直接复用现有 agent：只读截图判定 pass/fail/inconclusive |
| `mp-test-adjudicator` | 判得明 | 裁决官 | code-review-team 门禁三态×product-strategy-team 四固定区×design-engine 多维量表（裁剪） |

未引入名单及理由见 sources.md 末段；花名已避让①②已用 16 个。

## 编排规则摘要

- **入口**：全新验收 / 缺陷回归轮（②修复交接，不重开周期）/ 续跑（state）/ 仅设计（无执行授权降级，降级≠放行）。
- **阶段机**：smoke→smoke-fix→smoke-regress→round-1→round-2+fix/regress（round-N 按需续）；phase/status/verdict 三元分离；API 先行、失败阻塞依赖用例。
- **授权双档**：设计档（离线白名单，未确认不执行测试命令）/执行档（联网/真机/支付/破坏性逐项显式授权，生产库禁写）；授权一次记录沿用。
- **验收门禁**：通过/有条件通过/不通过三选一禁和稀泥；N/A 不计通过；用户接受遗留不改变未验证事实。
- 铁律：消息经主理人中转/裁决官只裁不执行/③不修业务代码/CR 静态发现不转为用例 pass/name=subagent_type=Agent ID。

## 档案清单

```
fused-mp-test-team/
├── README.md               # 本文件
├── WORKING-CONTEXT.md      # 设计过程工作共识（恢复入口）
├── 提示词设计稿/            # 5 份可安装级提示词（主理人+4 成员；视觉判定复用现有 agent）
├── references/             # 7 份规范（编排/文档/证据/执行/缺陷/运行/来源）
├── templates/              # 6 份模板（计划/用例/覆盖/缺陷单/验收报告/状态）
└── history/                # 决策台账、grill 沟通、预研记录与预研稿
```

## 安装与适配边界（未安装，待用户发起）

- ZCode 移植沿用①②先例：主理人映射入口技能 `fused-mp-test-team`（主会话扮演），成员装 `~/.zcode/agents/fused-mp-test-*.md`；视觉判定席**复用现有 `e2e-visual-judge`，不新建**；references/templates 随包部署并绝对化链接。
- 首跑双前置（详见 [运行规范](references/runtime.md)）：①②完成一次冒烟并有真实 dev-handoff；②③自身七项冒烟自验（技能触发/六席派发含视觉喂图/grill 触发/①②产物衔接读取/wechatide 现场核验/授权双档切换/升级梯子）。
- 与 fullstack-e2e/qa/software-team/verify/miniprogram-code-review 并存，原技能触发词一律不动。

## 当前规则入口

| 事项 | 权威规范 |
|---|---|
| 入口、阶段机与升级梯子 | [orchestration](references/orchestration.md) |
| 目录、编号、追溯与凭据记录 | [documents](references/documents.md) |
| 证据三级、五态与验收门禁 | [evidence](references/evidence.md) |
| 双端执行、API 闭环与环境 | [execution](references/execution.md) |
| 缺陷单三区、回流与回归 | [defects](references/defects.md) |
| 能力矩阵、宿主适配与降级 | [runtime](references/runtime.md) |
| 血统清单与未引入名单 | [sources](references/sources.md) |
