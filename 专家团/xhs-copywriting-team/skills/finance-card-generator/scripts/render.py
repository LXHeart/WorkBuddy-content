#!/usr/bin/env python3
"""finance-card-generator 渲染器

输入：JSON 规范（页型 + 字段）+ 样式（styles/<name>/style.yaml）
输出：3:4 PNG 序列（1242x1656）+ 中间 HTML（build/）
"""
from __future__ import annotations
import argparse
import base64
import json
import os
import re
import sys
from pathlib import Path
from typing import Any

import yaml
from playwright.sync_api import sync_playwright


# 固定的合规文案（不可由用户覆盖）
RISK_TEXT = "本内容为投资者教育科普，不构成投资建议。投资有风险，入市需谨慎。"

# 工作空间根（开发目录），样式与模板的相对路径
SKILL_DIR = Path(__file__).resolve().parent.parent          # skills/finance-card-generator
PROJECT_ROOT = SKILL_DIR.parent.parent                      # 工作空间根
TEMPLATES_DIR = SKILL_DIR / "templates"
ILLUST_DIR = SKILL_DIR / "assets" / "illustrations"         # 手绘 SVG 插画库
ILLUST_AI_DIR = ILLUST_DIR / "ai"                           # AI 生成的位图插画库（具象实物）
STYLES_DIR = PROJECT_ROOT / "styles"

DEFAULT_STYLE = "handdrawn-doodle"   # 2026-09-28 起：海报/图片文案默认手绘涂鸦风

# 模板画布尺寸（默认 3:4）。
# 可由 --page-size 覆盖；若 --export-size 的比例与画布比例不一致，
# 会自动按导出比例调整画布高度（宽度不变），避免内容被拉伸压扁。
# 另：样式可用 style.yaml 的 `canvas` 字段声明自己的设计画布
# （handdrawn-doodle 为 1080x1440，其 typography 字号按该画布标定）。
PAGE_W, PAGE_H = 1242, 1656


def load_style(style_name: str) -> dict[str, Any]:
    path = STYLES_DIR / style_name / "style.yaml"
    if not path.exists():
        sys.exit(f"[ERR] 样式不存在：{path}")
    with open(path, encoding="utf-8") as f:
        return yaml.safe_load(f)


def load_template(page_type: str) -> str:
    path = TEMPLATES_DIR / f"{page_type}.html"
    if not path.exists():
        sys.exit(f"[ERR] 模板不存在：{path}")
    return path.read_text(encoding="utf-8")


def load_illust(name: str) -> str:
    """读取卡通 SVG 插画并内联返回；缺失时返回占位提示而非中断渲染"""
    if not name:
        return ""
    stem = name[:-4] if name.endswith(".svg") else name
    path = ILLUST_DIR / f"{stem}.svg"
    if not path.exists():
        print(f"[WARN] 插画不存在，留空：{path}")
        return ""
    svg = path.read_text(encoding="utf-8")
    # 去掉 XML 声明（内联到 HTML 时不需要）
    return re.sub(r"<\?xml[^>]*\?>\s*", "", svg)


def load_illust_ai(name: str) -> str:
    """读取 AI 生成的位图插画（具象实物），转 base64 data URI 内联返回。

    为什么必须内联：
      卡片 HTML 是以 Path.as_uri() 打开的本地文件，用相对路径会解析到错误目录，
      用绝对 file:// 路径在截图前可能还没加载完。内联可保证截图时图片已就绪。

    用途边界（重要）：
      仅用于「具象实物」插图（矿石/矿洞/气瓶/晶圆/地球等无数据含义的图形）。
      承载数据逻辑的示意图（K线/金叉/柱状图）必须走手绘 SVG，见 SKILL.md 插画规范。
    """
    if not name:
        return ""
    stem = Path(name).stem
    # 搜索顺序：assets/illustrations/ai/ → ai/doodle/（手绘涂鸦插画库）
    search_dirs = [ILLUST_AI_DIR, ILLUST_AI_DIR / "doodle"]
    for base in search_dirs:
        for ext in (".png", ".jpg", ".jpeg", ".webp"):
            path = base / f"{stem}{ext}"
            if path.exists():
                mime = {
                    ".png": "image/png", ".jpg": "image/jpeg",
                    ".jpeg": "image/jpeg", ".webp": "image/webp",
                }[ext]
                data = base64.b64encode(path.read_bytes()).decode("ascii")
                return f'<img class="illust-ai" src="data:{mime};base64,{data}" alt="">'
    print(f"[WARN] AI 插画不存在，留空：{ILLUST_AI_DIR}/[doodle/]{stem}.(png|jpg|jpeg|webp)")
    return ""


