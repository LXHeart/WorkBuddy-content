#!/usr/bin/env python3
"""去标的化专项扫描（R7 配套工具）

适用场景：产业链梳理 / 公司梳理类选题。
这类素材源（用户贴样、Excel 名单、研报摘录）天然满篇公司名，
而公司名无法穷举、进不了静态词库——所以用"外部名单 + 目录级扫描"来做门禁。

两件事：
  1. ticker 命中：对外物料里出现了名单中的公司名 → block
  2. 标的评价用语命中（复用 redline-lexicon.yaml 的「标的评价用语」）→ block

用法：
  # 从原始素材里抽名单
  python3 check_tickers.py --tickers "波长光电,永新光学,茂莱光学"

  # 或从文件读（每行一个，# 开头为注释）
  python3 check_tickers.py --tickers-file tickers.txt --scan out/cards out/spec.json

  # 只扫评价用语（不传名单）
  python3 check_tickers.py --scan out/

退出码：0=全过；1=有命中
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

import yaml

SKILL_DIR = Path(__file__).resolve().parent.parent
LEXICON_PATH = SKILL_DIR / "references" / "redline-lexicon.yaml"

SCAN_SUFFIXES = {".html", ".htm", ".json", ".md", ".txt", ".csv", ".tsv", ".yaml", ".yml", ".svg"}

# 内联的 base64 图片数据必须先从扫描文本中剥离。
# 原因（实测踩坑）：AI 插画以 base64 内联进卡片 HTML 后，base64 是随机字符流，
# 会偶然拼出公司名短串——本次「ASML」就命中了内联图片的 base64，造成严重误报。
_DATA_URI_RE = re.compile(r"data:image/[a-zA-Z0-9.+-]+;base64,[A-Za-z0-9+/=\s]+", re.S)
_LONG_B64_RE = re.compile(r"[A-Za-z0-9+/]{80,}={0,2}")


def strip_binary(text: str) -> str:
    """剥离内联二进制（base64 图片）后再做文本匹配，避免随机字符流误报。"""
    text = _DATA_URI_RE.sub("[base64-image]", text)
    return _LONG_B64_RE.sub("[base64]", text)


def load_valuation_words() -> list[str]:
    if not LEXICON_PATH.exists():
        return []
    with open(LEXICON_PATH, encoding="utf-8") as f:
        return yaml.safe_load(f).get("标的评价用语", []) or []


def collect_files(scan_paths: list[str]) -> list[Path]:
    files: list[Path] = []
    for raw in scan_paths:
        p = Path(raw)
        if p.is_dir():
            files += [f for f in sorted(p.rglob("*")) if f.is_file() and f.suffix.lower() in SCAN_SUFFIXES]
        elif p.is_file():
            files.append(p)
        else:
            print(f"[WARN] 路径不存在，跳过：{p}", file=sys.stderr)
    return files


def scan(files: list[Path], tickers: list[str], valuation: list[str]) -> list[dict]:
    hits: list[dict] = []
    for f in files:
        try:
            text = f.read_text(encoding="utf-8")
        except (UnicodeDecodeError, OSError):
            continue
        text = strip_binary(text)   # 先剥离 base64 内联图片，避免随机串误报
        for t in tickers:
            if t and t in text:
                hits.append({"file": str(f), "match": t, "kind": "ticker",
                             "severity": "block", "detail": "对外物料中出现公司名/标的名称"})
        for w in valuation:
            if w in text:
                hits.append({"file": str(f), "match": w, "kind": "valuation",
                             "severity": "block", "detail": "对具体标的的价值判断表述"})
    return hits


def main() -> int:
    ap = argparse.ArgumentParser(description="R7 去标的化专项扫描")
    ap.add_argument("--tickers", default="", help="公司名/标的名单，逗号或换行分隔")
    ap.add_argument("--tickers-file", default="", help="名单文件（每行一个，# 为注释）")
    ap.add_argument("--scan", nargs="+", required=True, help="要扫描的文件或目录（可多个）")
    ap.add_argument("--skip-valuation", action="store_true", help="只查公司名，不查评价用语")
    ap.add_argument("--json", action="store_true", help="只输出 JSON")
    args = ap.parse_args()

    tickers: list[str] = []
    if args.tickers:
        tickers += [t.strip() for t in args.tickers.replace("\n", ",").split(",") if t.strip()]
    if args.tickers_file:
        for line in Path(args.tickers_file).read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if line and not line.startswith("#"):
                tickers.append(line)
    # 去重并保持长度降序（避免短名先匹配造成的重复报告）
    tickers = sorted(dict.fromkeys(tickers), key=len, reverse=True)

    valuation = [] if args.skip_valuation else load_valuation_words()
    files = collect_files(args.scan)
    hits = scan(files, tickers, valuation)

    report = {
        "passed": not hits,
        "scanned_files": len(files),
        "tickers_checked": len(tickers),
        "valuation_words_checked": len(valuation),
        "hits": hits,
    }
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 0 if report["passed"] else 1


if __name__ == "__main__":
    sys.exit(main())
