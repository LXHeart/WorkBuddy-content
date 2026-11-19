# fused-mp-dev-team 技能优化清单（基于会话 sess_e9f05755 实战复盘）

- 复盘对象：会话 `sess_e9f05755-fec2-4893-aab4-e947100d2466`（周期 DEV-SAAS-20261108-01，项目 `/Users/LXH/claude/y-2`）
- 数据来源：`~/.zcode/cli/rollout/model-io-sess_e9f05755-...jsonl`（35 请求尾段 + line0 内嵌 64 条历史）、`~/.zcode/cli/agents/sess_e9f05755-.../`（108 份子 agent metadata）、技能包与源档案对照
- 整理日期：2026-11-13
- 状态：已评审并择优实施（`2026-11-13-handoff-runtime-v2`）；重复项沿用前次修复，部分方案经调整后采纳。具体取舍、证据边界及同步验证见 [落实记录](history/2026-11-13-zcode-suggestions/report.md)。下文保留原建议，不代表所有原方案与统计解释均获采纳。

---

## 0. 会话概览

| 维度 | 数据 |
|---|---|
| 任务 | 餐饮 SaaS 小程序周期 DEV-SAAS-20261108-01 持续开发与债务收尾 |
| 阶段流转（尾段） | closingB B 收尾批（凭据治理）→ 后端执行 → QA 独立验证（发现 DIF-1/DIF-2）→ 三席互盲审（security 主审）→ 评审官终裁 → SHA 锚对撞裁决 → errata 追认 → 十四片交接 → 用户决策执行 → 交接说明与纠偏 |
| 子 agent 总量 | 108 个，约 3.36 亿 token |
| 席位分布 | qa×19、backend×17、reviewer-testing×17、reviewer-security×16、reviewer-correct×15、adjudicator×14、architect×10、admin/mini-frontend×0（纯后端周期） |
| 失败记录 | 5 个 agent 基础设施级失败（"Turn execution failed"），重派延迟 2.5–6 小时，均补派后成功 |
| 单批峰值 | backend MENU 批 5743s / 5050 万 token；平台批 4916s / 4636 万 token |

**总体诊断**：技能的规则文本大多"已存在"，但分散在 `references/` 深处，没有进入主理人必经的三类载体——SKILL.md 摘要、模板必填项、席位系统提示词——导致实战中规则"写了但没被执行"。以下问题中 B1、B2、B5 在本周期造成了真实损耗（一轮错误编排、一轮冗余裁决、多轮仪式审查）。

---

## 1. 问题清单（B1–B9）

### B1.【最高优先级·用户显式纠正】交接出口未指明"下一站是③fused-mp-test-team"

**现象**
主理人 todo 多轮自创"队列 6 真实发行（用户执行）"作为收口下一步；用户连问"真实发行是什么？""这个技能中包含真实发行么？"后明确纠正：

> "这个技能完了应该是 fused-mp-test-team 使用这个技能去测试，而不是准备真实发布"

主理人承认"我此前的编排理解有偏差"，并写了 memory 文件 `y2-pipeline-order.md` 纠正。

**根因**
- `references/testing.md:68` 其实已写"由用户发起 fused-mp-test-team，不自动启动"，但埋在第 68 行；
- SKILL.md 的 description 与「交接」节、`templates/dev-handoff.md` 交接节，均未把"③独立验收是默认下一站"提为显式出口。

**修改方案**
1. `SKILL.md`「交接」节增加固定收口句式：
   > 本技能收口的唯一默认下一站 = ③ fused-mp-test-team 独立验收（由用户发起，本技能不自动启动、不自动进入）。生产发行在③验收通过之后才由用户决策，本技能不得为其预编排队列。
2. `templates/dev-handoff.md` 交接节顶部加一行固定声明：「下一步：移交 ③fused-mp-test-team 独立验收（用户发起）」。
3. `references/testing.md:68` 的规则摘要上移进 SKILL.md 正文（不再只埋 references）。

**涉及文件**：`SKILL.md`、`references/testing.md`、`templates/dev-handoff.md`

---

### B2.【高优先级·造成一整轮冗余裁决】派发简报未钉死基线锚的唯一算法，引发 SHA 对撞争议

