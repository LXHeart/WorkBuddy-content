# {cycle-id} 评审 round-{N}

阶段：{正常CR/架构升级后/终局复核}　日期：{…}
发现基线：{code-baseline + input_baseline}　修复后基线：{…/无修改}
范围：{本次全量/修改及影响面，T/AC/AD-ID}　前轮记录：{路径/无}

## 独立发现（各审查员各自文件）

| track | 文件 | 实际代码/输入基线 | 独立性/限制 | 阻塞数 |
|---|---|---|---|---|
| correct | reviews/{cycle-id}/round-{N}-correct.md | {…} | {干净上下文/受污染待重审/本次为定向复核} | {…} |
| security | reviews/{cycle-id}/round-{N}-security.md | {…} | {…} | {…} |
| testing | reviews/{cycle-id}/round-{N}-testing.md | {…} | {…} | {…} |

## 裁定与执行（评审官）

| AD-ID | 来源R-ID | 裁定 | 理由/证据 | 修复责任人 | 原维度复核人 | 关联AC/IF/BUG | 执行状态 |
|---|---|---|---|---|---|---|---|

裁定：采纳-阻塞 / 采纳-非阻塞 / 驳回 / DISPUTE / 待核实。
执行状态：待修 / 已修待核 / 复核失败 / 证据受阻 / 闭环 / 已驳回 / 延期。
驳回必有理由；DISPUTE/待核实记录去向与解除条件；仅非阻塞可延期，不伪称已修。

## 修复与证据闭环

| AD-ID | 修复回执/基线 | 原维度复核记录/结果 | QA记录/基线/结果 | 新问题R-ID | 评审官关闭依据或受阻原因 |
|---|---|---|---|---|---|

原维度记录：`reviews/{cycle-id}/recheck-{N}-{track}.md`；QA：`tests/{cycle-id}/{执行记录}.md`。
重出清单/复核按文档规范追加attempt后缀，填写实际证据路径，不覆盖旧记录；终局复核可用`final-check-{track}.md`并关联用户裁决。
复核/QA结果：PASS / FAIL / BLOCKED / NOT-RUN / N/A；N/A须说明依据。多维度问题需各相关维度结论，不能以开发自述或评审官代判关闭。

## 周期状态与下一步

- CR当前轮/已完成轮：{…}；联调有效修复回归次数：{…，与CR分开}
- 架构升级已用：{是/否，记录路径}；用户裁决：{D-ID/无}
- 当前状态：{继续CR/ARCHITECT/USER-DECISION/FINAL-CHECK/COMPLETE/BLOCKED/PARTIAL}
- 未闭环项及证据待复核：{AD/BUG-ID、范围、解除条件}
- 下一步：{动作、责任人、依赖}

一轮包含发现、裁定、修复、原维度复核、QA回归和证据闭环；计数与退出规则以编排规范为准，终局失败不能写通过。
