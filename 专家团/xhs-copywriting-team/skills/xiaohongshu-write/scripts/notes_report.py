#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
小红书热门笔记数据报告 —— 自研版（无第三方 API 依赖）

数据获取由 Agent 通过 WebSearch 或用户输入完成，结构化后写入本地 JSON 输入，
本脚本负责：数据校验 → 三维评分（相关性/热度/时效）→ 排序 → HTML/JSON 报告输出。

数据输入 JSON 格式（统一契约，见 SKILL.md）：
{
  "keyword": "防晒霜",
  "notes": [
    {
      "noteId": "...", "title": "...", "desc": "...",
      "authorNickname": "...", "authorId": "...",
      "authorFans": 12000, "likedCount": 5000, "collectedCount": 3000,
      "commentsCount": 200, "sharedCount": 100, "interactiveCount": 8300,
      "createTime": "2026-09-30", "coverUrl": "...",
      "link": "https://www.xiaohongshu.com/explore/..."
    }
  ]
}

用法：
  python notes_report.py --input notes.json --keyword 防晒霜 [--max 10] [--format html|json]
"""

import argparse
import json
import math
import sys
from datetime import datetime


def parse_count(value):
    """解析数量，支持 "17w+"、"1.5w"、12000 等格式。"""
    if value is None:
        return 0
    if isinstance(value, (int, float)):
        return int(value)
    s = str(value).replace("+", "").replace(",", "").strip()
    if not s:
        return 0
    if "w" in s.lower():
        s = s.lower().replace("w", "")
        try:
            return int(float(s) * 10000)
        except ValueError:
            return 0
    try:
        return int(float(s))
    except ValueError:
        return 0


def fuzzy_count(value):
    """互动数模糊化：5000 以下保留原值，以上按万取整展示。"""
    num = parse_count(value)
    if num <= 0:
        return "--"
    if num < 5000:
        return str(num)
    if num < 10000:
        return "5000+"
    return f"{num // 10000}w+"


def load_input(path):
    """从本地 JSON 文件读取笔记数据。"""
    with open(path, "r", encoding="utf-8") as f:
        data = json.load(f)
    if not isinstance(data, dict) or "notes" not in data:
        raise ValueError("输入 JSON 必须为 { keyword, notes: [...] } 结构")
    return data


def recency_days(create_time):
    """计算发布时间距今的天数（越小越新）。"""
    try:
        d = datetime.strptime(str(create_time)[:10], "%Y-%m-%d")
        return max(0, (datetime.now() - d).days)
    except Exception:
        return 30  # 无法解析视为 30 天前


def score_notes(keyword, notes):
    """
    三维评分：相关性（10 分，标题/正文命中关键词）、热度（3 分，互动量）、
    时效（2 分，发布时间），总分 15 分。参考原实现评分逻辑。
    """
    kw = (keyword or "").strip()
    kws = [k for k in kw.replace("，", ",").split(",") if k.strip()] if kw else []
    scored = []
    for item in notes:
        title = (item.get("title") or "") + " " + (item.get("desc") or "")
        # 相关性：关键词命中次数
        rel = 0
        if kws:
            hits = sum(title.count(k) for k in kws)
            rel = min(10, hits * 3 + (3 if any(k in title for k in kws) else 0))
        else:
            rel = 0  # 全站热门不评相关性
        # 热度：互动量分档
        inter = parse_count(item.get("interactiveCount") or
                            (parse_count(item.get("likedCount")) +
                             parse_count(item.get("collectedCount"))))
        pop = 3 if inter >= 10000 else (2 if inter >= 5000 else (1 if inter >= 1000 else 0))
        # 时效：越新越高
        days = recency_days(item.get("createTime"))
        rec = 2 if days <= 1 else (1.5 if days <= 3 else (1 if days <= 7 else (0.5 if days <= 30 else 0)))
        total = round(rel + pop + rec, 1)
        scored.append({**item, "_relevance": rel, "_popularity": pop,
                       "_recency": rec, "_total": total})
    scored.sort(key=lambda x: (-x["_total"], -parse_count(x.get("interactiveCount") or 0)))
    return scored


def render_html(keyword, notes, max_items):
    """渲染 HTML 卡片报告。"""
    cards = []
    for idx, item in enumerate(notes[:max_items]):
        title = (item.get("title") or item.get("desc") or "无标题").strip()
        title = title.replace("<", "&lt;").replace(">", "&gt;").replace('"', "&quot;")
        link = item.get("link") or f"https://www.xiaohongshu.com/explore/{item.get('noteId', '')}"
        author = item.get("authorNickname") or "未知"
        fans = fuzzy_count(item.get("authorFans"))
        like = fuzzy_count(item.get("likedCount"))
        collect = fuzzy_count(item.get("collectedCount"))
        inter = fuzzy_count(item.get("interactiveCount"))
        ct = str(item.get("createTime") or "--")[:10]
        has_kw = bool((keyword or "").strip())
        score_html = ""
        if has_kw:
            score_html = (
                f'<span class="tag r">相关性 {item.get("_relevance", 0)}</span>'
                f'<span class="tag p">热度 {item.get("_popularity", 0)}</span>'
                f'<span class="tag t">时效 {item.get("_recency", 0)}</span>'
            )
        cards.append(f"""
        <div class="card">
          <div class="row"><span class="idx">{idx + 1}.</span>
            <a class="title" href="{link}" target="_blank">{title}</a></div>
          <div class="meta">{author}（{fans}粉） · 发布 {ct}</div>
          <div class="scores">{score_html}</div>
          <div class="stats">🔥 {inter} 互动 · 👍{like} ⭐{collect}
            <a class="btn" href="{link}" target="_blank">查看 ↗</a></div>
        </div>""")
    kw_safe = (keyword or "全站热门").replace('"', "").replace(" ", "_")
    return f"""<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>小红书热门笔记报告 · {kw_safe}</title>