def pick_illust(page: dict) -> str:
    """按插画双轨制选择插画。

    具象实物（无数据含义）优先走 AI 位图 `illust_ai`；数据示意图走手绘 SVG `illust`。
    两者都缺时留空（只打 WARN，不中断渲染）。
    """
    if page.get("illust_ai"):
        return load_illust_ai(page["illust_ai"])
    return load_illust(page.get("illust", ""))


def style_to_subs(style: dict) -> dict[str, str]:
    """把样式的 palette/typography/doodle_rules 扁平化为模板占位符字典

    全部字段用 .get 回退：不同风格的 style.yaml 字段集不一致
    （如 handdrawn-doodle 无 concept_title / annotation），缺省字段不应阻塞渲染。
    """
    pal = style["palette"]
    typ = style["typography"]
    doodle = style.get("doodle_rules", {})
    subs = {
        "PRIMARY": pal.get("primary", "#1F3A5F"),
        "PRIMARY_LIGHT": pal.get("primary_light", pal.get("primary", "#1F3A5F")),
        "ACCENT": pal.get("accent", pal.get("marker_yellow", "#FFE08A")),
        "BACKGROUND": pal["background"],
        "CARD_BG": pal["card_bg"],
        "TEXT_PRIMARY": pal.get("text_primary", pal.get("ink", "#2B2B2B")),
        "TEXT_SECONDARY": pal.get("text_secondary", "#6B655E"),
        "TEXT_INVERSE": pal.get("text_inverse", "#FFFFFF"),
        "RISK": pal["risk"],
        # 卡通风格扩展色（非卡通风格回退到既有色，模板不引用时无副作用）
        "STROKE": pal.get("stroke", pal.get("ink", "#2B2B2B")),
        "MINT": pal.get("mint", pal.get("accent", "#5BC8AC")),
        "PINK": pal.get("pink", pal.get("marker_pink", "#FFB7C5")),
        "SKY": pal.get("sky", pal.get("primary", "#5BA8F5")),
        "UP": pal.get("up", "#E8453C"),
        "DOWN": pal.get("down", "#2BA84A"),
        # ---- 手绘涂鸦风（handdrawn-doodle）扩展色 ----
        "PAPER_SHADE": pal.get("paper_shade", "#EAE6DC"),
        "INK": pal.get("ink", pal.get("text_primary", "#2B2B2B")),
        "MARKER_YELLOW": pal.get("marker_yellow", "#FFE08A"),
        "MARKER_PINK": pal.get("marker_pink", "#FFB7C5"),
        "MARKER_GREEN": pal.get("marker_green", "#BEE8CD"),
        "ACCENT_AMBER": pal.get("accent_amber", "#A67B00"),
        "ACCENT_NAVY": pal.get("accent_navy", pal.get("primary", "#1F3A5F")),
        "NEUTRAL_LINE": pal.get("neutral_line", "#B9B2A2"),
        # ---- 手绘风版式常量（来自 doodle_rules）----
        "CARD_BORDER": doodle.get("card_border", "3px solid #2B2B2B"),
        "CARD_SHADOW": doodle.get("card_shadow", "6px 6px 0 rgba(43,43,43,0.85)"),
        "DASHED": doodle.get("dashed_divider", "2.5px dashed #B9B2A2"),
        "FONT_FAMILY": typ.get(
            "font_family",
            "'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', sans-serif",
        ),
        "COVER_TITLE": str(typ.get("cover_title", 104)),
        "COVER_SUBTITLE": str(typ.get("cover_subtitle", typ.get("cover_sub", 66))),
        "CONCEPT_TITLE": str(typ.get("concept_title", typ.get("block_title", 74))),
        "CONCEPT_SUB": str(typ.get("concept_sub", 40)),
        "BODY": str(typ.get("body", 44)),
        "ANNOTATION": str(typ.get("annotation", typ.get("body_small", 32))),
        "PAGE_NUM": str(typ.get("page_num", 30)),
        "RISK_SIZE": str(typ.get("risk", typ.get("risk_note", 29))),
        # ---- poster 页型字号 ----
        "COVER_SUB": str(typ.get("cover_sub", typ.get("cover_subtitle", 40))),
        "KICKER": str(typ.get("section_kicker", typ.get("annotation", 32))),
        "BLOCK_TITLE": str(typ.get("block_title", typ.get("concept_title", 74))),
        "BODY_SMALL": str(typ.get("body_small", typ.get("body", 44))),
        "METRIC_NUM": str(typ.get("metric_num", 46)),
        "METRIC_SM": str(round(typ.get("metric_num", 46) * 0.72)),
        "NOTE": str(typ.get("note", typ.get("annotation", 30))),
        # 高密度页型字号（缺失时回退到本文件内的默认值，不阻塞渲染）
        "DENSE_TITLE": str(typ.get("dense_title", 74)),
        "DENSE_SUB": str(typ.get("dense_sub", 38)),
        "DENSE_SECTION": str(typ.get("dense_section", 32)),
        "DENSE_CARD_TITLE": str(typ.get("dense_card_title", 38)),
        "DENSE_ANCHOR": str(typ.get("dense_anchor", 28)),
        "DENSE_DESC": str(typ.get("dense_desc", 29)),
        "DENSE_FOOTER": str(typ.get("dense_footer", 30)),
        "DENSE_RISK": str(typ.get("dense_risk", 26)),
    }
    return subs


