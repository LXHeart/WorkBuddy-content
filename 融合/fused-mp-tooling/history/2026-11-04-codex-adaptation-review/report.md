# 三个专家团的 Codex 适配复核

检查日期：2026-11-04，Asia/Shanghai。范围：当前源稿、Codex 安装与快照、维护工具及代表角色能力自验。主会话只新增本报告目录，没有修改源稿、安装、快照、配置或原版档案。

结论：入口与成员已注册，代表角色可实际派发，但存在 5 项适配/维护问题。它们不等同于三个团队完全不能运行；目前也不能判定适配和持续维护已经完整通过。以下统一按 P2（需要修正、尚无数据损坏或全部不可用证据）记录。成员原报告的分级与结论原样保留，不反向改写。

## 确认问题

### CX-01：三个入口指定了错误的角色参数

- 位置：[需求 SKILL:102](/Users/LXH/.codex/skills/fused-mp-req-team/SKILL.md:102)、[开发 SKILL:47](/Users/LXH/.codex/skills/fused-mp-dev-team/SKILL.md:47)、[测试 SKILL:37](/Users/LXH/.codex/skills/fused-mp-test-team/SKILL.md:37)，仓库快照相同。
- 入口要求 `subagent_type`，本次真实 `collaboration.spawn_agent` 接口字段是 `agent_type`，没有 `subagent_type`。角色 ID 本身正确。
- 照入口拼参数会不符合工具契约；本次抽测成功，是主会话按真实 schema 映射角色的结果，不证明入口文字正确。
- 修正方向：Codex 适配层明确角色字段按现场 schema 映射，当前写为 `agent_type`。独立发现使用已核验的干净上下文设置；本次为 `fork_turns="none"`。保留未知宿主下的能力核验，不宣称跨版本工具签名恒定。

### CX-02：需求团 Codex 包落后于当前源稿

- 现装版本仍是 `2026-11-01-test-contained-v1`；当前需求团配置版本为 `2026-11-04-behavior-review-v1`。源 [WORKING-CONTEXT:76](/Users/LXH/claude/WorkBuddy-content/融合/fused-mp-req-team/WORKING-CONTEXT.md:76) 也明确当次更新只同步 ZCode。
- 已确认缺失：当前交付入口的交互冒烟（退役入口、调试工具默认隐藏、console 错误及副本证据限制）；行为评审证据与未走查时的结论；里程碑/影响不明时扩大回归；大改轮优先评审、状态落盘和中断收口；定稿文档语义维护边界及等待窗口规范。
- 重点对照：[源原型规范:39](/Users/LXH/claude/WorkBuddy-content/融合/fused-mp-req-team/references/prototyping.md:39) 与 [安装原型规范:37](/Users/LXH/.codex/skills/fused-mp-req-team/references/prototyping.md:37)；[源评审规范:17](/Users/LXH/claude/WorkBuddy-content/融合/fused-mp-req-team/references/review.md:17) 与 [安装评审规范:15](/Users/LXH/.codex/skills/fused-mp-req-team/references/review.md:15)。原型师 [安装 TOML:20](/Users/LXH/.codex/agents/fused-mp-req-prototyper.toml:20) 也保留旧版“可折叠评审工具”。
- 共 4 份 references 和 1 份成员提示词存在实质源差异。开发团、测试团正文经路径、宿主名称及封装归一后与当前源一致。
- 影响：在展示型交付、导航重构、大范围修改和中断恢复时，Codex 仍按旧规则运行，可能遗漏已经补齐的检查。旧规则仍有基本走查要求，本项不推断实际业务已经产生错误。
- 修正方向：从当前源重新生成 Codex 包，同步安装和快照，并刷新版本与清单。

### CX-03：三份 Codex manifest 不能验证实际安装

| 团队 | 清单登记但不存在的产物 | 现存产物哈希不符 | 安装与快照的文件数 |
|---|---:|---:|---:|
| req | 5 | 8 | 23 |
| dev | 9 | 13 | 31 |
| test | 5 | 14 | 28 |
| 合计 | 19 | 35 | 82 |

- 19 个成员清单路径仍是 `agents/*.md`，实际安装是 `agents/*.toml`，因此清单没有覆盖实际角色文件。例如 [需求 manifest:100](/Users/LXH/.codex/skills/fused-mp-req-team/package-manifest.json:100)、[开发 manifest:132](/Users/LXH/.codex/skills/fused-mp-dev-team/package-manifest.json:132)、[测试 manifest:124](/Users/LXH/.codex/skills/fused-mp-test-team/package-manifest.json:124)。
- 35 个已转换文件的哈希未更新。测试团 [manifest:118](/Users/LXH/.codex/skills/fused-mp-test-team/package-manifest.json:118) 还把源适配稿改成了不存在的 `test-codex-adapter.md`，真实源是 `test-zcode-adapter.md`。
- 影响：无法用清单准确验证完整性、检测漂移或复建；安装与快照一致也会一起携带错误清单。不据此判定 TOML 未注册。
- 修正方向：基于转换后的最终字节生成路径/哈希，保留真实源文件名，记录实际生成器和配置来源，再同步快照。

