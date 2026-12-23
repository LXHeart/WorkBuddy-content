#!/usr/bin/env python3
"""fused-team-console 席位降级链记账器。

只做三件事:校验并写入降级链(--set-chain)、按链推进降级(--next)、恢复主模型
(--restore);以及配套的 config 备份与 degrade-log.jsonl 留痕。
- 不跑安装管线(team_package / build_package / install_zcode 由会话按协议另跑);
- 不创建/切换会话(新会话承接由主理人按第七节协议执行);
- 写入只动三份 package-config.json(mp 三团/安卓团/wx 团)的席位级非渲染键
  (fallbackChain/fallbackState)与 zcode_frontmatter 的 model/thoughtLevel,
  均通过 temp+原子替换落盘;
- 链内语义:主模型=zcode_frontmatter.model;fallbackChain 为有序备用(最多 2 项);
  fallbackState.activeIndex 指向当前激活的备用下标;链尽返回 exhausted(退出码 3),
  不写任何变更。
- 档位语义:--next 时备用未指定 thoughtLevel=沿用当前档(只切模型不动档);
  --restore 按 primary 原样回写——primary 有 thoughtLevel 则写、无则显式删除该键
  (消除降级带入的档位残留)。

用法:
  python3 fallback_ops.py --seat X --set-chain '[{"model":"prov/m","thoughtLevel":"max"},...]'
  python3 fallback_ops.py --seat X --next [--reason "429 quota ..."]      # dry-run
  python3 fallback_ops.py --seat X --next --apply [--reason "..."]       # 落盘+留痕
  python3 fallback_ops.py --seat X --restore [--apply]

席位名兼容短名/键名/agent 名(如 req-analyst / mp-req-analyst /
fused-mp-req-analyst / android-qa / fused-android-qa /
wx-miniprogram-dev-qa / fused-wx-miniprogram-dev-qa)。
"""

import argparse
import datetime
import json
import os
import sys

MAX_CHAIN = 2
HISTORY_DIR_NAME = "history"
DEGRADE_LOG_NAME = "degrade-log.jsonl"
HOME_CONSOLE_HISTORY = "~/claude/WorkBuddy-content/融合/fused-team-console/history"


class PackageConfigEnvError(Exception):
    """env 已设置但指向的路径不存在(报错退出,不再静默回退真源默认值)。"""


def find_package_config(explicit):
    if explicit:
        return explicit
    env = os.environ.get("FUSED_TEAM_PACKAGE_CONFIG")
    if env:
        if not os.path.exists(env):
            raise PackageConfigEnvError(
                "FUSED_TEAM_PACKAGE_CONFIG 已设置但路径不存在:%s(不回退默认值)" % env)
        return env
    here = os.path.dirname(os.path.abspath(__file__))
    cand = os.path.normpath(
        os.path.join(here, "..", "..", "fused-mp-tooling", "package-config.json"))
    if os.path.exists(cand):
        return cand
    home = os.path.expanduser(
        "~/claude/WorkBuddy-content/融合/fused-mp-tooling/package-config.json")
    if os.path.exists(home):
        return home
    return None


def find_android_package_config(explicit):
    if explicit:
        return explicit
    env = os.environ.get("FUSED_ANDROID_PACKAGE_CONFIG")
    if env:
        if not os.path.exists(env):
            raise PackageConfigEnvError(
                "FUSED_ANDROID_PACKAGE_CONFIG 已设置但路径不存在:%s(不回退默认值)" % env)
        return env
    here = os.path.dirname(os.path.abspath(__file__))
    cand = os.path.normpath(
        os.path.join(here, "..", "..", "fused-android-team", "package-config.json"))
    if os.path.exists(cand):
        return cand
    home = os.path.expanduser(
        "~/claude/WorkBuddy-content/融合/fused-android-team/package-config.json")
    if os.path.exists(home):
        return home
    return None


def find_wx_package_config(explicit):
    if explicit:
        return explicit
    env = os.environ.get("FUSED_WX_PACKAGE_CONFIG")
    if env:
        if not os.path.exists(env):
            raise PackageConfigEnvError(
                "FUSED_WX_PACKAGE_CONFIG 已设置但路径不存在:%s(不回退默认值)" % env)
        return env
    here = os.path.dirname(os.path.abspath(__file__))
    cand = os.path.normpath(
        os.path.join(here, "..", "..", "fused-wx-miniprogram-team", "package-config.json"))
    if os.path.exists(cand):
        return cand
    home = os.path.expanduser(
        "~/claude/WorkBuddy-content/融合/fused-wx-miniprogram-team/package-config.json")
    if os.path.exists(home):
        return home
    return None


