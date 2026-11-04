#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
topic_scout —— 小红书选题挖掘与对标（自研版，零第三方 API）

整合三个能力（统一入口，代码 100% 自研）：
  1. search：关键词搜热门笔记，三维评分（相关性 10 + 热度 3 + 时效 2）
  2. rank  ：账号榜单，对数归一化评分（6 维加权）
  3. match ：对标匹配（同阶对标 ±50% / 高阶标杆 3~5 倍）

数据由 Agent 通过 WebSearch 公开检索或用户提供，结构化后写入本地 JSON 输入，
本脚本负责：数据校验 → 评分 → 排序/匹配 → HTML/JSON 报告输出。

用法：
  python topic_scout.py --mode search --input notes.json --keyword 防晒霜 [--max 10]
  python topic_scout.py --mode rank   --input accounts.json [--top 50]
  python topic_scout.py --mode match  --input accounts.json [--same-band 0.5] [--high-mult 3 5]
"""

import argparse
import json
import math
import sys
from datetime import datetime


# ────────────────────────────────────────────────────────────────
# 通用工具
# ────────────────────────────────────────────────────────────────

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
        try:
            return int(float(s.lower().replace("w", "")) * 10000)
        except ValueError:
            return 0
    try:
        return int(float(s))
    except ValueError:
        return 0


def fuzzy_count(value):
    """互动数模糊化：5000 以下保留原值，以上按万取整。"""
    num = parse_count(value)
    if num <= 0:
        return "--"
    if num < 5000:
        return str(num)
    if num < 10000:
        return "5000+"
    return f"{num // 10000}w+"


def load_json(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


# ────────────────────────────────────────────────────────────────
# 1. search：三维评分
# ────────────────────────────────────────────────────────────────

def recency_days(create_time):
    try:
        d = datetime.strptime(str(create_time)[:10], "%Y-%m-%d")
        return max(0, (datetime.now() - d).days)
    except Exception:
        return 30


def score_notes(keyword, notes):
    """三维评分：相关性（10 分）、热度（3 分）、时效（2 分），总分 15。"""
    kw = (keyword or "").strip()
    kws = [k for k in kw.replace("，", ",").split(",") if k.strip()] if kw else []
    scored = []
    for item in notes:
        title = (item.get("title") or "") + " " + (item.get("desc") or "")
        rel = 0
        if kws:
            hits = sum(title.count(k) for k in kws)
            rel = min(10, hits * 3 + (3 if any(k in title for k in kws) else 0))
        inter = parse_count(item.get("interactiveCount") or
                            (parse_count(item.get("likedCount")) +
                             parse_count(item.get("collectedCount"))))
        pop = 3 if inter >= 10000 else (2 if inter >= 5000 else (1 if inter >= 1000 else 0))
        days = recency_days(item.get("createTime"))
        rec = 2 if days <= 1 else (1.5 if days <= 3 else (1 if days <= 7 else (0.5 if days <= 30 else 0)))
        total = round(rel + pop + rec, 1)
        scored.append({**item, "_relevance": rel, "_popularity": pop,
                       "_recency": rec, "_total": total})
    scored.sort(key=lambda x: (-x["_total"], -parse_count(x.get("interactiveCount") or 0)))
    return scored


def render_search_html(keyword, notes, max_items):
    cards = []
    for idx, item in enumerate(notes[:max_items]):
        title = (item.get("title") or item.get("desc") or "无标题").strip()
        title = title.replace("<", "&lt;").replace(">", "&gt;").replace('"', "&quot;")
        link = item.get("link") or f"https://www.xiaohongshu.com/explore/{item.get('noteId', '')}"
        author = item.get("authorNickname") or "未知"
        fans = fuzzy_count(item.get("authorFans"))
        inter = fuzzy_count(item.get("interactiveCount"))
        ct = str(item.get("createTime") or "--")[:10]
        has_kw = bool((keyword or "").strip())
        score_html = ""
        if has_kw:
            score_html = (f'<span class="tag r">相关 {item.get("_relevance", 0)}</span>'
                          f'<span class="tag p">热度 {item.get("_popularity", 0)}</span>'
                          f'<span class="tag t">时效 {item.get("_recency", 0)}</span>')
        cards.append(f"""
        <div class="card">
          <div class="row"><span class="idx">{idx + 1}.</span>
            <a class="title" href="{link}" target="_blank">{title}</a></div>
          <div class="meta">{author}（{fans}粉） · {ct}</div>
          <div class="scores">{score_html}</div>
          <div class="stats">🔥 {inter} 互动
            <a class="btn" href="{link}" target="_blank">查看 ↗</a></div>
        </div>""")
    kw_safe = (keyword or "全站热门").replace('"', "").replace(" ", "_")
    return f"""<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>小红书选题挖掘 · {kw_safe}</title>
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
<div class="header"><h1>小红书选题挖掘报告</h1>
<div class="sub">关键词：{kw_safe} · 共 {len(notes)} 条</div></div>
<div class="grid">{''.join(cards)}</div>
<div class="note">数据由 Agent 通过公开检索/用户提供采集，非实时平台数据，仅供参考。</div>
</div></body></html>"""


# ────────────────────────────────────────────────────────────────
# 2. rank：对数归一化评分（6 维加权）
# ────────────────────────────────────────────────────────────────

DIMENSIONS = [
    ("fans", "总粉丝", 0.20), ("newFans", "新增粉丝", 0.20),
    ("newLikes", "新增点赞", 0.15), ("newCollects", "新增收藏", 0.15),
    ("newShares", "新增分享", 0.15), ("newComments", "新增评论", 0.15),
]


def score_accounts(accounts):
    max_vals = {k: max((parse_count(a.get(k)) for a in accounts), default=1)
                for k, _, _ in DIMENSIONS}
    scored = []
    for a in accounts:
        total = 0.0
        dims = {}
        for key, _, weight in DIMENSIONS:
            x = parse_count(a.get(key))
            mx = max(max_vals.get(key, 1), 1)
            s = (math.log(x + 1) / math.log(mx + 1)) * 100 if mx > 0 else 0
            dims[key] = round(s, 1)
            total += s * weight
        scored.append({**a, "_dims": dims, "_score": round(total)})
    scored.sort(key=lambda x: -x["_score"])
    return scored


def render_rank_html(accounts, top):
    rows = []
    for i, a in enumerate(accounts[:top], 1):
        rows.append(f"""<tr><td>{i}</td><td>{a.get('name', '未知')}</td>
        <td>{a.get('category', '--')}</td><td>{fuzzy_count(a.get('fans'))}</td>
        <td>{fuzzy_count(a.get('newFans'))}</td><td>{fuzzy_count(a.get('newLikes'))}</td>
        <td class="score">{a['_score']}</td></tr>""")
    return f"""<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="UTF-8">