**现象**
closingB 批 QA 报 DIF-2：security 席声称批后测试树锚 = `a2e6ebaf`（自称"17 个变体均不可复现主理人前置锚 `a48f5886`"，登记 SEC-CB-004）；主理人/QA/correct 三方实算 = `418dfbcf`。主理人被迫现场用两种口径复算并派评审官裁决，多耗一整轮。

**根因**
- 核查三个盲审席的派发 prompt（均仅约 1KB）：security 席简报中"锚 / baseline_manifest / 相关值"零提及，另两席也只给结果值不给算法——席位只能"猜算法"；
- 主理人自己的前置锚 `a48f5886` 是 zsh 手搓聚合生成的，不是 `scripts/baseline_manifest.py` 产物，本身就不可复现；
- `references/baseline.md` 已有明确规则（"各角色引用同一清单，不自行换根或猜摘要算法""不让专业席反复试算法变体"），但规则没进简报必填项。

**修改方案**
1. `templates/dispatch-brief.md` 增加必填段「基线锚核验方式」：
   - `files.json` 路径；
   - `baseline_manifest.py` 的确切命令行；
   - 期望锚值。
   并规定：**任何锚必须由脚本生成，禁止在 prose 中描述算法**。
2. 主理人侧（SKILL.md 编排规范或 orchestration.md）：前置锚也必须走 `baseline_manifest.py`，禁止手搓聚合。
3. 三个 reviewer 席与 adjudicator 席的系统提示词（`~/.zcode/agents/` 对应定义 + `提示词设计稿/`）各加一句：
   > 锚值出现争议时，先比 manifest（脚本命令+期望值），禁止自行枚举算法变体。

**涉及文件**：`templates/dispatch-brief.md`、`references/baseline.md`、`references/orchestration.md`、`scripts/baseline_manifest.py`（不变，作为唯一权威）、三个 reviewer 席与 adjudicator 席提示词

---

### B3.【高优先级·最大时效损失】子 agent 失败后重派延迟 2.5–6 小时，违反自身 10 分钟通报条款

**现象（5 次失败全部长时间无人处理）**

| 失败 | 失败时间 | 补派时间 | 空转 |
|---|---|---|---|
| MENU 批 testing 首审 | 11-11 06:00 | 10:04 | ~4h |
| MENU 批 security 首审 | 11-11 06:00 | 10:04 | ~4h |
| CHECK 批后端 | 11-11 16:06 | 22:06 | ~6h |
| 队列2 QA | 03:05 | 05:36 | ~2.5h |
| C1C2 correct 定向复核 | 06:57 | 未见补派记录 | — |

MENU 批两席盲审失败后整条流水线停滞 4 小时。

**根因**
- SKILL.md 第 61 行明文："具备真实监测能力时，10分钟未回传通报，连续失败按能力矩阵降级，不原样重派"——条款存在但无可执行动作；
- SOP 缺"派发后挂起等待期"的主动轮询/唤醒节奏，主理人纯等待。

**修改方案**
1. `references/runtime.md` 超时处理节增加可执行动作：**主理人每次自身回合结束前，必须核查一次所有已派发未回传席位的运行状态**（agent 状态 failed / 长时间无输出即触发通报与补派决策）；
2. 同文件规定：派发后等待期应安排可并行工作（如准备下批简报、更新 WORKING-CONTEXT），不纯等待；
3. SKILL.md「协作纪律」把"10 分钟通报"改为绑定上述轮询动作的表述。

**涉及文件**：`SKILL.md`、`references/runtime.md`

---

### B4.【高优先级·成本失控】后端席单批 4600–5050 万 token，子 agent 上下文无预算

**现象**
- backend MENU 批 5743s / 5050 万 token、平台批 4916s / 4636 万、B 收尾批 1030 万；全周期 3.36 亿 token；
- 对照：LEGW2 按族拆批后单席降至 **170–260 万 token**——拆批有效性已被实战验证，但未固化。

**根因**
- 任务书要求"全文必读"且附带大量冻结工件 SHA 与历史索引；
- `references/coding.md` / `runtime.md` 均无子 agent 上下文预算或分批执行约束。