def fill(text: str, subs: dict[str, str]) -> str:
    """__VAR__ 占位符替换（不在花括号 CSS 冲突）

    必须多遍替换：re.sub 是单遍扫描，build_* 生成的内容里若嵌有占位符
    （如 build_bars 输出 background:__UP__），第一遍替换进来的内容不会再被扫描。
    """
    def _repl(m: re.Match) -> str:
        return subs.get(m.group(1), m.group(0))
    pat = re.compile(r"__([A-Z_][A-Z0-9_]*)__")
    for _ in range(3):
        new = pat.sub(_repl, text)
        if new == text:
            break
        text = new
    return text


def build_kpi_cards(kpis: list[dict]) -> str:
    """data.html 的 KPI 卡片 HTML 片段"""
    parts = []
    for k in kpis:
        v = k.get("value", "")
        u = k.get("unit", "")
        l = k.get("label", "")
        parts.append(
            f'<div class="kpi-card">'
            f'<div class="kpi-value">{v}<span class="kpi-unit">{u}</span></div>'
            f'<div class="kpi-label">{l}</div>'
            f'</div>'
        )
    return "\n".join(parts)


def build_bullets(bullets: list[str]) -> str:
    parts = []
    for i, b in enumerate(bullets, 1):
        parts.append(
            f'<div class="bullet">'
            f'<div class="bullet-num">{i}</div>'
            f'<div class="bullet-text">{b}</div>'
            f'</div>'
        )
    return "\n".join(parts)


