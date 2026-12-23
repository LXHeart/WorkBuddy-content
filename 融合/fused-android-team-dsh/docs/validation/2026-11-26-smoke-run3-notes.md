# 真实 Desktop 冒烟第 3 轮记录（desktop-smoke-3）——机制冒烟通过

- 时间：2026-11-26 19:00–19:12（Asia/Shanghai）；作业 bash-c4121e1bf92546a7，退出码 0；日志 `desktop-smoke-3.jsonl` / `desktop-smoke-3.stderr.log`（stderr 为空）。
- 起点：`.dsh` 清空重建；bundle 含全部四项修复（路由池、scope fs 工具保留、evidence 无损 JSON、evaluation binding 数字容差）。全套离线测试 66/66 通过后运行。

## 本轮验证的真实链路（全部为实际工具结果）

1. `android_init`：主控 v0001 固定（hash `432a3d5a…`），policyHash `bbeadcfb…`。
2. `android_dispatch`：成功登记 api-smoke（attempt `c25578a0…`），子会话以 `magpie-anthropic/minimax-code/MiniMax-M3.1-Flash` 真实 spawn；写域冻结为 `[contract.md]`。
3. 成员执行与隔离证据：`android_evidence` 返回有界窗口，其中可见宿主对成员越界读的真实拒绝 `File outside registered read scope`（guard 实际生效的直接证据）。
4. lead fs 工具：`read`/`glob`/`grep` 正常（第 2 轮 deny 修复的活体验证）；`.dsh` 状态文件读取被 `Use android_status for controller records` 拒绝（状态保护生效）。
5. 成员 `android_report` → 自动入队 → `android_evaluate` → 长期 Evaluator（同 root）取得 lease 并**成功落账**：queue 状态 `recorded`，`failures: []`，评估结果含 `resultHash`、双向归因（lead: dispatch_gap medium / member: no_change high + 低置信 skill_gap 已提候选）。第 2 轮的两个缺陷均未复现。
6. attempt 终态 `completed / received / acceptanceStatus=pending`——验收 pending 属实（冒烟不派发独立 QA 包，按设计）。

## 数据形态发现（非缺陷，已如实记录）

- 三轮 dispatch 失败均为模型转录问题：冒烟输入 JSON 中 `"dependencies":[]` 被模型转成空字符串 `""`，校验器按设计拒绝（`must be a distinct list`）；lead 逐字段修正（省略键名走 `?? []` 默认）后成功。校验器行为正确，未放宽。
- 本轮 `contract.md` 在派发前已存在（第 2 轮产物未随 `.dsh` 一并清除），成员核实其满足 AC 后零写入并如实报告 `changedPaths: []`；「成员首次写入交付物」由第 2 轮（243 行 contract.md，`590984c8…`）证明。Evaluator 对 lead 简报未消歧「产出 vs 核对」的 dispatch_gap 归因正是对该情形的正确输出。

## 结论

DSH 机制冒烟目标达成：初始化固定、路由授权、细粒度派发、成员真实执行与文件边界、报告与验收状态分离、自动评估入队、长期 Evaluator 顺序消费与落账、候选登记（第 2 轮 propose）全部经真实 Desktop 运行时验证。不能据此声称：Android 产品闭环、候选固定案例对照验证（未派发 comparison）、Android GUI 验收（本机无 mobile MCP、无连接设备）。