**修改方案**
1. `references/orchestration.md` 增加拆批阈值条款：预估改动面超过 N 个文件族 / 单批预期 token 上限（建议以 LEGW2 经验标定，如 500 万 token / 2000s）时必须按族拆批，并引用 LEGW2 案例（17 席拆批后单席 170–260 万 token）作为依据；
2. `templates/task-brief.md` 增加字段：「本批预期改动面 / 建议分批执行单元」，并把"全文必读"改为"必读清单 + 可选深读附件"分层表述；
3. backend 席提示词增加：超过设定工具调用次数/token 量级时，先把中间产物落盘再继续，不无限堆积上下文。

**涉及文件**：`references/orchestration.md`、`references/coding.md`、`references/runtime.md`、`templates/task-brief.md`、backend 席提示词

---

### B5.【中优先级·纯仪式开销】勘误/登记级事项仍走全套三盲审+评审官，与自身轻量条款矛盾

**现象**
- 队列③ 后端修绿仅 92s，随后三席盲审各 294–668s + 评审官 277s；
- LEGW2-3 的 correct / testing 盲审分别只用 **19s / 15s**（明显无实质审查）却仍走完整闭环；
- "措辞级核对"也派两席定向复核——且这是评审官在终裁时主动要求的，说明评审官侧同样没有轻量意识。

**根因**
- `references/review.md:46` 已明文："纯笔误、行号、不改变结论的计数勘误，由作者合并一次更正、主理人机械核验……不重启三审/评审官"；
- `references/orchestration.md` 风险矩阵也有"纯机械多处同步……可轻量"条款；
- 但缺一张**可操作的判定表**，主理人不敢据以跳过全链，评审官提示词也没有轻量出口。

**修改方案**
1. `references/review.md` 增加"勘误/登记级收口判定表"：

   | 判定条件 | 收口方式 |
   |---|---|
   | 纯笔误/行号/不改变结论的计数勘误 | 作者合并一次更正 + 主理人机械核验，不派审 |
   | 不改变语义的机械多处同步 | 作者更正 + correct 单席抽验 |
   | 措辞级核对 | 不派席，主理人自行对照 |
   | 改变结论/语义/锚值 | 全链三盲审 + 评审官 |

2. 评审官席提示词补轻量出口：终裁建议中如判定属上表前三类，输出"轻量收口"结论而非要求派席复核。

**涉及文件**：`references/review.md`、`references/orchestration.md`、adjudicator 席提示词

---

### B6.【中优先级·交互损耗】收口把异质决策压缩成一行待决列表，用户被迫追问

**现象**
收官汇报只给一行："队列 6 真实发行（用户执行）；10 个归属不明 vite 进程待用户协调；目录权限收紧建议待用户"。用户回"待我决策的这三个详细给我说一下"，主理人才补测 CPU 占用（合计约 4 核）、暴露面清单等数据。

**修改方案**
`templates/dev-handoff.md` 增加「移交用户决策」标准表格：

| 事项 | 现状数据 | 建议 | 不做的后果 | 可回退性 |
|---|---|---|---|---|

并在 `references/delivery.md` 交接汇报要求中规定：**待用户决策项必须带数据一次性呈报**，禁止只列事项名。

**涉及文件**：`templates/dev-handoff.md`、`references/delivery.md`

---

### B7.【中优先级·资源错位】10 个 vite 遗留进程约 4 核空转数日，收口才被盘点

**现象**
10 个 dining-admin vite dev server 每个占 40–44% CPU，累计约 4 核空转多日（B 批执行期间就在跑；QA 还触发过一次 3418 连接耗尽），直到 closingB 收口汇报才作为"归属不明待协调"提出。与全局 AGENTS.md"启动前先盘点"约定的精神错位：技能只讲派发前核验自身要用的栈。

**修改方案**
`references/runtime.md` 增加周期首动作条款：
> 周期开始或续跑的首次动作：全机重负载进程快照（CPU/内存异常项），归属不明项**立即上报用户**，不积压到收口。

**涉及文件**：`references/runtime.md`（可考虑在 SKILL.md 启动清单带一句摘要）

---

### B8.【中优先级·透明度】登记债机制让用户困惑，收口缺"为什么遗留"的主动说明

