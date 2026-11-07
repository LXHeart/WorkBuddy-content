# 2026-11-05 · 实际使用优化实施与验证

版本：`2026-11-05-usage-optimization-v1`；授权 D-U14 / C-20261105-usage-opt；变更 CHG-DESIGN-008。依据 [CC Helper 使用复盘](2026-11-05-cc-helper-usage-review.md)。

## 已落实的规则

| 复盘项 | 落点 | 行为调整 |
|---|---|---|
| F1 产品职责 | 主理人、visual-design、review | 整体改版先核原任务和模块覆盖；原型缺接入不推导功能应删除 |
| F2 视觉反馈 | 主理人、设计师、visual-design、runtime | 先代表画面；能力缺口明确时交暂定稿与恢复动作，保留视觉待复核责任 |
| F3 验证选择 | 主理人简报、review | 提前说明变更影响/项目必需/本轮新增/可采信证据；独立评审不机械复跑全部作者检查 |
| F4 恢复入口 | continuity、working-context模板 | 旧检查点归历史，只留一个当前摘要，核对目标/下一步/活动任务/handoff |
| F5 阶段协作 | runtime、主理人简报 | 一次提供完整阶段输入和停止条件，集中回传，关键冲突及时报告 |
| F6 聚合口径 | prototyping、分析师、review | 制作前引用来源合法范围、单位、日期、空/失败；独立核端点与必要反例 |

保留六人骨架、专业所有权、未答选择规则、真实证据要求、独立评审和修订上限。没有修改 CC Helper 业务文件或其他专家团。

## 备份与已有漂移

- 改前备份：[usage-optimization-before](../snapshots/20261105T130645Z-usage-optimization-before/)，共173份源稿/安装/快照文件；`original-sha256.json`记录原身份，`non-target-sha256.json`记录183份其他团安装文件。
- ZCode五成员安装元数据与旧快照不同；逐一比较确认正文、名字、描述及工具集合相同，仅保留已安装的model/thoughtLevel/color/injectAgentsMd，记录在备份中的`reviewed-zcode-metadata.json`。
- Claude Code是与自身清单一致的旧版本；Codex与当前源稿一致。同步使用已有生成器和漂移保护；不把旧迁移记录中的路径/哈希问题直接当作当前事实。
- 本团旧工作共识全文已存上述备份；当前文件改为单一恢复点，历史决定仍由原台账定位。

## 验证状态

当前：源稿修改完成，隔离场景试跑与安装同步验证进行中。最终结果在本节更新；本记录不以计划冒充实测。

## 验证边界

场景试跑只验证主理人对既有材料的决策、派发简报与恢复记录。未执行完整专业成员生产链、真实浏览器、截图目视或微信操作；包 `runtime_verified` 保持false。既有CC Helper业务试用不等于本轮新版本的全流程验证。