def build_chain_stages(stages: list[dict], pal: dict) -> str:
    """chain_map 的纵向链条 HTML：阶段色块标签 + 该阶段下的环节卡"""
    color_map = {
        "primary": pal.get("primary", "#FF7A45"),
        "accent": pal.get("accent", "#FFC94A"),
        "mint": pal.get("mint", "#5BC8AC"),
        "pink": pal.get("pink", "#FF8FA3"),
        "sky": pal.get("sky", "#5BA8F5"),
    }
    parts = []
    for st in stages:
        color = color_map.get(st.get("color", "primary"), pal.get("primary", "#FF7A45"))
        links = []
        for lk in st.get("links", []):
            anchor = lk.get("anchor", "")
            anchor_html = f'<div class="anchor-tag">{anchor}</div>' if anchor else ""
            pts = lk.get("points", [])
            if pts:
                body = '<ul class="link-points">' + "".join(f"<li>{x}</li>" for x in pts) + "</ul>"
            else:
                body = f'<div class="link-desc">{lk.get("desc", "")}</div>'
            # 具象实物插画（AI 生成位图，可选）：有图则卡片转为左右布局
            img = load_illust_ai(lk.get("illust_ai", ""))
            ai_html = f'<div class="link-illust">{img}</div>' if img else ""
            extra_cls = " has-illust" if ai_html else ""
            links.append(
                f'<div class="link-card{extra_cls}">'
                f'<div class="link-body">'
                f'<div class="link-name">{lk.get("name", "")}</div>'
                f'{anchor_html}'
                f'{body}'
                f'</div>'
                f'{ai_html}'
                f'</div>'
            )
        parts.append(
            f'<div class="stage">'
            f'<div class="stage-label" style="background:{color}">{st.get("label", "")}</div>'
            f'<div class="stage-links">{"".join(links)}</div>'
            f'</div>'
        )
    return "\n".join(parts)


def build_grid_cards(cards: list[dict]) -> str:
    """grid_dense 的 3x2 网格卡 HTML"""
    parts = []
    for c in cards:
        points = "".join(f"<li>{p}</li>" for p in c.get("points", []))
        parts.append(
            f'<div class="gcard">'
            f'<div class="gcard-head">'
            f'<div class="gnum">{c.get("n", "")}</div>'
            f'<div class="gname">{c.get("name", "")}</div>'
            f'</div>'
            f'<div class="ganchor">{c.get("anchor", "")}</div>'
            f'<ul class="gpoints">{points}</ul>'
            f'</div>'
        )
    return "\n".join(parts)


def build_key_notes(notes: list[str]) -> str:
    """grid_dense 底部的核心认知条"""
    return "\n".join(f'<div class="knote">{n}</div>' for n in notes)


# ==================== poster 页型（手绘涂鸦风海报）构建函数 ====================

def hl(text: str) -> str:
    """把 **关键词** 转成荧光笔高亮片段（poster 页型通用）"""
    return re.sub(r"\*\*(.+?)\*\*", r'<span class="hl">\1</span>', text)


def chg_cls(v: Any) -> str:
    """涨跌幅 → 涨跌色 class（A 股约定：涨红跌绿）"""
    try:
        return "down" if float(str(v).replace("%", "")) < 0 else "up"
    except ValueError:
        return "up"


def build_metric_strip(metrics: list[dict]) -> str:
    """poster_cover 顶部数据速览条"""
    parts = []
    for m in metrics:
        parts.append(
            f'<div class="mcard">'
            f'<div class="mlabel">{m.get("label", "")}</div>'
            f'<div class="mvalue">{m.get("value", "")}</div>'
            f'<div class="mchg {chg_cls(m.get("chg", 0))}">{m.get("chg", "")}</div>'
            f'</div>'
        )
    return "\n".join(parts)


def build_breadth(b: dict) -> str:
    """poster_cover 底部涨跌家数条"""
    if not b:
        return ""
    up, down = int(b.get("up", 0)), int(b.get("down", 0))
    total = max(up + down, 1)
    up_pct = round(up * 100 / total, 1)
    down_pct = round(100 - up_pct, 1)
    return (
        f'<div class="brow"><span class="up">涨 {up}</span>'
        f'<span class="down">跌 {down}</span></div>'
        f'<div class="bar">'
        f'<i class="up" style="width:{up_pct}%;background:__UP__"></i>'
        f'<i style="width:{down_pct}%;background:__DOWN__"></i>'
        f'</div>'
        f'<div class="bnote">{b.get("note", "")}</div>'
    )


