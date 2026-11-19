# 三团维护工具

包内容版本：2026-11-01-test-contained-v1（单团可覆盖）；维护脚本修订：2026-11-04（含 Codex 生成、旧包接管与三宿主同步隔离）。这里是三个融合团共用的维护工具，不是第四个专家团，不参与业务状态写入。ZCode/Claude Code 使用 Python 3.10+，Codex 使用 Python 3.11+（标准库 tomllib）；不安装依赖、不启动服务、不访问网络。按实际工具路径运行；源码在仓库内按相对路径定位，安装根可显式指定。

## 检查包与同步既有安装

```sh
python3 融合/fused-mp-tooling/team_package.py
python3 融合/fused-mp-tooling/team_package.py --apply
python3 融合/fused-mp-tooling/team_package.py --target cc
python3 融合/fused-mp-tooling/team_package.py --target cc --apply
python3 融合/fused-mp-tooling/team_package.py --target codex
python3 融合/fused-mp-tooling/team_package.py --target codex --apply
python3 融合/fused-mp-tooling/team_package.py --target all
python3 融合/fused-mp-tooling/team_package.py --team req
python3 融合/fused-mp-tooling/team_package.py --team req --apply
python3 融合/fused-mp-tooling/team_package.py --prune-snapshots
python3 融合/fused-mp-tooling/team_package.py --prune-snapshots --keep-snapshots 5
python3 -m unittest discover -s 融合/fused-mp-tooling -p 'test_*.py' -v
```

默认只读且只检查 ZCode（等同 `--target zcode`）：检查三团当前 Markdown 的内联本地链接及角色 name，派生需求/开发/测试团安装产物，比较实际安装和快照。Claude Code 使用 `--target cc`，Codex 使用 `--target codex`；`--target all` 现在明确覆盖全部三个宿主（同步再加 `--apply`）。非零退出表示缺失、不一致或执行错误；源扫描排除 history、移植zcode、移植claude、移植codex，安装及快照仅在所选目标中检查。Codex 成员先解析 TOML 中的正文再检查链接。不检查远程 URL/页内锚点或 Markdown 代码示例语义。

`--team req|dev|test` 限定本次源校验、生成与同步的团队；默认 `all` 保持三团行为。共享维护文档仍检查，未选团队的安装与快照不写入。单团可配置 `version`，未配置时沿用包版本。`--prune-snapshots` 是独立动作：只把各团 history/snapshots 的自动备份滚动保留到最近 `--keep-snapshots` 份（默认 3），不做源校验、不写安装与快照。

ZCode 成员的既有 `model`、`thoughtLevel`、`color`、`injectAgentsMd` 可经审阅后录入该成员的 `zcode_frontmatter`，由生成器保留；不改名或覆盖工具白名单，也不输出到 Claude Code。它记录本机既有选择，不证明模型在宿主可用。同步仍拒绝未合回的本地改动，不自动接受安装漂移。源规范保持相对链接，安装件与快照相互一致即可，不将安装路径反向覆盖源码。

公共源文件校验失败时，所有选中目标都停止生成与写入。公共校验通过后，各宿主分别构建、检查和同步：一端本地修改、缺失安装或构建失败不会跳过其他目标；最后汇总错误，任一端失败仍返回非零。`changed_files` / `cc_changed_files` / `codex_changed_files` 只列出已完成同步的改动，因漂移保护拒绝写入的计划差异不算已修改。中途 I/O 失败可能部分写入，须按报错检查备份并重跑，不以空列表推断未写入。

ZCode 的 `--apply` 仅更新已存在的需求/开发/测试团安装；先备份将覆盖的文件到各团 history/snapshots，再写生效文件及完整快照。history/snapshots 的自动备份在每次同步写入成功完成后滚动保留最近 `--keep-snapshots` 份（默认 3，三宿主同规则），更旧的 `*-package-sync` 目录自动删除，手工命名的备份目录不受影响。读取既有 manifest 后发现安装文件被单独修改会拒绝覆盖，先人工比较并把需要保留的变化合回可维护的配置。测试团首次纳管无 manifest 时，先逐文件核生效件与已有快照一致，差异未合回前拒绝覆盖；新机器缺少任一配置中的 ZCode 安装时，ZCode 目标整体拒绝写入。Claude Code 的 `--target cc --apply` 允许首次创建安装，已有 manifest 时沿用漂移保护；快照写入各团 `移植claude/`。两端安装与快照区均不删除额外文件（history/snapshots 自动备份的滚动清理除外）、不改全局 AGENTS 或其他技能，本团新增 fused-mp-test-visual-judge 纳入生成；外部 e2e-visual-judge 不纳入写入集合。中途失败时备份仍保留（滚动清理仅在同步写入完成后执行），可排除故障后重跑检查；不宣称跨目录原子事务。

