#!/usr/bin/env python3
"""汇总三个会话的子 agent metadata 为统计表。只读。"""
import json
from datetime import datetime, timezone
from pathlib import Path

AGENTS_ROOT = Path("/Users/LXH/.zcode/cli/agents")
SESSIONS = {
    "sess_64e744fd-45d2-4476-b849-3dc5bee34d1e": "y2-defect13",
    "sess_1052c67a-64be-4534-9efd-86f84ac7181c": "y2-fix-findings",
    "sess_2c91294e-0860-4f58-a96a-3c63ee8c6c34": "cchelper-dev",
}
OUT_DIR = Path(__file__).parent


def parse_ts(s):
    try:
        return datetime.fromisoformat(s.replace("Z", "+00:00"))
    except Exception:
        return None


rows = []
for sid, short in SESSIONS.items():
    d = AGENTS_ROOT / sid
    for adir in sorted(d.iterdir()):
        mf = adir / "metadata.json"
        if not mf.exists():
            continue
        try:
            m = json.loads(mf.read_text())
        except Exception:
            rows.append({"session": short, "agent": adir.name, "profile": "?", "error": "parse-fail"})
            continue
        model = (m.get("profileSnapshot") or {}).get("modelSelection") or {}
        rec = {
            "session": short,
            "agent": adir.name[-12:],
            "profile": (m.get("profileId") or "?").replace("fused-mp-dev-", ""),
            "desc": m.get("description", "")[:80],
            "status": m.get("status"),
            "created": m.get("createdAt", "")[:19],
            "dur_min": None,
            "prompt_chars": len(m.get("prompt") or ""),
            "model": f"{model.get('providerId','?')}/{model.get('modelId','?')}",
        }
        keys = {k: m.get(k) for k in m.keys() if "oken" in k.lower() or "usage" in k.lower()}
        rec["usage_keys"] = json.dumps(keys, ensure_ascii=False)[:200]
        tt = m.get("totalTokens")
        rec["total_tokens"] = tt if isinstance(tt, (int, float)) else None
        st = m.get("status")
        if isinstance(st, dict):
            rec["status"] = st.get("state") or json.dumps(st, ensure_ascii=False)[:60]
            rec["error"] = (st.get("error") or "")[:200]
        c, u = parse_ts(m.get("createdAt", "")), parse_ts(m.get("updatedAt", ""))
        if c and u:
            rec["dur_min"] = round((u - c).total_seconds() / 60, 1)
        rows.append(rec)

# 输出 markdown 表
lines = ["| session | agent | profile | status | created | dur(min) | tokens(M) | prompt_chars | model | desc |", "|---|---|---|---|---|---|---|---|---|---|"]
for r in rows:
    tt = r.get("total_tokens")
    ttm = f"{tt/1e6:.1f}" if isinstance(tt, (int, float)) else ""
    lines.append(
        f"| {r['session']} | {r['agent']} | {r.get('profile','')} | {r.get('status','')} | {r.get('created','')} | "
        f"{r.get('dur_min','')} | {ttm} | {r.get('prompt_chars','')} | {r.get('model','')} | {r.get('desc','')[:60]} |"
    )
(OUT_DIR / "agents-stats.md").write_text("\n".join(lines), encoding="utf-8")

# 会话级汇总
agg = {}
for r in rows:
    s = agg.setdefault(r["session"], {"n": 0, "failed": 0, "durs": [], "profiles": {}, "tokens": 0})
    s["n"] += 1
    if r.get("status") != "completed":
        s["failed"] += 1
    if r.get("dur_min") is not None:
        s["durs"].append(r["dur_min"])
    if isinstance(r.get("total_tokens"), (int, float)):
        s["tokens"] += r["total_tokens"]
    p = r.get("profile", "?")
    s["profiles"][p] = s["profiles"].get(p, 0) + 1
print(json.dumps({k: {"n": v["n"], "not_completed": v["failed"],
                      "dur_min_sum": round(sum(v["durs"]), 1), "dur_min_max": max(v["durs"]) if v["durs"] else 0,
                      "tokens_M": round(v["tokens"] / 1e6, 1), "profiles": v["profiles"]} for k, v in agg.items()}, ensure_ascii=False, indent=1))
