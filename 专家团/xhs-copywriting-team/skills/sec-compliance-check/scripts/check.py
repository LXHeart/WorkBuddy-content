#!/usr/bin/env python3
"""证券合规红线检查器（sec-compliance-check）

输入：标题 / 正文 / 话题标签 / 封面文字
输出：JSON 报告 + 安全版本（如有问题被替换）
"""
from __future__ import annotations
import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any

import yaml

SKILL_DIR = Path(__file__).resolve().parent.parent
LEXICON_PATH = SKILL_DIR / "references" / "redline-lexicon.yaml"


def load_lexicon() -> dict[str, Any]:
    if not LEXICON_PATH.exists():
        sys.exit(f"[ERR] 词库不存在：{LEXICON_PATH}")
    with open(LEXICON_PATH, encoding="utf-8") as f:
        return yaml.safe_load(f)


def load_industry_compliance(industry: str) -> dict[str, Any]:
    """加载行业合规包（assets/industries/<industry>/compliance.yaml）。

    通用层（R5 广告法绝对化用语 + 平台违禁词）所有行业都查；
    行业专属规则（如证券 R1/R2/R3/R4/R6/R7）由各行业合规包的 rules 声明，按需分派。
    行业合规包不存在时返回空 dict（仅查通用层）。
    """
    project_root = SKILL_DIR.parent.parent  # 项目根（skills/sec-compliance-check 的上两级）
    path = project_root / "assets" / "industries" / industry / "compliance.yaml"
    if not path.exists():
        return {}
    with open(path, encoding="utf-8") as f:
        return yaml.safe_load(f) or {}


def check_R1_recommend(text: str, lexicon: dict) -> list[dict]:
    """荐股识别：代码+买卖动词共现 / 目标价 / 点位预测"""
    violations = []
    code_pat = re.compile(lexicon["荐股_代码正则"])
    verbs = lexicon["荐股_买卖动词"]
    target_pat = re.compile(lexicon["荐股_目标价正则"])
    point_pat = re.compile(lexicon["荐股_点位预测正则"])

    # 目标价/点位预测独立命中
    for m in target_pat.finditer(text):
        violations.append({
            "rule": "R1",
            "type": "目标价",
            "match": m.group(0),
            "severity": "block",
        })
    for m in point_pat.finditer(text):
        violations.append({
            "rule": "R1",
            "type": "点位预测",
            "match": m.group(0),
            "severity": "block",
        })

    # 代码+买卖动词同句共现
    sentences = re.split(r"[。！？!?\n]", text)
    for sent in sentences:
        if not sent.strip():
            continue
        if code_pat.search(sent) and any(v in sent for v in verbs):
            violations.append({
                "rule": "R1",
                "type": "代码+买卖动词",
                "match": sent.strip()[:50],
                "severity": "block",
            })
    return violations


def check_R2_profit_promise(text: str, lexicon: dict) -> list[dict]:
    violations = []
    for word in lexicon["收益承诺词"]:
        if word in text:
            violations.append({
                "rule": "R2",
                "type": "收益承诺词",
                "match": word,
                "severity": "block",
            })
    return violations


def check_R3_risk_disclaimer(text: str, lexicon: dict) -> tuple[list[dict], bool]:
    """风险提示完整性：4 个短语都要出现（不要求连在一起）"""
    required_pattern = lexicon["固定风险提示_正则"]
    # 用 | 分隔的多短语正则需要全部命中
    required_phrases = [
        "本内容为投资者教育科普",
        "不构成投资建议",
        "投资有风险",
        "入市需谨慎",
    ]
    violations = []
    present_all = all(p in text for p in required_phrases)
    if not present_all:
        missing = [p for p in required_phrases if p not in text]
        violations.append({
            "rule": "R3",
            "type": "风险提示不完整",
            "match": f"缺少: {', '.join(missing)}",
            "severity": "block",
        })
    return violations, present_all


def check_R4_drainage(text: str, lexicon: dict) -> list[dict]:
    violations = []
    for word in lexicon["引流违禁词"]:
        if word in text:
            violations.append({
                "rule": "R4",
                "type": "引流违禁话术",
                "match": word,
                "severity": "block",
            })
    return violations


def check_R5_platform_words(text: str, lexicon: dict) -> list[dict]:
    """平台违禁词（本地词库）：block=广告法绝对化用语（阻断）；warn=导流/敏感软词（警告不改判）"""
    violations = []
    for word in lexicon.get("平台违禁词_block", []):
        if word in text:
            violations.append({
                "rule": "R5",
                "type": "平台违禁词（绝对化用语）",
                "match": word,
                "severity": "block",
            })
    for word in lexicon.get("平台违禁词_warn", []):
        if word in text:
            violations.append({
                "rule": "R5",
                "type": "平台敏感词（限流风险）",
                "match": word,
                "severity": "warn",
            })
    return violations