### CX-04：共享维护工具没有 Codex 生成与同步目标

- [team_package.py:426](/Users/LXH/claude/WorkBuddy-content/融合/fused-mp-tooling/team_package.py:426) 仅接受 `all/zcode/cc`；`all` 实际处理的也只有 ZCode 和 Claude Code。
- 实测 `python3 fused-mp-tooling/team_package.py --target codex` 返回 exit 2，提示 invalid choice。现有代码未包含 Codex TOML 生成/同步分支，49 项维护测试也未覆盖该目标。
- 影响：按现有维护流程更新源稿时，Codex 安装和快照无法一并更新；CX-02 已展示实际版本分离。
- 修正方向：加入 Codex 独立生成、安装漂移保护、备份、快照同步、完整性校验和相应测试；宿主选择的含义在帮助和维护文档中写清楚。

### CX-05：源扫描错误地纳入 Codex 快照

- [team_package.py:72](/Users/LXH/claude/WorkBuddy-content/融合/fused-mp-tooling/team_package.py:72) 只排除 history、移植zcode、移植claude，没有排除移植codex。
- 只读检查发现 63 份 Codex 快照 Markdown 被归入 current_sources。临时目录中放置 `移植codex/skills/.../SKILL.md`，引用不存在的 Codex 安装路径，即可得到 source broken link；没有更改真实快照。
- [main:442](/Users/LXH/claude/WorkBuddy-content/融合/fused-mp-tooling/team_package.py:442) 把此错误当公共源错误，在进入宿主分支前阻断所有选中目标。换机器、移动安装根或未安装 Codex 时，可能因此阻断 ZCode/Claude Code 维护，与“源检查不扫移植快照”的约定冲突。
- 修正方向：源扫描排除所有移植快照；Codex 安装与快照另按显式 Codex 目标校验。补一个 Codex 快照含失效本机路径、但其他目标仍可生成的隔离测试。

## 已通过的检查

- 当前会话已注册 3 个入口和 19 个精确成员 ID；19 份角色 TOML 均可解析。
- 82 个安装文件与对应 Codex 快照逐字节一致，检查范围内 254 条本地 Markdown 引用均存在。原始数据及文件哈希见 [checks.json](checks.json)。检查期间已采集的 Codex 文件无漂移。
- 三份 handoff-contract 均与共用源逐字节一致。需求与测试的入口/成员可达引用闭合；开发交接模板引用仓库维护 README 的检查器是明确可选能力，未视为必需运行依赖缺失。
- 真实派发并回传的角色：需求评审官、开发正确性审查员、测试设计师、测试视觉判定员。均显式 `fork_turns="none"`，没有再派生代理。本次不据此声称全部 19 席或技术隔离已验证。
- 主会话与视觉席分别读取合成样例像素；视觉席正确输出蓝色匹配 `pass`、橙色不匹配 `fail`、缺图 `inconclusive`。后两项是故意设置的分支测试，三项结果均符合预期。原图为 [fixture.png](fixture.png)，原样 JSON 回传为 [visual-results.jsonl](visual-results.jsonl)，作者 `/root/visual_smoke`（`fused-mp-test-visual-judge`），通道 `tools.view_image` → `image(result.image_url)`，版本 fixture-v1。
- `python3 -m unittest discover -s fused-mp-tooling -p 'test_*.py' -q`：49 项通过，耗时 1.784 秒；这证明既有维护测试通过，不证明 Codex 维护目标已覆盖。

成员原始回传：[需求](reviewer-req.md)、[开发](reviewer-dev.md)、[测试](reviewer-test.md)。主会话将重复发现合并为 CX-01～CX-05，没有把各成员的发现重复计数。

## 验证边界与修复顺序

本次未开展真实小程序业务，因此未验证浏览器/微信操作、全员协作、报告写入权限、完整三审污染重建、升级计数演练或跨会话恢复。视觉只验证合成图片通道及指定分支，不证明真实产品页面通过。角色权限沿用包内声明的提示词约束，不宣称技术沙箱隔离。

尝试检索/打开官方 Codex 文档未得到可用内容，curl 官方页面也以 exit 56 失败；没有从失败的检索推断官方结论。工具参数证据来自本会话实际 schema 与成功调用；本机 CLI 报告版本 `0.166.0-alpha.6`。

建议先补 Codex 生成与同步分支及源扫描隔离，再从当前源重建入口/TOML/manifest，完成安装漂移保护下的同步，最后在新会话复核加载版本与代表流程。现有安装未被本次检查覆盖或重写。