Codex 的 `--target codex --apply` 允许首次创建安装，技能写入 `<codex-root>/skills/<team>/`，成员写入 `<codex-root>/agents/*.toml`，快照写入各团 `移植codex/`。首次接管旧转换包（清单无 schema 或 schema=1）时，旧清单的 `.md` 成员路径映射到实际 `.toml`，安装、快照及旧清单必须逐文件一致；旧清单登记的文件即使两侧都缺失也拒绝写入；安装根已有本团文件但安装清单缺失也拒绝写入。安装根完全没有本团文件时允许首次安装，仓库已有的异机快照会先备份再更新。不采用旧清单中已经失真的哈希，不静默覆盖安装漂移。接管后使用 schema=2 清单保护实际 TOML 和技能文件：本地修改、已登记文件缺失、将覆盖的新路径存在不同内容时拒绝同步。将覆盖的旧文件先备份到各团 history/snapshots。仅缺少全新的产物时正常新增；不删除额外文件，不改 Codex 全局配置或模型。

配置见 [package-config.json](package-config.json)：ZCode/Claude Code 保留原工具白名单，Codex 使用已验证的 name/description/developer_instructions TOML 字段，不复制 ZCode 专用模型或权限字段。主理人正文来自源稿并做对应宿主的调度映射，成员正文来自源稿；包内链接映射到安装根，外部出处指向实际源路径。[Codex 运行附录](codex-runtime-appendix.md) 只附加到 Codex runtime。 单团可通过 `codex_runtime_appendix` 覆盖共享附录；开发团的 Codex/Claude Code 附录分别维护，以免本团约束调整影响其他团队。安装包与快照的 package-manifest.json 保存版本、生成器/配置/真实源文件/最终产物哈希；不对清单路径做宿主字符串替换。Codex 的 config_sha256 覆盖该团配置及 shared_references/codex_runtime_appendix，源业务版本和清单 schema 分开。任何当前规范改动后先检查差异再同步，不手改生成文件。可用 `--repo`、`--zcode-root`、`--cc-root`、`--codex-root` 指定真实根；不把本机路径当跨机器协议。

[并发预算](concurrency.md) 是三团启动询问和任务树计数的唯一维护源，生成到各技能 references/concurrency.md；总并发包含主会话，子代理上限为 N - 1，由每个新任务询问确定。入口、成员和恢复记录均引用该规则。

[三团交接约定](handoff-contract.md) 是版本/当前摘要、路径字段与修复回流的唯一维护源，生成到各技能 references/handoff-contract.md，接入或恢复时按需读取；不是新的 JSON 状态库，check_handoff.py 不自动验证自然语言摘要或字段映射。测试团宿主适配保存在 [适配源](test-zcode-adapter.md)，只供生成器维护。

测试团启用 self_contained_runtime：从主理人和本团成员入口递归校验本地引用必须落在本团生成件中，缺文件或指向外部技能即拒绝生成；维护溯源页不作为运行入口。仅证明文件引用闭合，不证明模型、图片通道、CLI或业务执行可用。

测试含空白隔离安装根的测试团引用闭合、外部引用拒绝、临时安装根渲染与同步、共享约定分发、测试团接管保护、链接迁移、快照一致性及安装漂移拒绝。命令行回归覆盖默认目标、源校验失败零写入、格式错误、双端漂移与构建错误隔离、只读汇总双端差异；只证明这些机械行为。技能注册、成员调度、上下文隔离、GUI、跨会话恢复与业务正确性仍需真实宿主试点。

## 检查已有交接报告的结构化快照

```sh
python3 融合/fused-mp-tooling/check_handoff.py 项目/docs/development/模块/handoff-dev.md --project-root 项目
```