def check_R6_teaching_context(text: str, lexicon: dict) -> list[dict]:
    """R6 教学语境判定（v1.2）

    技术分析术语（金叉/死叉/支撑位/压力位…）本身是投教标准内容，裸出现不阻断。
    仅在以下两种情况判为实质投顾并阻断：
      a) 教学术语 + 个股指向词 同句共现（如「这只票出现金叉可以买入」）
      b) 教学术语 + 个股代码 同句共现（如「600519 走出金叉」）
    带具体点位数字的情况由 R1 点位预测正则负责，此处不重复报。
    """
    violations = []
    terms = lexicon.get("教学术语白名单", [])
    pointers = lexicon.get("个股指向词", [])
    code_pat = re.compile(lexicon["荐股_代码正则"])
    if not terms:
        return violations

    sentences = re.split(r"[。！？!?\n；;]", text)
    for sent in sentences:
        s = sent.strip()
        if not s:
            continue
        hit_terms = [t for t in terms if t in s]
        if not hit_terms:
            continue
        # a) 个股指向词共现
        hit_pointers = [p for p in pointers if p in s]
        if hit_pointers:
            violations.append({
                "rule": "R6",
                "type": "教学术语+个股指向（实质投顾）",
                "match": f"{'/'.join(hit_terms[:2])} × {'/'.join(hit_pointers[:2])} :: {s[:40]}",
                "severity": "block",
            })
            continue
        # b) 个股代码共现
        if code_pat.search(s):
            violations.append({
                "rule": "R6",
                "type": "教学术语+个股代码（实质投顾）",
                "match": f"{'/'.join(hit_terms[:2])} :: {s[:40]}",
                "severity": "block",
            })
    return violations


def check_R7_valuation(text: str, lexicon: dict) -> list[dict]:
    """R7 标的评价用语（v1.3）

    产业链/公司梳理类素材常见的"龙头/领军企业/单项冠军/全球前六/国内领先"等表述，
    在广告法层面未必违规，但在投教场景下是对具体标的的定性价值判断，
    极易被读作推荐 → 一律阻断，要求改写为行业整体口径。
    """
    violations = []
    for word in lexicon.get("标的评价用语", []):
        if word in text:
            violations.append({
                "rule": "R7",
                "type": "标的评价用语（对具体标的的价值判断）",
                "match": word,
                "severity": "block",
                "suggestion": "改写为行业整体口径，如「某公司是国内领先的XX」→「XX 环节国内已有多家厂商具备规模化供货能力」",
            })
    return violations


def check_all(title: str, body: str, tags: str, cover_text: str, industry: str = "securities") -> dict:
    lexicon = load_lexicon()
    industry_cfg = load_industry_compliance(industry)
    active_rules = {r.get("id") for r in industry_cfg.get("rules", [])}
    all_text = "\n".join([title or "", body or "", tags or "", cover_text or ""])

    violations = []
    risk_present = False
    # 通用层 R5：广告法绝对化用语 + 平台违禁词（所有行业都查）
    violations += check_R5_platform_words(all_text, lexicon)
    # 行业专属规则（按行业合规包 rules 声明分派）
    if "R1" in active_rules:
        violations += check_R1_recommend(all_text, lexicon)
    if "R2" in active_rules:
        violations += check_R2_profit_promise(all_text, lexicon)
    if "R3" in active_rules:
        r3_v, risk_present = check_R3_risk_disclaimer(all_text, lexicon)
        violations += r3_v
    if "R4" in active_rules:
        violations += check_R4_drainage(all_text, lexicon)
    if "R6" in active_rules:
        violations += check_R6_teaching_context(all_text, lexicon)
    if "R7" in active_rules:
        violations += check_R7_valuation(all_text, lexicon)

    # passed 只看 block 级；warn 级报告但不改判
    has_block = any(v["severity"] == "block" for v in violations)

    return {
        "passed": not has_block,
        "violations": violations,
        "warnings": [v for v in violations if v["severity"] == "warn"],
        "risk_disclaimer_present": risk_present,
        "lexicon_version": lexicon["version"],
        "lexicon_updated": lexicon["updated"],
        "industry": industry,
        "active_rules": sorted(active_rules | {"R5"}),
        "fields_checked": {
            "title": bool(title),
            "body": bool(body),
            "tags": bool(tags),
            "cover_text": bool(cover_text),
        },
    }


def main() -> int:
    ap = argparse.ArgumentParser(description="行业内容合规红线检查（通用层 + 行业规则包）")
    ap.add_argument("--title", default="", help="笔记标题")
    ap.add_argument("--body", default="", help="笔记正文")
    ap.add_argument("--tags", default="", help="话题标签（空格分隔）")
    ap.add_argument("--cover-text", default="", help="封面文字")
    ap.add_argument("--industry", default="securities", help="行业 ID（对应 assets/industries/<industry>/，默认 securities）")
    ap.add_argument("--json", action="store_true", help="只输出 JSON 报告")
    args = ap.parse_args()

    report = check_all(args.title, args.body, args.tags, args.cover_text, args.industry)
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 0 if report["passed"] else 1


if __name__ == "__main__":
    sys.exit(main())
