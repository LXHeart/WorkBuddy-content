#!/usr/bin/env python3
"""文案模板路由：显式指定 > 语义自动判定 > 兜底。

用法:
    route.py --query "讲一下均线MA怎么用"
    route.py --query "梳理一下锂电池产业链" --json
    route.py --query "聊聊半导体" --fallback default
    route.py --list

模板名称一律从 registry.yaml 的 templates[].name 读取，脚本内不硬编码任何中文模板名。
"""
import argparse
import json
import re
import sys
from pathlib import Path

try:
    import yaml
except ImportError:
    sys.exit("需要 pyyaml：pip install pyyaml（项目 venv 已内置）")

REGISTRY_DEFAULT = (
    Path(__file__).resolve().parents[3] / "assets" / "note-templates" / "registry.yaml"
)
# parents: scripts -> xiaohongshu-write -> skills -> <项目根>


def load_registry(path):
    if not path.exists():
        sys.exit(f"找不到模板注册表：{path}")
    with open(path, "r", encoding="utf-8") as f:
        return yaml.safe_load(f)


def load_industry_registry(industry):
    """加载行业模板注册表（assets/industries/<industry>/templates/registry.yaml），无则返回 None。"""
    if not industry:
        return None
    path = Path(__file__).resolve().parents[3] / "assets" / "industries" / industry / "templates" / "registry.yaml"
    if not path.exists():
        return None
    return load_registry(path)


def merge_registries(common, industry):
    """合并通用模板 + 行业模板为一个路由视图。industry 为 None 时直接返回通用。"""
    if not industry:
        return common
    ce = (common.get("routing", {}).get("explicit", {}) or {})
    ie = (industry.get("routing", {}).get("explicit", {}) or {})
    cs = (common.get("routing", {}).get("semantic", {}) or {})
    is_ = (industry.get("routing", {}).get("semantic", {}) or {})
    return {
        "templates": (common.get("templates", []) or []) + (industry.get("templates", []) or []),
        "routing": {
            "explicit": {
                "enabled": True,
                "patterns": {**(ce.get("patterns", {}) or {}), **(ie.get("patterns", {}) or {})},
                "default_patterns": (ce.get("default_patterns", []) or []) + (ie.get("default_patterns", []) or []),
            },
            "semantic": {
                "enabled": True,
                "strong_weight": is_.get("strong_weight", cs.get("strong_weight", 3)),
                "weak_weight": is_.get("weak_weight", cs.get("weak_weight", 1)),
                "min_score": is_.get("min_score", cs.get("min_score", 2)),
                "margin": is_.get("margin", cs.get("margin", 2)),
                "keywords": {**(cs.get("keywords", {}) or {}), **(is_.get("keywords", {}) or {})},
            },
            "fallback": industry.get("routing", {}).get("fallback", {}) or common.get("routing", {}).get("fallback", {}),
        },
        "output": industry.get("output", {}) or common.get("output", {}),
    }


def name_of(registry, tid):
    """模板显示名的唯一来源。"""
    for t in registry.get("templates", []):
        if t["id"] == tid:
            return t["name"]
    sys.exit(f"registry.yaml 中未定义模板 id：{tid}")


def match_explicit(registry, query):
    """返回 (命中模板id列表, 是否命中默认模板指令)。"""
    routing = registry.get("routing", {})
    patterns = routing.get("explicit", {}).get("patterns", {}) or {}
    default_patterns = routing.get("explicit", {}).get("default_patterns", []) or []

    hits = []
    for tid, pats in patterns.items():
        for p in pats:
            if re.search(p, query):
                hits.append(tid)
                break
    hits = sorted(set(hits))

    want_default = any(re.search(p, query) for p in default_patterns)
    return hits, want_default


def score_semantic(registry, query):
    """双向打分。长词优先并消耗，避免 MA/MACD、上中下游/上游 重复计分。"""
    cfg = registry.get("routing", {}).get("semantic", {}) or {}
    strong_w = cfg.get("strong_weight", 3)
    weak_w = cfg.get("weak_weight", 1)
    keywords = cfg.get("keywords", {}) or {}

    scores, hits = {}, {}
    for tid, groups in keywords.items():
        remain = query
        s, h = 0, []
        # 按词长降序，长词先匹配并从 query 中消耗
        for level, weight in (("strong", strong_w), ("weak", weak_w)):
            words = sorted(groups.get(level, []) or [], key=len, reverse=True)
            for w in words:
                if w and w.lower() in remain.lower():
                    s += weight
                    h.append(w)
                    remain = remain.lower().replace(w.lower(), "", 1)
        scores[tid] = s
        hits[tid] = h
    return scores, hits


def confidence_of(decision, top_score):
    if decision == "explicit":
        return "strong"
    if decision == "semantic":
        if top_score >= 6:
            return "strong"
        if top_score >= 3:
            return "medium"
    return "weak"