**现象**
用户最后两问："这 8 条不阻塞的登记债是在使用这个技能时遗留的吗？""那为什么没有做完，要遗留呢？"主理人被追问后给出的解释（不满足本批必需/经济性/append-only 副作用/权限域/资源现实）质量很高，但应当主动呈报。

**根因**
`references/orchestration.md` 有"随后续批顺手收敛"机制，但无呈现要求；dev-handoff 无对应标准节。

**修改方案**
1. `templates/dev-handoff.md` 增加「遗留债账本」标准节，每条注明裁定理由类别：**范围外 / 权限域 / 经济性 / 待续批 / append-only 副作用**；
2. `references/delivery.md` 规定：最终交接回复中**主动附登记债摘要及理由**，不等追问。

**涉及文件**：`templates/dev-handoff.md`、`references/delivery.md`、`references/orchestration.md`

---

### B9.【低优先级·稳健性】跨日续跑依赖 WORKING-CONTEXT 保真，主会话 cwd 频繁漂移

**现象**
本 jsonl 首条请求已带 64 条消息、总 token 配额仅剩约 1480 万（开局即 14.8M left）；主会话多次在 y-2 根、`docs/development/saas-foundation`、tests 子目录间漂移（Environment update 频繁），恢复完全依赖"唯一恢复入口" WORKING-CONTEXT。

**修改方案**
1. `references/documents.md` 明确触发时机：**每批 COMPLETE 后**在恢复入口写压缩摘要 + 下批指针；
2. 检查点模板固定路径根（绝对路径锚定），降低 cwd 漂移影响。

**涉及文件**：`references/documents.md`

---

## 2. 修改文件总览

| 文件 | 对应问题 | 改动类型 |
|---|---|---|
| `SKILL.md` | B1, B3, (B7 摘要) | 交接固定句式；协作纪律绑定轮询动作 |
| `references/testing.md` | B1 | 规则摘要上移（原文保留） |
| `references/runtime.md` | B3, B4, B7, (B9) | 轮询节奏；子 agent 预算；周期首动作巡检 |
| `references/orchestration.md` | B2, B4, B5, B8 | 前置锚走脚本；拆批阈值；引用轻量判定表；债账本呈现 |
| `references/baseline.md` | B2 | 强化"锚必由脚本生成"（规则已有，补简报联动） |
| `references/review.md` | B5 | 勘误/登记级收口判定表 |
| `references/delivery.md` | B6, B8 | 决策项带数据呈报；登记债主动摘要 |
| `references/documents.md` | B9 | 每批 COMPLETE 后压缩检查点时机 |
| `references/coding.md` | B4 | 子 agent 分层阅读/上下文约束 |
| `templates/dev-handoff.md` | B1, B6, B8 | 下一站声明；决策表；遗留债账本 |
| `templates/dispatch-brief.md` | B2 | 「基线锚核验方式」必填段 |
| `templates/task-brief.md` | B4 | 改动面/分批单元字段；分层必读 |
| 三个 reviewer 席 + adjudicator 席提示词（`提示词设计稿/` + `移植zcode/` + `~/.zcode/agents/`） | B2, B5 | 锚争议先比 manifest；评审官轻量出口 |
| backend 席提示词（同上三处） | B4 | 中间产物落盘/上下文预算 |

## 3. 实施顺序建议

1. **第一批（止损，本轮已造成真实损耗）**：B1 → B2 → B5
2. **第二批（时效与成本）**：B3 → B4
3. **第三批（交互与稳健性）**：B6 + B8（同改 dev-handoff/delivery，一起做）→ B7 → B9

## 4. 实施铁律提醒

- 源档案（本目录）→ `移植zcode/` 快照 → `~/.zcode/skills/fused-mp-dev-team/`、`~/.zcode/agents/` 三处必须同步更新；
- `原版提示词/` 永不修改；
- 席位提示词改动同时落 `提示词设计稿/` 与实际生效文件；
- 改完用 fused-team-console 的 check_sync 渠道感知校验同步状态；
- 本文档为优化方案存档，实施完成后在本文档顶部标注状态并归档变更记录到 `history/`。