<style>
*{{margin:0;padding:0;box-sizing:border-box}}
body{{font-family:-apple-system,'PingFang SC',sans-serif;background:#f6f6f6;padding:16px;color:#333}}
.container{{max-width:900px;margin:0 auto}}
.header{{background:linear-gradient(135deg,#ff2442,#ff6b81);color:#fff;padding:20px 24px;border-radius:12px;margin-bottom:16px}}
.header h1{{font-size:20px;margin-bottom:6px}}
.header .sub{{font-size:13px;opacity:.9}}
.grid{{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:14px}}
.card{{background:#fff;border-radius:12px;padding:14px;box-shadow:0 2px 8px rgba(0,0,0,.06)}}
.row{{display:flex;gap:6px;align-items:flex-start;border-bottom:1px solid #f0f0f0;padding-bottom:8px}}
.idx{{font-weight:700;color:#ff2442}}
.title{{font-size:14px;font-weight:700;color:#1a1a1a;text-decoration:none;line-height:1.5}}
.title:hover{{color:#ff2442}}
.meta{{font-size:12px;color:#999;padding:6px 0}}
.scores{{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:6px}}
.tag{{font-size:11px;padding:2px 8px;border-radius:10px}}
.tag.r{{background:#e8f5e9;color:#2e7d32}}
.tag.p{{background:#fff3e0;color:#e65100}}
.tag.t{{background:#e3f2fd;color:#1565c0}}
.stats{{font-size:12px;color:#666;display:flex;justify-content:space-between;align-items:center}}
.btn{{color:#ff2442;text-decoration:none;font-size:13px}}
.note{{text-align:center;color:#999;font-size:12px;margin-top:16px}}
</style></head><body><div class="container">
<div class="header"><h1>小红书热门笔记报告</h1>
<div class="sub">关键词：{kw_safe} · 共 {len(notes)} 条</div></div>
<div class="grid">{''.join(cards)}</div>
<div class="note">数据由 Agent 通过公开检索/用户提供采集，非实时平台数据，仅供参考。</div>
</div></body></html>"""


def main():
    ap = argparse.ArgumentParser(description="小红书热门笔记数据报告（自研版）")
    ap.add_argument("--input", required=True, help="笔记数据 JSON 文件路径")
    ap.add_argument("--keyword", default="", help="搜索关键词（空为全站热门）")
    ap.add_argument("--max", type=int, default=10, dest="max_items", help="最多展示条数")
    ap.add_argument("--format", choices=["html", "json"], default="html")
    ap.add_argument("--output", default=None, help="HTML 输出文件（默认自动命名）")
    args = ap.parse_args()

    data = load_input(args.input)
    notes = data.get("notes", [])
    keyword = args.keyword or data.get("keyword", "")
    scored = score_notes(keyword, notes)

    if args.format == "json":
        print(json.dumps({"keyword": keyword, "total": len(scored),
                          "items": scored[:args.max_items]}, ensure_ascii=False, indent=2))
        return

    html = render_html(keyword, scored, args.max_items)
    out = args.output or f"{keyword or '全站热门'}_热门数据.html".replace(" ", "_")
    with open(out, "w", encoding="utf-8") as f:
        f.write(html)
    print(f"✓ HTML 报告已生成: {out}（共 {len(scored)} 条，展示 {min(len(scored), args.max_items)} 条）",
          file=sys.stderr)


if __name__ == "__main__":
    main()