def build_metric_rows(rows: list[dict]) -> str:
    """poster_metric 数据表"""
    return "\n".join(
        f'<div class="row">'
        f'<div class="rname">{r.get("name", "")}</div>'
        f'<div class="rclose">{r.get("close", "")}</div>'
        f'<div class="rchg {chg_cls(r.get("chg", 0))}">{r.get("chg", "")}</div>'
        f'</div>'
        for r in rows
    )


def build_notes(notes: list[str]) -> str:
    """poster_metric 底部补充条"""
    return "\n".join(f'<div class="note">▫️ {hl(n)}</div>' for n in notes)


def build_reason_blocks(blocks: list[dict]) -> str:
    """poster_reason 论点区块（每块含序号 / 标题 / 要点 / 结论高亮 / 插画）"""
    parts = []
    for b in blocks:
        pts = "".join(f'<div class="pt">▪️ {hl(p)}</div>' for p in b.get("points", []))
        punch = b.get("punch", "")
        punch_html = f'<div class="punch">{hl(punch)}</div>' if punch else ""
        img = load_illust_ai(b.get("illust_ai", ""))
        illus_html = f'<div class="billus">{img}</div>' if img else ""
        parts.append(
            f'<div class="block">'
            f'<div class="bbody">'
            f'<div class="bhead"><div class="bnum">{b.get("n", "")}</div>'
            f'<div class="btitle">{b.get("title", "")}</div></div>'
            f'<div class="points">{pts}</div>'
            f'{punch_html}'
            f'</div>'
            f'{illus_html}'
            f'</div>'
        )
    return "\n".join(parts)


def build_bars(bars: list[dict]) -> str:
    """poster_ranking 横向条形榜（按绝对值归一，涨红跌绿）"""
    if not bars:
        return ""
    mx = max(abs(float(b.get("value", 0))) for b in bars) or 1.0
    parts = []
    for b in bars:
        v = float(b.get("value", 0))
        w = round(abs(v) / mx * 100, 1)
        color = "__DOWN__" if v < 0 else "__UP__"
        parts.append(
            f'<div class="bar-row">'
            f'<div class="bname">{b.get("name", "")}</div>'
            f'<div class="btrack"><div class="bfill" style="width:{w}%;background:{color}"></div></div>'
            f'<div class="bval {chg_cls(v)}">{b.get("label", v)}</div>'
            f'</div>'
        )
    return "\n".join(parts)


def build_tags(tags: list[str]) -> str:
    """poster_ranking 板块胶囊"""
    return "\n".join(f'<div class="tag">{t}</div>' for t in tags)


def build_numbered(items: list[str], cls: str = "item") -> str:
    """poster_closing 编号清单（signals / questions）"""
    if cls == "item":
        return "\n".join(
            f'<div class="item"><div class="inum">{i}</div>'
            f'<div class="itext">{hl(x)}</div></div>'
            for i, x in enumerate(items, 1)
        )
    return "\n".join(
        f'<div class="question"><span class="qmark">❓</span>'
        f'<div class="itext">{hl(x)}</div></div>'
        for x in items
    )