在原 handoff-dev / acceptance-report 末尾可附一个 `<!-- team-check:v1 -->` 后紧跟 JSON 代码块。它由本轮权威执行记录与门槛生成，是该报告的只读检查快照；不另建手工维护的状态文件。没有自动导出器，生成者须核对原记录并在输入变化后重新生成；不把此工具包装成自动强制门禁。首次试点可选使用，正常专业交付不因未采用 JSON 而被额外阻塞。

最小结构（示例不可直接作为通过证据；路径和基线要换成实际内容）：

```json
{
  "schema": 1,
  "generated_at": "2026-10-31T15:00:00+08:00",
  "scope": "full",
  "completion": "complete",
  "baseline": {"source": "snapshot-123", "build": "build-123", "environment": "test"},
  "required_ids": ["AC-01"],
  "checks": [{
    "id": "AC-01", "status": "PASS", "assertion_ref": "PRD AC-01",
    "method": "manual", "executor": "实际执行人", "executed_at": "2026-10-31T14:58:00+08:00",
    "observed_baseline": {"source": "snapshot-123", "build": "build-123", "environment": "test"},
    "applicable": true, "origin": "executed", "independent_required": true,
    "evidence": ["docs/development/模块/tests/实际run.md"]
  }],
  "attempts": [], "writes": []
}
```

字段规则：

- `scope=limited` 只能声明 partial/blocked；限定任务完成仍在原 task_status 记录，不能冒称全周期 complete。
- `required_ids` 必须包含所声明范围内的全部必需断言和门槛（例如 CR、平台风险、P0/P1 缺陷、风险接受）；脚本无法从任意自然语言 PRD 推断完整集合，完整性仍由专业席审核。
- PASS 要有执行人、带时区时间、断言依据、方法、原始证据文件、实际基线与适用性。基线不一致必须给 `applicability_basis` 复核依据；N/A 须 `na_basis`，工具无法证明理由有效。静态方法不适用构建的字段可明确写 `N/A: 理由`，不可借此替代必需运行。
- `origin=adopted` 不能顶替 `independent_required=true`。接受采信不代表本团已执行；文件存在不证明内容正确。
- attempts 为计数索引，元素 `{"bug":"BUG-01","id":"fix-01"}`；跨团条目先按交接映射归并到同一缺陷（有 E2E-BUG 时用该主键），id 对应 fix_attempt_id，原记录仍由 attempt_record_ref 定位，脚本不自动推断别名；同一 bug/attempt 重复即报错，多次原始执行证据仍在 results 保留。
- writes 仅填本轮**同时活动**的 `{"owner":"角色","path":"相对项目根的路径"}`，不同 owner 的同路径/父子路径报冲突；串行移交不并列为同时活动。
- 可附 expected_contract / actual_contract，二者不一致时报错。工具不推断运行中服务版本或自动改变任何 verdict。

未通过只能说明记录有机械缺口；通过也不代替语义审查、原证据阅读、真实执行或裁决。

## 真实试点与维护边界

技能升级的版本与场景留证按 [运行证据约定](runtime-evidence.md)，该约定随包分发，仅维护或试点时读取。未实际执行的宿主场景保持未验证，生成器不自动改变运行结论。

试点见各团 [工作流变更记录（需求）](../fused-mp-req-team/history/2026-10-31-workflow-optimization.md)、[开发](../fused-mp-dev-team/history/2026-10-31-workflow-optimization.md)、[测试](../fused-mp-test-team/history/2026-10-31-workflow-optimization.md)。先在明确业务项目和授权环境验证适用场景，记录任务总成本与质量；本工具不自动触发模型、安装、联网或发布。第三方上游按固定版本选择性吸收，更新须审差异，不直接覆盖本地角色、授权和门槛。


### 开发团文件基线工具（2026-11-13）

生成器支持各团队包根 `scripts/*.py` 按原始字节打包，纳入 source/files 哈希与运行引用闭包；不做宿主文案转换。当前仅开发团使用，其他团队内容不因此同步。工具调用、清单范围与算法见 [开发团基线说明](../fused-mp-dev-team/references/baseline.md)。`test_baseline_manifest.py` 验证确定性、变动定位、坏输入与CLI；打包回归验证三端脚本字节及指纹。
