---
name: xiaohongshu-write
description: 小红书笔记创作一体化能力。覆盖「选题 → 模板 → 标题 → 正文 → 封面 → 标签」完整链路：模板路由（通用好物测评/干货教程 + 行业K线/产业链）、笔记生成、文案改写（小红书风格）、标题六维评分、封面方案。纯 LLM + 自研脚本，零第三方 API，代码全自研。
---

# 小红书笔记创作（xiaohongshu-write）

笔记创作统一入口，整合了原 write / rewrite / title-score / cover / note-template-router 五个能力。**纯 LLM + 自研脚本，零第三方依赖，代码全自研。**

## 完整创作链路

```
选题（topic-scout）→ 模板路由（route.py）→ 生成（标题/正文/标签）→ 封面 → 合规（sec-compliance-check）
```

## 五大能力

| 能力 | 说明 | 来源 |
|------|------|------|
| 模板路由 | 通用模板（好物测评/干货教程）+ 行业模板（证券 K线/产业链），`scripts/route.py` | 原 note-template-router |
| 笔记生成 | 标题 + 正文 + 标签 + 封面文字，纯 LLM | 原 write |
| 文案改写 | 小红书风格（对比反差标题/emoji/Tags），`scripts/rewrite_rules.py` + `assets/platform-rules.md` | 原 rewrite |
| 标题六维评分 | 主题匹配度/结构合规度/利益清晰度/情绪唤醒度/稀缺性感知/合规安全性 | 原 title-score |
| 封面方案 | 配色/排版/文案/生图提示词（视觉由 finance-card-generator 承担） | 原 cover |

## 模板路由（scripts/route.py）

决定"这篇笔记按什么骨架写"，是内容生成的前置路由。

```bash
python scripts/route.py --query "讲一下均线MA怎么用"          # 语义判定 → K线模板
python scripts/route.py --industry securities --query "..."    # 按行业合并加载模板
python scripts/route.py --list                                 # 列出已注册模板
```

**三层解耦**：文案模板（写什么骨架，`assets/note-templates/`）/ 视觉风格（长什么样，`styles/`）/ 卡片页型（每页怎么排，`skills/finance-card-generator/templates/`）。

**选择规则（三段式）**：显式指定优先 → 语义双向打分（强信号 3 分 / 弱 1 分，最高≥2 且与次高差≥2 判定）→ 兜底 confirm/default。

## 标题六维评分

| 维度 | 权重 | 说明 |
|------|------|------|
| 主题匹配度 | 20% | 是否精准命中选题关键词 |
| 结构合规度 | 20% | 是否用对比反差句式（悬念/数字/对比） |
| 利益清晰度 | 20% | 读者能否一眼看到价值 |
| 情绪唤醒度 | 15% | 是否有情绪钩子（焦虑/好奇/共鸣） |
| 稀缺性感知 | 15% | 是否有紧迫感/稀缺感 |
| 合规安全性 | 10% | 是否触发违禁词/绝对化用语 |

每维 1–5 分加权，输出 A/B/C 等级 + 优化建议。

## 改写规则（scripts/rewrite_rules.py）

```bash
python scripts/rewrite_rules.py    # 输出改写规范 prompt（读 assets/platform-rules.md）
```

改写规范（`assets/platform-rules.md`，自研 v1.0）含：对比反差标题法、正文结构、情绪技巧、标签策略、合规底线、改写原则。

## 数据报告（scripts/notes_report.py）

可选：Agent 用 WebSearch 检索同类内容做风格参考时，结构化后用 `notes_report.py` 生成数据报告辅助分析。

## 版权自主

- 代码 100% 自研（route.py / rewrite_rules.py / notes_report.py），禁止引用第三方代码
- 改写规范 `assets/platform-rules.md` 为自研重写（v1.0，2026-10-01）
- 数据获取走 WebSearch + 用户输入，零第三方 API