def render_page(
    page: dict,
    page_num_str: str,
    style: dict,
    size_tag: str = "",
) -> tuple[str, str, str]:
    """返回 (html_content, page_type, out_filename_stem)"""
    ptype = page["type"]
    tpl = load_template(ptype)
    subs = style_to_subs(style)
    subs["PAGE_NUM"] = page_num_str
    subs["RISK_TEXT"] = RISK_TEXT
    subs["PAGE_W"] = str(PAGE_W)
    subs["PAGE_H"] = str(PAGE_H)

    if ptype == "cover":
        subs["SERIES"] = page.get("series", "")
        subs["TITLE"] = page.get("title", "")
        subs["SUBTITLE"] = page.get("subtitle", "")
        subs["HINT"] = page.get("hint", "")
    elif ptype == "concept":
        subs["CYCLE"] = page.get("cycle", "")
        subs["TERM"] = page.get("term", "")
        subs["TERM_SUB"] = page.get("term_sub", "")
        subs["TAGLINE"] = page.get("tagline", "")
        subs["ANALOGY"] = page.get("analogy", "")
    elif ptype == "data":
        subs["TITLE"] = page.get("title", "")
        subs["SUBTITLE"] = page.get("subtitle", "")
        subs["KPI_CARDS"] = build_kpi_cards(page.get("kpis", []))
        subs["INTERPRETATION"] = page.get("interpretation", "")
    elif ptype == "summary":
        subs["TITLE"] = page.get("title", "")
        subs["BULLETS"] = build_bullets(page.get("bullets", []))
        # RISK_TEXT 已注入
    # ===== 卡通糖果风页型（每页含一张内联 SVG 插画） =====
    elif ptype == "cartoon_cover":
        subs["SERIES"] = page.get("series", "")
        subs["TITLE"] = page.get("title", "")
        subs["SUBTITLE"] = page.get("subtitle", "")
        subs["HINT"] = page.get("hint", "").replace("\n", "<br>")
        subs["ILLUST"] = pick_illust(page)
    elif ptype == "cartoon_concept":
        subs["STEP"] = page.get("step", page.get("cycle", ""))
        subs["TERM"] = page.get("term", "")
        subs["TERM_SUB"] = page.get("term_sub", "")
        subs["TAGLINE"] = page.get("tagline", "")
        subs["ANALOGY"] = page.get("analogy", "")
        subs["ILLUST"] = pick_illust(page)
    elif ptype == "cartoon_summary":
        subs["TITLE"] = page.get("title", "")
        subs["BULLETS"] = build_bullets(page.get("bullets", []))
        subs["ILLUST"] = pick_illust(page)
        # RISK_TEXT 已注入
    # ===== 高密度页型（对标贴样骨架 B 三段链条 / C 网格矩阵）=====
    elif ptype == "chain_map":
        subs["SERIES"] = page.get("series", "")
        subs["TITLE"] = page.get("title", "")
        subs["SUBTITLE"] = page.get("subtitle", "")
        subs["FOOTER"] = page.get("footer", "")
        subs["STAGES"] = build_chain_stages(page.get("stages", []), style["palette"])
        # RISK_TEXT 已注入
    elif ptype == "grid_dense":
        subs["SERIES"] = page.get("series", "")
        subs["TITLE"] = page.get("title", "")
        subs["SUBTITLE"] = page.get("subtitle", "")
        subs["FOOTER"] = page.get("footer", "")
        subs["CARDS"] = build_grid_cards(page.get("cards", []))
        subs["KEY_NOTES"] = build_key_notes(page.get("key_notes", []))
        # RISK_TEXT 已注入
    # ===== 海报页型（handdrawn-doodle 手绘涂鸦风，2026-09-28 新增）=====
    elif ptype == "poster_cover":
        subs["KICKER"] = page.get("kicker", "")
        subs["TITLE"] = hl(page.get("title", ""))
        subs["SUBTITLE"] = hl(page.get("subtitle", ""))
        subs["METRIC_STRIP"] = build_metric_strip(page.get("metrics", []))
        subs["ILLUST"] = pick_illust(page)
        subs["BREADTH"] = build_breadth(page.get("breadth", {}))
    elif ptype == "poster_metric":
        subs["KICKER"] = page.get("kicker", "")
        subs["TITLE"] = hl(page.get("title", ""))
        subs["ROWS"] = build_metric_rows(page.get("rows", []))
        subs["CONCLUSION"] = page.get("conclusion", "")
        subs["NOTES"] = build_notes(page.get("notes", []))
        subs["ILLUST"] = pick_illust(page)
    elif ptype == "poster_reason":
        subs["KICKER"] = page.get("kicker", "")
        subs["BLOCKS"] = build_reason_blocks(page.get("blocks", []))
    elif ptype == "poster_ranking":
        subs["KICKER"] = page.get("kicker", "")
        subs["TITLE"] = hl(page.get("title", ""))
        subs["BARS"] = build_bars(page.get("bars", []))
        subs["TAGS"] = build_tags(page.get("tags", []))
        subs["NOTE"] = hl(page.get("note", ""))
    elif ptype == "poster_closing":
        subs["KICKER"] = page.get("kicker", "")
        subs["TITLE"] = hl(page.get("title", ""))
        subs["SIGNALS"] = build_numbered(page.get("signals", []), "item")
        subs["QTITLE"] = hl(page.get("qtitle", "💡 说句实在的"))
        subs["QUESTIONS"] = build_numbered(page.get("questions", []), "question")
        subs["FOOTER"] = hl(page.get("footer", ""))
        # RISK_TEXT 已注入
    else:
        sys.exit(f"[ERR] 未知页型：{ptype}")

    html = fill(tpl, subs)
    # 文件名带尺寸后缀（如 _750x1334），便于一眼分辨图片与尺寸/比例的对应关系；
    # 同时避免同一 spec 用不同比例重复渲染时 build 下 HTML 互相覆盖
    return html, ptype, f"{page_num_str.replace('/', '-')}-{ptype}{size_tag}"