<title>小红书账号榜单 TOP{top}</title>
<style>
*{{margin:0;padding:0;box-sizing:border-box}}
body{{font-family:-apple-system,'PingFang SC',sans-serif;background:#f6f6f6;padding:16px;color:#333}}
.container{{max-width:1000px;margin:0 auto}}
h1{{font-size:20px;margin-bottom:12px}}
table{{width:100%;border-collapse:collapse;background:#fff;border-radius:12px;overflow:hidden}}
th,td{{padding:10px;text-align:center;font-size:13px;border-bottom:1px solid #f0f0f0}}
th{{background:#ff2442;color:#fff}}
.score{{font-weight:700;color:#ff2442}}
.note{{text-align:center;color:#999;font-size:12px;margin-top:12px}}
</style></head><body><div class="container">
<h1>小红书账号榜单 TOP{top}</h1>
<table><thead><tr><th>排名</th><th>账号</th><th>品类</th><th>总粉丝</th>
<th>新增粉丝</th><th>新增点赞</th><th>综合分</th></tr></thead>
<tbody>{''.join(rows)}</tbody></table>
<div class="note">数据由 Agent 通过公开检索/用户提供采集，非实时平台数据，仅供参考。</div>
</div></body></html>"""


# ────────────────────────────────────────────────────────────────
# 3. match：对标匹配
# ────────────────────────────────────────────────────────────────

def match_accounts(target_fans, accounts, track=None, same_band=0.5, high_lo=3, high_hi=5):
    same = [a for a in accounts if
            abs(parse_count(a.get("fans")) - target_fans) <= target_fans * same_band
            and (not track or a.get("track") == track)]
    high = [a for a in accounts if
            high_lo * target_fans <= parse_count(a.get("fans")) <= high_hi * target_fans
            and (not track or a.get("track") == track)]
    same.sort(key=lambda a: -parse_count(a.get("fans")))
    high.sort(key=lambda a: -parse_count(a.get("fans")))
    return same, high


# ────────────────────────────────────────────────────────────────
# 主入口
# ────────────────────────────────────────────────────────────────

def main():
    ap = argparse.ArgumentParser(description="小红书选题挖掘与对标（自研版）")
    ap.add_argument("--mode", required=True, choices=["search", "rank", "match"],
                    help="search=关键词选题 / rank=账号榜单 / match=对标匹配")
    ap.add_argument("--input", required=True, help="数据 JSON 文件路径")
    ap.add_argument("--keyword", default="", help="[search] 搜索关键词")
    ap.add_argument("--max", type=int, default=10, dest="max_items", help="[search] 展示条数")
    ap.add_argument("--top", type=int, default=50, help="[rank] TOP N")
    ap.add_argument("--same-band", type=float, default=0.5, help="[match] 同阶浮动比例")
    ap.add_argument("--high-mult", nargs=2, type=float, default=[3, 5], help="[match] 高阶倍数区间")
    ap.add_argument("--format", choices=["html", "json"], default="html")
    ap.add_argument("--output", default=None, help="HTML 输出文件")
    args = ap.parse_args()

    data = load_json(args.input)

    if args.mode == "search":
        notes = data.get("notes", [])
        keyword = args.keyword or data.get("keyword", "")
        scored = score_notes(keyword, notes)
        if args.format == "json":
            print(json.dumps({"keyword": keyword, "total": len(scored),
                              "items": scored[:args.max_items]}, ensure_ascii=False, indent=2))
            return
        out = args.output or f"{keyword or '全站热门'}_选题报告.html".replace(" ", "_")
        with open(out, "w", encoding="utf-8") as f:
            f.write(render_search_html(keyword, scored, args.max_items))
        print(f"✓ 选题报告已生成: {out}（共 {len(scored)} 条）", file=sys.stderr)

    elif args.mode == "rank":
        accounts = data.get("accounts", [])
        scored = score_accounts(accounts)
        if args.format == "json":
            print(json.dumps({"total": len(scored), "items": scored[:args.top]},
                             ensure_ascii=False, indent=2))
            return
        out = args.output or "账号榜单.html"
        with open(out, "w", encoding="utf-8") as f:
            f.write(render_rank_html(scored, args.top))
        print(f"✓ 榜单报告已生成: {out}（共 {len(scored)} 个账号）", file=sys.stderr)

    elif args.mode == "match":
        target = parse_count(data.get("targetFans", 0))
        track = data.get("track")
        same, high = match_accounts(target, data.get("accounts", []), track,
                                    args.same_band, *args.high_mult)
        if args.format == "json":
            print(json.dumps({"targetFans": target, "track": track,
                              "sameLevel": same, "highLevel": high},
                             ensure_ascii=False, indent=2))
            return
        print(f"目标粉丝：{target}（赛道：{track or '不限'}）\n")
        print(f"【同阶对标】（±{int(args.same_band * 100)}%）{len(same)} 个：")
        for a in same[:10]:
            print(f"  · {a.get('name', '未知')}（{parse_count(a.get('fans'))}粉）")
        print(f"\n【高阶标杆】（{args.high_mult[0]}~{args.high_mult[1]} 倍）{len(high)} 个：")
        for a in high[:10]:
            print(f"  · {a.get('name', '未知')}（{parse_count(a.get('fans'))}粉）")


if __name__ == "__main__":
    main()
