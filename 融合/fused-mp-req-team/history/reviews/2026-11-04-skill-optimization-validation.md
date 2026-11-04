# 2026-11-04 · skill 行为验证硬出口与收口纪律强化 · 落地验证记录

对应变更:CHG-DESIGN-006(见 ../design-changes.md);方案:/tmp/fused-mp-req-skill-opt/plan.md(E1–E6)。
执行范围:生效侧 `~/.zcode/skills/fused-mp-req-team/` 的 references 4 文件;SKILL.md 按方案零改动;未删除任何文件;原版档案、templates、agents、其他 skill 未触碰。

## 一、逐条锚点命中与插入核验

方法:改前对每个锚点用 `grep -c -F '<锚点原文>' <文件>` 确认恰好 1 次;插入后复核锚点仍 1 次,并从 plan.md 对应行提取新文本原文 `grep -c -F` 确认恰好 1 次(即插入内容与方案逐字节一致);再与备份 `diff` 确认为纯插入、无其他行变动。结果全部通过:

| 编号 | 目标文件 | 锚点(节/句) | 改前锚点命中 | 插入位置核验 | 改后锚点/新文本命中 | diff 结果 |
|---|---|---|---|---|---|---|
| E1 | references/prototyping.md | 「实际走查」首段首句「原型师实际打开,…」 | 1 | 下一段「评审官独立核验适用路径」之前 | 1 / 1 | 38a39,40 纯插入 |
| E2 | references/review.md | 「分维度验证」首段末句「业务问题回答型…」 | 1 | 「原型视觉按 [视觉设计流程]…」段之前 | 1 / 1 | 16a17,18 纯插入 |
| E3 | references/review.md | 「轮次及变更影响」末句「当前版本改变后…」 | 1 | 节末、「## 按功能交接」之前 | 1 / 1 | 42a45,46 纯插入 |
| E4 | references/runtime.md | 「故障与恢复」首段末句「轮次与等待状态落盘…」 | 1 | 「安装后再实测」段之前 | 1 / 1 | 35a36,37 纯插入 |
| E5 | references/runtime.md | 「任务上下文与工具使用」末句「提示词规定…」(文件末行) | 1 | 节末/文件尾追加 | 1 / 1 | 44a47,48 纯追加 |
| E6 | references/documents.md | 「编号、状态与版本」末句「修改后失效的评审…」 | 1 | 节末、「## 文件所有权」之前 | 1 / 1 | 64a65,66 纯插入 |

新文本提取方式:直接读取 plan.md 第 19/35/51/67/83/99 行的引用块原文,脚本三重校验(锚点行唯一、邻段前缀、新文本前缀)通过后写入,避免转写误差。

## 二、双份同步核验(生效侧 ↔ 融合档案)

以生效侧为源 `cp -p` 覆盖融合根 `references/` 同名 4 文件后,`cmp` 逐字节核验全部一致:

| 文件 | cmp(生效侧, 融合根 references/) | cmp(生效侧, 移植zcode 快照 references/) |
|---|---|---|
| prototyping.md | 一致 | 一致 |
| review.md | 一致 | 一致 |
| runtime.md | 一致 | 一致 |
| documents.md | 一致 | 一致 |

改后三份共同 SHA-256(生效侧=融合根=移植zcode快照):
- references/prototyping.md `fb575c75619ee432d63dfa52880d2a0abdc4eaea89c867d0af6f4eb5d06c88cf`
- references/review.md `032d696cf9564b7618a6541a1012cb185b0414b080f8bb8e479b35b29e9c2617`
- references/runtime.md `086df208590203a191b096f05867be6bc7f63d13bd0fcd698d6ee8ca8788afc3`
- references/documents.md `bb4655adb3f2dd27dff457068210c5c7163986ec55dae2e13785ac38bbe2f1ba`

需要知晓的副作用与依据:
1. 融合根 references/ 原为相对链接(如 `[视觉设计流程](visual-design.md)`),按任务"逐字节覆盖使两份一致"的指令,改后与生效侧一致为绝对链接(改前仅链接行不同,其余内容本已一致)。移植zcode 快照改前即与生效侧逐字节一致(项目铁律"两边必须同步更新"),故一并同步,备份在案。
2. 生效侧与融合根 `package-manifest.json`(版本 2026-11-01-test-contained-v1)的 source_files 校验值对应改前融合根文件,本次未更新——方案范围外建议第 2 条明示待后续打包核对,此处如实记录为**失真待办**。

## 三、台账与备份

- design-changes.md 顶部新增条目编号为 **CHG-DESIGN-006**:任务原定 CHG-DESIGN-005,但台账第 43 行已存在「CHG-DESIGN-005 · 2026-10-30 · 选向证据与未答状态」,为避免编号冲突顺延;已在条目中注明。
- 备份目录:../design/2026-11-04-skill-optimization-before/,含 `生效侧/references/`(4 文件)、`融合侧/references/`(4 文件)、`融合侧/移植zcode/skills/fused-mp-req-team/references/`(4 文件)、`融合侧/history/design-changes.md`,共 13 文件;SHA256SUMS.txt 为可 `shasum -c` 校验清单,生成后已回验通过。

## 四、未验证事项(如实)

- 新条款(冒烟清单、行为证据硬出口、分层验证、轮次完成条件、等待窗口出口、维护期校验限定)在真实团队会话中的触发与执行效果未实测,本次为静态落地核验。
- 方案范围外建议(成员提示词同步、package-manifest 版本核对、templates/handoff.md 增强、CC Helper 项目闸门重排、清单执行工具化)均未实施。