def main() -> int:
    ap = argparse.ArgumentParser(description="金融投教卡片 deck 渲染器")
    ap.add_argument("--spec", required=True, help="卡片规范 JSON 路径")
    ap.add_argument("--out", required=True, help="输出目录")
    ap.add_argument("--style", default=DEFAULT_STYLE, help=f"样式名（默认 {DEFAULT_STYLE}）")
    ap.add_argument(
        "--page-size", default="",
        help="模板画布尺寸 WxH，默认 1242x1656（3:4）。如需 9:16 长图可显式指定，"
             "或只给 --export-size 由脚本按导出比例自动推算画布高度。",
    )
    ap.add_argument(
        "--export-size", default="",
        help="输出 PNG 尺寸 WxH（如 1080x1440，小红书官方推荐 3:4；或 750x1334 手机全屏）。"
             "靠 device_scale_factor 缩放导出。若比例与画布不一致，画布高度会自动匹配该比例。",
    )
    args = ap.parse_args()

    # ---- 先读 spec 与样式：画布尺寸可能由 style.yaml 的 canvas 字段声明 ----
    spec_path = Path(args.spec).resolve()
    # 必须 resolve()：相对路径会让后续 file:// URL 变成非法（net::ERR_INVALID_URL），
    # 且中文/空格路径需由 Path.as_uri() 负责百分号转义
    out_dir = Path(args.out).resolve()
    if not spec_path.exists():
        sys.exit(f"[ERR] spec 不存在：{spec_path}")
    out_dir.mkdir(parents=True, exist_ok=True)
    build_dir = out_dir / "build"
    build_dir.mkdir(parents=True, exist_ok=True)

    with open(spec_path, encoding="utf-8") as f:
        spec = json.load(f)

    style_name = spec.get("style", args.style)
    style = load_style(style_name)

    global PAGE_W, PAGE_H
    # 画布优先级：--page-size > style.yaml 的 canvas > 内置默认 1242x1656
    # （handdrawn-doodle 的 canvas 为 1080x1440，其字号按该画布标定）
    canvas = style.get("canvas", "")
    size_arg = args.page_size or canvas
    if size_arg:
        try:
            PAGE_W, PAGE_H = (int(x) for x in size_arg.lower().replace("×", "x").split("x"))
        except ValueError:
            sys.exit(f"[ERR] 尺寸格式应为 WxH，如 1242x1656（收到：{size_arg}）")
        if PAGE_W <= 0 or PAGE_H <= 0:
            sys.exit("[ERR] 画布宽高必须为正整数")
        src = "--page-size" if args.page_size else "style.canvas"
        print(f"[OK] 画布尺寸 {PAGE_W}x{PAGE_H}（来源 {src}）")

    # 导出尺寸 → 缩放系数
    device_scale = 1.0
    if args.export_size:
        try:
            ew, eh = (int(x) for x in args.export_size.lower().replace("×", "x").split("x"))
        except ValueError:
            sys.exit("[ERR] --export-size 格式应为 WxH，如 1080x1440")
        if ew <= 0 or eh <= 0:
            sys.exit("[ERR] --export-size 的宽高必须为正整数")
        # 比例不一致时自动调整画布高度，保证内容不变形（例：750x1334 → 画布 1242x2209）
        new_h = round(PAGE_W * eh / ew)
        if abs(new_h - PAGE_H) > 2:
            print(f"[OK] 导出比例 {ew}:{eh} 与画布比例不一致 → 画布高度 {PAGE_H} → {new_h}（宽度 {PAGE_W} 不变）")
            PAGE_H = new_h
        device_scale = ew / PAGE_W
        print(f"[OK] 导出尺寸 {ew}x{eh}（缩放系数 {device_scale:.4f}）")

    # 实际输出尺寸 → 文件名后缀（例：_750x1334），让图片与尺寸/比例的对应关系一目了然
    out_w = round(PAGE_W * device_scale)
    out_h = round(PAGE_H * device_scale)
    size_tag = f"_{out_w}x{out_h}"
    print(f"[OK] 输出文件名标注尺寸：{size_tag.lstrip('_')}（比例 {out_w}:{out_h}）")

    pages = spec.get("pages", [])
    if not pages:
        sys.exit("[ERR] spec.pages 为空")
    n = len(pages)

    rendered = []
    for i, page in enumerate(pages, 1):
        num_str = f"{i:02d}/{n:02d}"
        html, ptype, stem = render_page(page, num_str, style, size_tag)
        build_path = build_dir / f"{stem}.html"
        build_path.write_text(html, encoding="utf-8")
        rendered.append((stem, ptype, str(build_path)))
        print(f"[OK] 渲染 {stem} ({ptype}) → {build_path.name}")

    # 浏览器渲染截图
    with sync_playwright() as p:
        # playwright 默认期望的浏览器版本可能与本地 cache 漂移，
        # 显式选择已安装的 headless-shell 路径（按版本号选最新）
        ms_pw = Path.home() / "Library" / "Caches" / "ms-playwright"  # macOS 默认 playwright 缓存（已脱敏）
        shells = sorted(ms_pw.glob("chromium_headless_shell-*/chrome-headless-shell-mac-arm64/chrome-headless-shell"))
        if not shells:
            sys.exit("[ERR] 未找到 playwright headless-shell，请运行：playwright install chromium")
        browser_path = str(shells[-1])
        browser = p.chromium.launch(
            executable_path=browser_path,
            headless=True,
            args=["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"],
        )
        try:
            ctx = browser.new_context(
                viewport={"width": PAGE_W, "height": PAGE_H},
                device_scale_factor=device_scale,
            )
            overflow_pages: list[str] = []
            for stem, ptype, html_path in rendered:
                page_obj = ctx.new_page()
                page_obj.goto(Path(html_path).resolve().as_uri())
                page_obj.wait_for_load_state("networkidle")
                # 溢出自检（肉眼代替不了）：内容超出画心会在截图时被裁切
                over = page_obj.evaluate(
                    "() => { const el = document.querySelector('.page') || document.body;"
                    " return el.scrollHeight - el.clientHeight; }"
                )
                if over > 2:
                    overflow_pages.append(f"{stem}（超出 {over}px）")
                    print(f"[WARN] 内容溢出 {over}px：{stem} → 需压缩该页字号/间距")
                png_path = out_dir / f"{stem}.png"
                page_obj.screenshot(path=str(png_path), full_page=False, type="png")
                page_obj.close()
                print(f"[OK] 截图 {stem} → {png_path.name}")
        finally:
            browser.close()

    if overflow_pages:
        print("\n[WARN] 以下页面内容溢出，发布前必须修正：")
        for s in overflow_pages:
            print(f"  - {s}")
    else:
        print("\n[OK] 全部页面无溢出")
    print(f"\n[DONE] 共 {n} 页已渲染到：{out_dir}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