def route(registry, query, fallback_override=None):
    fallback_cfg = registry.get("routing", {}).get("fallback", {}) or {}
    policy = fallback_override or fallback_cfg.get("policy", "confirm")
    default_tid = fallback_cfg.get("default_template")
    min_score = (registry.get("routing", {}).get("semantic", {}) or {}).get("min_score", 2)
    margin = (registry.get("routing", {}).get("semantic", {}) or {}).get("margin", 2)

    out = {
        "template_id": None,
        "template_name": None,
        "decision": None,
        "confidence": None,
        "scores": {},
        "hits": {},
        "need_confirm": False,
        "banner": None,
        "ask_text": None,
        "note": None,
        "reason": None,
    }

    # ① 显式指定
    explicit_hits, want_default = match_explicit(registry, query)

    if explicit_hits and want_default:
        # 用户既点名又说「默认/直接生成」→ 以点名为准
        want_default = False

    if len(explicit_hits) == 1:
        tid = explicit_hits[0]
        out.update(
            template_id=tid,
            template_name=name_of(registry, tid),
            decision="explicit",
            confidence="strong",
            need_confirm=False,
            reason="用户在请求中明确指定了模板",
        )
    elif len(explicit_hits) > 1:
        names = [name_of(registry, t) for t in explicit_hits]
        out.update(
            decision="fallback",
            confidence="weak",
            template_id=default_tid,
            template_name=name_of(registry, default_tid),
            reason=f"同一请求中同时点名了两个模板（{' / '.join(names)}），判定冲突",
        )
    elif want_default:
        out.update(
            template_id=default_tid,
            template_name=name_of(registry, default_tid),
            decision="fallback",
            confidence="weak",
            reason="用户指示使用默认模板",
        )
    else:
        # ② 语义自动判定
        scores, hits = score_semantic(registry, query)
        out["scores"], out["hits"] = scores, hits
        ranked = sorted(scores.items(), key=lambda kv: kv[1], reverse=True)
        top_tid, top_score = ranked[0]
        second_score = ranked[1][1] if len(ranked) > 1 else 0

        if top_score >= min_score and (top_score - second_score) >= margin:
            out.update(
                template_id=top_tid,
                template_name=name_of(registry, top_tid),
                decision="semantic",
                confidence=confidence_of("semantic", top_score),
                need_confirm=False,
                reason=f"语义自动判定（得分 {top_score} vs {second_score}）",
            )
        else:
            if top_score < min_score:
                reason = "未命中任何模板的语义信号"
            else:
                reason = f"两套模板均适用，语义模糊（得分 {top_score} vs {second_score}，分差小于 {margin}）"
            out.update(
                decision="fallback",
                confidence="weak",
                template_id=top_tid if top_score > 0 else default_tid,
                template_name=name_of(registry, top_tid if top_score > 0 else default_tid),
                reason=reason,
            )

    # ③ 兜底处理
    if out["decision"] == "fallback":
        if policy == "confirm":
            out["need_confirm"] = True
            tmpl = fallback_cfg.get("ask_template", "")
            names = [name_of(registry, t["id"]) for t in registry.get("templates", [])]
            out["ask_text"] = tmpl.format(
                topic=_short_topic(query), a=names[0] if names else "", b=names[1] if len(names) > 1 else ""
            )
        else:
            out["template_id"] = default_tid
            out["template_name"] = name_of(registry, default_tid)
            out["note"] = fallback_cfg.get("default_note", "")

    # 横幅格式的唯一来源也是 registry，缺失时报错而不是回退到硬编码字符串，
    # 避免配置与文案出现两份格式定义
    fmt = (registry.get("output", {}) or {}).get("banner_format")
    if not fmt:
        sys.exit("registry.yaml 缺少 output.banner_format（输出横幅格式的唯一来源）")
    out["banner"] = fmt.format(name=out["template_name"])
    return out


def _short_topic(query, limit=18):
    q = re.sub(r"[\s]+", " ", query).strip()
    return q[:limit] + ("…" if len(q) > limit else "")


def main():
    ap = argparse.ArgumentParser(description="文案模板路由")
    ap.add_argument("--query", help="用户请求原文")
    ap.add_argument("--query-file", help="从文件读取请求原文")
    ap.add_argument("--fallback", choices=["confirm", "default"], default=None,
                    help="兜底策略，默认取 registry.yaml 的 routing.fallback.policy")
    ap.add_argument("--registry", default=str(REGISTRY_DEFAULT), help="registry.yaml 路径")
    ap.add_argument("--industry", default=None, help="行业 ID（合并加载 assets/industries/<industry>/templates/registry.yaml）")
    ap.add_argument("--json", action="store_true", help="输出 JSON")
    ap.add_argument("--list", action="store_true", help="列出已注册模板")
    args = ap.parse_args()

    common = load_registry(Path(args.registry).expanduser().resolve())
    industry_reg = load_industry_registry(args.industry)
    registry = merge_registries(common, industry_reg)

    if args.list:
        for t in registry.get("templates", []):
            print(f"{t['id']:<16}{t['name']:<10}{t.get('status',''):<8}{t.get('one_line','')}")
        return

    query = args.query
    if args.query_file:
        query = Path(args.query_file).read_text(encoding="utf-8")
    if not query:
        ap.error("需要 --query 或 --query-file")

    r = route(registry, query, args.fallback)

    if args.json:
        print(json.dumps(r, ensure_ascii=False, indent=2))
        return

    print(f"模板ID      : {r['template_id']}")
    print(f"模板名称    : {r['template_name']}")
    print(f"判定方式    : {r['decision']}")
    print(f"置信度      : {r['confidence']}")
    print(f"判定依据    : {r['reason']}")
    if r["scores"]:
        parts = " / ".join(f"{name_of(registry, k)}={v}" for k, v in r["scores"].items())
        print(f"语义得分    : {parts}")
    for tid, hs in (r["hits"] or {}).items():
        if hs:
            print(f"命中词({name_of(registry, tid)}) : {', '.join(hs)}")
    print(f"需确认      : {'是' if r['need_confirm'] else '否'}")
    if r["ask_text"]:
        print(f"确认话术    : {r['ask_text']}")
    if r["note"]:
        print(f"兜底注明    : {r['note']}")
    print(f"输出横幅    : {r['banner']}")


if __name__ == "__main__":
    main()
