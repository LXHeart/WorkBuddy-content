#!/usr/bin/env python3
"""导出 ZCode 会话消息为可读时间线文稿,供技能复盘分析。只读数据库。"""
import json
import sqlite3
import sys
from pathlib import Path

DB = "/Users/LXH/.zcode/cli/db/db.sqlite"
OUT_DIR = Path(__file__).parent

SESSIONS = {
    "sess_64e744fd-45d2-4476-b849-3dc5bee34d1e": "y2-defect13",
    "sess_1052c67a-64be-4534-9efd-86f84ac7181c": "y2-fix-findings",
    "sess_2c91294e-0860-4f58-a96a-3c63ee8c6c34": "cchelper-dev",
}


def clip(s, n):
    s = s or ""
    s = " ".join(s.split())
    return s if len(s) <= n else s[:n] + f"…[+{len(s)-n} chars]"


def render_content_block(b, lines):
    t = b.get("type")
    if t == "text":
        lines.append("  [text] " + clip(b.get("text", ""), 2500))
    elif t == "thinking":
        pass  # 思考内容不导出,聚焦可见行为
    elif t == "tool_use":
        name = b.get("name", "?")
        inp = b.get("input", {}) or {}
        if name == "Agent":
            lines.append(f"  [tool_use:Agent subagent_type={inp.get('subagent_type')}] prompt=" + clip(inp.get("prompt", ""), 2000))
        elif name == "Skill":
            lines.append(f"  [tool_use:Skill] {inp.get('skill')} args=" + clip(str(inp.get("args", "")), 300))
        elif name == "Bash":
            lines.append(f"  [tool_use:Bash] desc={inp.get('description','')} cmd=" + clip(inp.get("command", ""), 300))
        elif name in ("Read", "Write", "Edit"):
            lines.append(f"  [tool_use:{name}] {inp.get('file_path','')}" + (" content=" + clip(inp.get("content", ""), 800) if name == "Write" else ""))
        elif name == "TodoWrite":
            todos = inp.get("todos", [])
            brief = "; ".join(f"{t2.get('status','?')[:4]}:{clip(t2.get('content',''),60)}" for t2 in todos)
            lines.append("  [tool_use:TodoWrite] " + clip(brief, 1500))
        else:
            lines.append(f"  [tool_use:{name}] " + clip(json.dumps(inp, ensure_ascii=False), 500))
    elif t == "tool_result":
        c = b.get("content")
        txt = ""
        if isinstance(c, str):
            txt = c
        elif isinstance(c, list):
            txt = " ".join(x.get("text", "") for x in c if isinstance(x, dict) and x.get("type") == "text")
        lines.append("  [tool_result] " + clip(txt, 600))


def main():
    conn = sqlite3.connect(f"file:{DB}?mode=ro", uri=True)
    for sid, short in SESSIONS.items():
        rows = conn.execute(
            "SELECT m.sequence, m.data, m.time_created, p.data FROM message m "
            "LEFT JOIN part p ON p.message_id = m.id AND p.session_id = m.session_id "
            "WHERE m.session_id=? ORDER BY m.sequence, p.sequence, p.time_created, p.id",
            (sid,),
        ).fetchall()
        out = [f"# 会话 {sid} ({short})\n"]
        cur_seq = None
        cur = None
        msg_count = 0
        for seq, mdata, tms, pdata in rows:
            if seq != cur_seq:
                if cur and (cur["lines"] or cur["extra"]):
                    out.append(f"\n## #{cur_seq} [{cur['ts']} {cur['role']}]{cur['extra']}")
                    out.extend(cur["lines"])
                    msg_count += 1
                try:
                    d = json.loads(mdata)
                except Exception:
                    d = {}
                meta = d.get("metadata") or {}
                extra = ""
                rm = meta.get("runtimeMessage") or {}
                if rm.get("source") == "environment":
                    env = rm.get("environment", {})
                    if env.get("full"):
                        extra = " (env-full:" + clip(json.dumps(env.get("snapshot", {}), ensure_ascii=False), 200) + ")"
                    else:
                        extra = " (env-delta)"
                elif rm.get("source") == "system-reminder":
                    extra = " (system-reminder)"
                ts = ""
                if tms:
                    from datetime import datetime, timezone
                    ts = datetime.fromtimestamp(tms / 1000, tz=timezone.utc).astimezone().strftime("%m-%d %H:%M")
                cur = {"role": d.get("role", "?"), "lines": [], "extra": extra, "ts": ts}
                cur_seq = seq
            if pdata is None:
                continue
            try:
                b = json.loads(pdata)
            except Exception:
                cur["lines"].append("  <part 解析失败>")
                continue
            role = cur["role"]
            if b.get("type") == "text":
                if role == "user":
                    cur["lines"].append("  [user_text 全文] " + b.get("text", ""))
                else:
                    cur["lines"].append("  [text] " + clip(b.get("text", ""), 2500))
            else:
                render_content_block(b, cur["lines"])
        if cur and (cur["lines"] or cur["extra"]):
            out.append(f"\n## #{cur_seq} [{cur['ts']} {cur['role']}]{cur['extra']}")
            out.extend(cur["lines"])
            msg_count += 1
        path = OUT_DIR / f"timeline-{short}.md"
        path.write_text("\n".join(out), encoding="utf-8")
        print(f"{short}: {msg_count} msgs -> {path.name} ({path.stat().st_size//1024}KB)")


if __name__ == "__main__":
    main()
