# 小红书笔记创作（xiaohongshu-write）

笔记创作一体化入口，覆盖「选题 → 模板 → 标题 → 正文 → 封面 → 标签」完整链路。**纯 LLM + 自研脚本，零第三方 API，代码全自研。**

## 能力

- **模板路由**：通用模板（好物测评/干货教程）+ 行业模板（证券 K线/产业链）
- **笔记生成**：标题 + 正文 + 标签 + 封面文字
- **文案改写**：小红书风格（对比反差标题/emoji/Tags）
- **标题六维评分**：主题/结构/利益/情绪/稀缺/合规
- **封面方案**：配色/排版/文案/生图提示词

## 用法

```bash
python scripts/route.py --query "讲一下均线MA怎么用"          # 模板路由
python scripts/rewrite_rules.py                                # 改写规范 prompt
python scripts/notes_report.py --input notes.json --keyword 关键词   # 数据报告（可选）
```

## 依赖

- Python 3 标准库（+ PyYAML，route.py 模板路由用）
- 数据获取由 Agent 通过 WebSearch 公开检索或用户提供，零第三方 API

## 版权自主

代码 100% 自研，改写规范 `assets/platform-rules.md` 为自研重写（v1.0，2026-10-01），禁止引用第三方代码与 API。
