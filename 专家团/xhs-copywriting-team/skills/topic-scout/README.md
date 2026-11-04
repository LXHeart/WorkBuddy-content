# 小红书选题挖掘与对标（topic-scout）

选题挖掘与对标拆解的统一入口，整合 6 个数据采集能力。**零第三方 API，代码 100% 自研。**

## 能力

- **找选题**：关键词搜热门笔记，三维评分（相关性 10 + 热度 3 + 时效 2）
- **追热点**：每日爆款 / 低粉爆款（粉丝<5000 且互动>500）样本拆解
- **找对标**：账号榜单，对数归一化评分（6 维加权）
- **拆样本**：同阶对标（±50%）+ 高阶标杆（3~5 倍）匹配

## 用法

```bash
python scripts/topic_scout.py --mode search --input notes.json --keyword 防晒霜
python scripts/topic_scout.py --mode rank   --input accounts.json --top 50
python scripts/topic_scout.py --mode match  --input accounts.json
```

## 依赖

- Python 3 标准库（无任何第三方依赖）
- 数据获取由 Agent 通过 WebSearch 公开检索或用户提供

## 版权自主

代码全自研，评分算法（三维评分 / 对数归一化 / 区间匹配）为自研实现，禁止引用第三方代码与 API。