def load_json(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def save_json_atomic(path, data):
    text = json.dumps(data, ensure_ascii=False, indent=2) + "\n"
    tmp = path + ".tmp-fallback-ops"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write(text)
    os.replace(tmp, path)


def now_iso():
    return datetime.datetime.now().isoformat(timespec="seconds")


def resolve_seat(name, mp_cfg, android_cfg, wx_cfg=None):
    """把任意席位名形态解析为 (team, key, 所在 config dict 的席位对象)。

    mp 团容器=teams.{req,dev,test}.agents;安卓团容器=roles[](按 id);
    wx 团容器=members[](按 id,id 自带 fused- 前缀,前缀归一后补 fused- 回配)。"""
    n = name
    if n.startswith("zcode-"):
        n = n[len("zcode-"):]
    if n.startswith("fused-"):
        n = n[len("fused-"):]
    candidates_mp = {n}
    if not n.startswith("mp-"):
        candidates_mp.add("mp-" + n)
    for team in ("req", "dev", "test"):
        for key, seat in (mp_cfg.get("teams", {}).get(team, {}).get("agents") or {}).items():
            if key in candidates_mp:
                return team, key, seat
    for role in android_cfg.get("roles", []) if android_cfg else []:
        if role.get("id") == n:
            return "android", role.get("id"), role
    candidates_wx = {n, "fused-" + n}
    for member in wx_cfg.get("members", []) if wx_cfg else []:
        if member.get("id") in candidates_wx:
            return "wx", member.get("id"), member
    return None, None, None


def history_dir():
    """留痕目录解析链:env FUSED_TEAM_CONSOLE_HISTORY → 真源家目录
    ~/claude/WorkBuddy-content/融合/fused-team-console/history(其父目录存在时优先,
    保证插件形态下留痕仍落真源)→ 脚本相对兜底。"""
    env = os.environ.get("FUSED_TEAM_CONSOLE_HISTORY")
    if env:
        return env
    home = os.path.expanduser(HOME_CONSOLE_HISTORY)
    if os.path.isdir(os.path.dirname(home)):
        return home
    here = os.path.dirname(os.path.abspath(__file__))
    return os.path.normpath(os.path.join(here, "..", HISTORY_DIR_NAME))


def backup_config(path, stamp, op):
    """写前备份到 history/<stamp>-<op>-fallback-ops/(op∈set-chain/degrade/restore),
    同秒同 op 冲突追加 -2/-3 序号,每个操作独立目录互不覆盖。
    返回备份路径(None=备份失败但不阻断)。"""
    if not path or not os.path.exists(path):
        return None
    hdir = history_dir()
    bdir = os.path.join(hdir, "%s-%s-fallback-ops" % (stamp, op))
    seq = 2
    while os.path.exists(bdir):
        bdir = os.path.join(hdir, "%s-%s-fallback-ops-%d" % (stamp, op, seq))
        seq += 1
    os.makedirs(bdir, exist_ok=True)
    bpath = os.path.join(bdir, os.path.basename(path))
    with open(path, "rb") as src, open(bpath, "wb") as dst:
        dst.write(src.read())
    return bpath


def append_log(record):
    os.makedirs(history_dir(), exist_ok=True)
    with open(os.path.join(history_dir(), DEGRADE_LOG_NAME), "a", encoding="utf-8") as f:
        f.write(json.dumps(record, ensure_ascii=False) + "\n")


def validate_chain(chain, current_model):
    """校验降级链:列表 ≤ MAX_CHAIN 项,每项 {model(必含 /), thoughtLevel?},
    模型互不重复且不等于当前主模型。返回 (规范后的链 或 None, 错误消息)。"""
    if not isinstance(chain, list) or not all(isinstance(i, dict) for i in chain):
        return None, "链必须是对象数组"
    if len(chain) > MAX_CHAIN:
        return None, "备用模型最多 %d 个(收到 %d 个)" % (MAX_CHAIN, len(chain))
    seen = []
    for item in chain:
        model = item.get("model")
        if not isinstance(model, str) or "/" not in model or len(model.split("/")) < 2:
            return None, "备用模型须为 provider/model 限定名:%r" % (model,)
        tl = item.get("thoughtLevel")
        if tl is not None and not isinstance(tl, str):
            return None, "thoughtLevel 须为字符串:%r" % (tl,)
        if model in seen:
            return None, "链内模型重复:%s" % model
        if current_model and model == current_model:
            return None, "备用模型不得等于当前主模型:%s" % model
        seen.append(model)
    normalized = [
        {"model": i["model"], **({"thoughtLevel": i["thoughtLevel"]} if i.get("thoughtLevel") else {})}
        for i in chain
    ]
    return normalized, None


def fm_pair(seat):
    zfm = seat.setdefault("zcode_frontmatter", {})
    return zfm.get("model"), zfm.get("thoughtLevel")


def out(payload, code=0):
    print(json.dumps(payload, ensure_ascii=False, indent=2))
    return code


def main():
    home = os.path.expanduser("~")
    ap = argparse.ArgumentParser(description="fused-team-console 席位降级链记账器(只改配置)")
    ap.add_argument("--seat", required=True, help="席位名(短名/键名/agent 名均可)")
    ap.add_argument("--set-chain", metavar="JSON", help="写入降级链(空数组=清除链与状态)")
    ap.add_argument("--next", action="store_true",
                    help="按链推进一级降级(默认 dry-run);备用未指定 thoughtLevel 时沿用当前档")
    ap.add_argument("--restore", action="store_true", help="恢复主模型(默认 dry-run)")
    ap.add_argument("--apply", action="store_true", help="落盘(否则只打印计划)")
    ap.add_argument("--reason", default="", help="降级/恢复原因(如错误摘要)")
    ap.add_argument("--force", action="store_true", help="--set-chain 在降级状态下强制重配(重置状态)")
    ap.add_argument("--package-config", default=None)
    ap.add_argument("--android-package-config", default=None)
    ap.add_argument("--wx-package-config", default=None)
    args = ap.parse_args()

    ops = [bool(args.set_chain is not None), args.next, args.restore]
    if sum(ops) != 1:
        return out({"error": "--set-chain / --next / --restore 三选一"}, 2)

    try:
        mp_path = find_package_config(args.package_config)
        android_path = find_android_package_config(args.android_package_config)
        wx_path = find_wx_package_config(args.wx_package_config)
    except PackageConfigEnvError as e:
        return out({"error": str(e)}, 2)
    if not mp_path:
        return out({"error": "找不到 package-config.json,用 --package-config 指定"}, 2)
    mp_cfg = load_json(mp_path)
    android_cfg = None
    if android_path and os.path.exists(android_path):
        try:
            android_cfg = load_json(android_path)
        except (OSError, ValueError) as e:
            print("警告:安卓团 package-config 读取失败(%s),本次只处理小程序三团席位" % e,
                  file=sys.stderr)
            android_cfg = None
    wx_cfg = None
    if wx_path and os.path.exists(wx_path):
        try:
            wx_cfg = load_json(wx_path)
        except (OSError, ValueError) as e:
            print("警告:小程序全流程团 package-config 读取失败(%s),本次不处理该团席位" % e,
                  file=sys.stderr)
            wx_cfg = None

    team, key, seat = resolve_seat(args.seat, mp_cfg, android_cfg, wx_cfg)
    if seat is None:
        return out({"error": "未在三份 package-config 中找到席位:%s" % args.seat}, 2)
    cfg_path = {"android": android_path, "wx": wx_path}.get(team, mp_path)
    cfg = {"android": android_cfg, "wx": wx_cfg}.get(team, mp_cfg)

    base = {"seat": key, "team": team, "config": cfg_path, "applied": False}
    model, tl = fm_pair(seat)
    chain = seat.get("fallbackChain") or []
    state = seat.get("fallbackState")

    # ---- --set-chain ----
    if args.set_chain is not None:
        try:
            new_chain = json.loads(args.set_chain)
        except ValueError as e:
            return out(dict(base, error="链 JSON 解析失败:%s" % e), 2)
        if not new_chain:
            if state and not args.force:
                return out(dict(base, error="席位处于降级状态(activeIndex=%d),清除链会丢失恢复锚点;"
                                            "确认要清除请加 --force(将一并清除状态,恢复主模型需手动)" %
                               state.get("activeIndex", -1)), 2)
            plan = {"op": "set-chain", "chain": [], "state_reset": bool(state),
                    "note": "清除降级链与状态" if state else "清除降级链"}
            if not args.apply:
                return out(dict(base, **plan))
            stamp = now_iso().replace(":", "")
            bpath = backup_config(cfg_path, stamp, "set-chain")
            seat.pop("fallbackChain", None)
            seat.pop("fallbackState", None)
            save_json_atomic(cfg_path, cfg)
            append_log({"ts": now_iso(), "op": "set-chain-clear", **base,
                        "backup": bpath, "applied": True})
            return out(dict(base, **plan, applied=True, backup=bpath))
        if state and not args.force:
            return out(dict(base, error="席位处于降级状态(activeIndex=%d),重配链会使恢复锚点丢失;"
                                        "确认要重配请加 --force(将重置状态,恢复主模型需手动)" %
                           state.get("activeIndex", -1)), 2)
        normalized, err = validate_chain(new_chain, model)
        if err:
            return out(dict(base, error=err), 2)
        plan = {"op": "set-chain", "chain": normalized, "state_reset": bool(state),
                "note": "配链=预授权:该席位额度耗尽时将自动按 备用1→备用2 切换,无需再次确认"}
        if not args.apply:
            return out(dict(base, **plan))
        stamp = now_iso().replace(":", "")
        bpath = backup_config(cfg_path, stamp, "set-chain")
        seat["fallbackChain"] = normalized
        seat.pop("fallbackState", None)
        save_json_atomic(cfg_path, cfg)
        append_log({"ts": now_iso(), "op": "set-chain", **base,
                    "chain": normalized, "backup": bpath, "applied": True})
        return out(dict(base, **plan, applied=True, backup=bpath))

    # ---- --next ----
    if args.next:
        if not chain:
            return out(dict(base, error="该席位未配置降级链(fallbackChain 为空),无链可降;"
                                        "按停派保全协议处理"), 3)
        active = state.get("activeIndex") if state else None
        next_index = 0 if active is None else active + 1
        if next_index >= len(chain):
            return out(dict(base, status="exhausted",
                            active_index=active, chain=chain,
                            model=model,
                            note="降级链已用尽:停派该席、按团规保全检查点、标 BLOCKED 并报告用户"), 3)
        target = chain[next_index]
        primary = (state or {}).get("primary") or {"model": model, "thoughtLevel": tl}
        plan = {
            "op": "degrade", "from": {"model": model, "thoughtLevel": tl},
            "to": target, "index": next_index, "primary": primary,
            "reason": args.reason,
            "warning_current_not_at_chain_tip": bool(
                isinstance(active, int) and 0 <= active < len(chain)
                and model != chain[active].get("model")),
            "note": "apply 后须按团走安装管线,再按第七节协议开新会话承接",
        }
        if not args.apply:
            return out(dict(base, **plan))
        stamp = now_iso().replace(":", "")
        bpath = backup_config(cfg_path, stamp, "degrade")
        zfm = seat["zcode_frontmatter"]
        zfm["model"] = target["model"]
        if target.get("thoughtLevel"):
            zfm["thoughtLevel"] = target["thoughtLevel"]
        seat["fallbackState"] = {
            "primary": primary, "activeIndex": next_index,
            "degradedAt": now_iso(), "reason": args.reason,
        }
        save_json_atomic(cfg_path, cfg)
        append_log({"ts": now_iso(), "op": "degrade", **base,
                    "from_model": model, "to_model": target["model"],
                    "index": next_index, "reason": args.reason, "backup": bpath,
                    "applied": True})
        return out(dict(base, **plan, applied=True, backup=bpath))

    # ---- --restore ----
    if not state:
        return out(dict(base, error="该席位不在降级状态(无 fallbackState),无需恢复"), 4)
    primary = state.get("primary") or {}
    active = state.get("activeIndex")
    plan = {
        "op": "restore", "from": {"model": model, "thoughtLevel": tl},
        "to": primary, "index": active,
        "warning_manual_drift": bool(
            isinstance(active, int) and 0 <= active < len(chain)
            and model != chain[active].get("model")),
        "note": "恢复走闸门协议:复述确认→--apply→安装管线,新会话生效",
    }
    if not args.apply:
        return out(dict(base, **plan))
    stamp = now_iso().replace(":", "")
    bpath = backup_config(cfg_path, stamp, "restore")
    zfm = seat["zcode_frontmatter"]
    if primary.get("model"):
        zfm["model"] = primary["model"]
    if primary.get("thoughtLevel"):
        zfm["thoughtLevel"] = primary["thoughtLevel"]
    else:
        # primary 无档位则显式删除,消除降级带入的 thoughtLevel 残留
        zfm.pop("thoughtLevel", None)
    seat.pop("fallbackState", None)
    save_json_atomic(cfg_path, cfg)
    append_log({"ts": now_iso(), "op": "restore", **base,
                "from_model": model, "to_model": primary.get("model"),
                "reason": args.reason, "backup": bpath, "applied": True})
    return out(dict(base, **plan, applied=True, backup=bpath))


if __name__ == "__main__":
    sys.exit(main())
