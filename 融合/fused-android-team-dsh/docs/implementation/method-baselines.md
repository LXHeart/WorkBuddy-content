# 方法基线与显式升级

`bundle/roles/baselines.json` 是版本入口，默认方法基线为 v0003。三版各保留 39 个角色。v0001/v0002 的冻结资产保持原字节；v0003 在 Host 中增加受限低风险快速集成状态，失败与 strict 工作继续逐 attempt 评估，最终验收仍要求独立证据。

## 低风险快速集成

页面/状态的小改动若每包都等待 Evaluator，多个互相依赖的切片会排队耗时。主控可对确属低风险的独立 UI/状态工作包显式设置 `riskLevel: "low"`、`deliveryMode: "fast"`；其余任务保持默认 `strict`。Fast 只是允许 Host 在成功自测后把结果交给下游集成，不是跳过报告、独立 QA 或最终验收。

Host 只为 `android-page` / `android-state` 接受 Fast；写域必须是最多 4 个精确文件路径，不能占有设备等独占资源，任务和测试描述不能包含身份/权限、支付、持久化/迁移、安全/隐私、破坏性操作、接口或跨模块契约等风险标记。成员必须提交完整报告，测试列表非空，未完成项和偏差为空，业务 actor 已确认停止，所有关联 Host 测试均有完整成功的实际退出记录，且当前文件哈希符合冻结写域基线。缺一项就按 strict 路径进入逐包评估；仅凭成员报告里的“测试通过”不能放行。

符合条件后任务状态为 `integration_ready`，仍保留 `acceptance=pending`。严格依赖不能据此开始；确需并行集成的下游也必须明示 `riskLevel: "low"`、`deliveryMode: "fast"` 和 `dependencyMode: "integration"`。父任务、接缝和最终交付仍要独立验收。若任务风险、测试能力或影响面不确定，使用 strict。

方法版本与能力 preset 版本独立。v0002/v0003 的 `release-metadata.json` 显式绑定六组 `fused-android-*-v0001` preset，并指定执行契约和能力索引文件名。运行时读取固定 release 元数据；旧包没有元数据时走明确的 v0001 兼容路径。普通候选仅更新角色 `SKILL.md`，不能修改同包执行策略、能力索引和元数据。

## 生成与验证

在团队目录运行：

```sh
node bundle/roles/materialize-v0001.mjs
node bundle/roles/materialize.mjs
node bundle/roles/validate.mjs
node --test bundle/test/baseline.test.mjs
```

生成器只创建缺失文件，已存在内容必须逐字一致；不提供覆盖冻结内容的开关。定义、catalog、完整技能正文、共享资源、lock 和版本元数据均纳入版本 manifest；入口再固定各 manifest 的 SHA-256。校验器同时检查三版 117 份技能、原生 frontmatter、角色身份、链接、资源哈希和 v0003 确定性生成。能力测试逐组对照实际 `scope.mjs` 工具注册，避免文案声称不存在的工具。上述检查属于包完整性和机制测试，不证明 Android GUI 或业务验收通过。

## 已有项目升级

首次初始化只为缺失角色选择配置指定的方法基线（未指定时 v0003）。已有 active、root 主控、Evaluator 和 attempt 固定包不会随源包安装静默替换。

已有项目需通过可信工程 CLI 预览再显式应用；该能力不注册为模型工具。先停止派发，让正在运行的任务、原生命令、候选对照和评估全部完成并确认资源交接，再运行：

```sh
node bundle/tooling/upgrade-baseline.mjs plan /absolute/project v0003 > /absolute/review/baseline-plan.json
node bundle/tooling/upgrade-baseline.mjs apply /absolute/review/baseline-plan.json engineering-review
```

`plan` 只读，输出精确 active、策略/配置、目标 manifest 哈希及 blockers。`apply` 按 controller → evolution → validation 顺序持锁，复核共享执行槽、任务终态/报告、命令清理、资源、评估队列、未决候选/对照及 `setupMigration`；以预览中的 active、策略/配置和 manifest 哈希做 CAS。任一角色版本冲突时整批拒绝，不留下部分更新。

升级只追加不可变 release 并更新后续任务选择；原包、根会话 pins、历史 attempt pins、BUG 和全部证据保持。新基线标记 `baseline_only`，不冒充候选行为验证。已固定的 root 和 Evaluator 继续原版；在安全点建立新 root 才使用升级后的主控和 Evaluator。升级失败先检查阻塞/漂移来源，不删除历史或手改 active。普通候选和配置变更不能借此绕过各自门禁。

## 当前能力边界

总并发 3，主控占 1，业务成员、活跃 Evaluator、候选对照共享最多 2 个子执行槽；空闲长期 Evaluator 不占执行槽。`android_reconcile` 只对账，不承诺续跑原成员执行。当前 preset 未接入 Android GUI 通道；没有真实 GUI 工具、实际截图与图像输入就保留 BLOCKED/未验。BUG 预算和父聚合的 Host 内部接口未开放模型工具时，不能从角色方法描述推定已接线。
