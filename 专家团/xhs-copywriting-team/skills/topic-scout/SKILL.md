---
name: topic-scout
description: 小红书选题挖掘与对标拆解统一入口。覆盖「找选题 / 追热点 / 找对标 / 拆样本」四类场景：关键词搜热门笔记（三维评分排序）、每日爆款与低粉爆款样本拆解、账号榜单（对数归一化评分）、对标账号匹配（同阶对标+高阶标杆）。数据由 Agent 通过 WebSearch 公开检索或用户提供采集，本地评分，零第三方 API，代码全自研。
---

# 小红书选题挖掘与对标（topic-scout）

选题挖掘与对标拆解的**统一入口**，整合了原 search / crawler / dailytop / lowtop / top-account / similar-account 六个数据采集能力。**数据由 Agent 采集，本地评分，零第三方依赖，代码全自研。**

## 四类场景

| 场景 | 能力 | 评分逻辑 |
|------|------|---------|
| 找选题 | 关键词/赛道 → 热门笔记检索 | 三维评分（相关性 10 + 热度 3 + 时效 2，满分 15） |
| 追热点 | 每日爆款 / 低粉爆款（粉丝<5000 且互动>500） | 按互动量排序 |
| 找对标 | 账号榜（日/周/月 TOP） | 对数归一化评分（6 维加权） |
| 拆样本 | 同阶对标 + 高阶标杆匹配 | 粉丝量区间匹配（±50% / 3~5 倍） |

## 数据输入契约

数据由 Agent 通过 WebSearch 公开检索或用户提供，结构化后写入本地 JSON：

```json
// 笔记数据（找选题 / 追热点）
{ "keyword": "防晒霜", "notes": [ { "title": "...", "authorFans": 12000,
  "likedCount": 5000, "collectedCount": 3000, "interactiveCount": 8300,
  "createTime": "2026-09-30", "link": "https://www.xiaohongshu.com/explore/xxx" } ] }

// 账号数据（找对标 / 拆样本）
{ "accounts": [ { "name": "...", "fans": 100000, "newFans": 5000,
  "newLikes": 3000, "newCollects": 2000, "newShares": 800, "newComments": 500 } ] }

// 对标匹配（拆样本）
{ "targetFans": 20000, "track": "美妆", "accounts": [ { "name": "...", "fans": 18000 } ] }
```

## 用法

```bash
# 找选题：关键词搜热门笔记，三维评分
python scripts/topic_scout.py --mode search --input notes.json --keyword 防晒霜

# 找对标：账号榜单，对数评分
python scripts/topic_scout.py --mode rank --input accounts.json --top 50

# 拆样本：对标匹配（同阶 + 高阶）
python scripts/topic_scout.py --mode match --input accounts.json
```

## 工作流程

1. **数据采集**：Agent 用 WebSearch 检索小红书相关公开内容，或由用户直接提供
2. **结构化**：按上方契约写入本地 JSON
3. **本地评分与报告**：`topic_scout.py --mode <search|rank|match>` 输出 HTML/JSON
4. **选题清单**：scout 结合评分结果 + 数据支撑 + 合规预筛，输出选题清单

## 版权自主

- 代码 100% 自研（`scripts/topic_scout.py`），禁止引用任何第三方代码
- 数据获取走 WebSearch（内置）+ 用户输入，零第三方 API
- 评分算法（三维评分 / 对数归一化 / 区间匹配）为自研实现
