#!/usr/bin/env python3
"""fused-team-console 分发同步守卫(只读)。

校验三份拷贝(真源/直装件/插件快照)与双渠道登记的一致性,SKILL 第六节 rsync 的前置与
收尾各跑一次。渠道感知:installed_plugins.json 装有本插件=插件渠道,(a) 退化为校验直装件
**不存在**(存在即遮蔽,详 (e));未装=直装渠道,(a) 逐字节比对:
  (a) 直装渠道:真源 vs 直装件(~/.zcode/skills/fused-team-console)排除项外逐字节一致;
      插件渠道:直装件必须不存在(留有即遮蔽);
  (b) 真源 scripts vs 插件快照 scripts 同口径逐字节一致;
  (c) plugin.json 与 marketplace.json 中本插件条目 version 一致;
  (d) 真源 SKILL.md 渠道登记行不含写死版本号(写死会随版本递增静默过期);
  (e) 插件已装且直装件并存时报双活遮蔽(用户级 skills 第2层永久遮蔽插件第6层)。

只读:不写任何文件、不执行 rsync。退出码:0=全绿;2=列出问题(逐条打印,人读)。
"""

import argparse
import json
import os
import re
import sys

HOME = os.path.expanduser("~")
SRC_ROOT = "/Users/LXH/claude/WorkBuddy-content/融合/fused-team-console"
INSTALLED_ROOT = os.path.join(HOME, ".zcode/skills/fused-team-console")
SNAPSHOT_ROOT = "/Users/LXH/claude/WorkBuddy-content/融合/plugins/fused-team-console/skills/fused-team-console"
PLUGIN_JSON = "/Users/LXH/claude/WorkBuddy-content/融合/plugins/fused-team-console/.zcode-plugin/plugin.json"
MARKETPLACE_JSON = "/Users/LXH/claude/WorkBuddy-content/融合/plugins/marketplace.json"
INSTALLED_PLUGINS_JSON = os.path.join(HOME, ".zcode/cli/plugins/installed_plugins.json")
PLUGIN_NAME = "fused-team-console"

# 与 SKILL 第六节 rsync 排除项同口径(另含验证产物 .tmp-verify),任一层级命中即排除
EXCLUDE_FILE_NAMES = {"make_harness.py"}
EXCLUDE_DIR_NAMES = {"__pycache__", "preview", ".tmp-verify"}

# (d) 渠道登记行写死版本号的形态(如「插件 0.1.8」)
PINNED_VERSION_RE = re.compile(r"插件\s*\d+\.\d+\.\d+")
REGISTRATION_MARK = "渠道登记"


def list_files(base):
    """base 下排除项外的相对 posix 路径 → 绝对路径;目录不存在返回 None。"""
    if not os.path.isdir(base):
        return None
    out = {}
    for dirpath, dirnames, filenames in os.walk(base):
        dirnames[:] = [d for d in sorted(dirnames) if d not in EXCLUDE_DIR_NAMES]
        for name in sorted(filenames):
            if name in EXCLUDE_FILE_NAMES:
                continue
            rel = os.path.relpath(os.path.join(dirpath, name), base)
            out[rel.replace(os.sep, "/")] = os.path.join(dirpath, name)
    return out


def diff_trees(label, left_base, right_base, left_label, right_label):
    """两个目录树排除项外逐字节比对,返回 (问题行列表, 比对文件数)。"""
    left, right = list_files(left_base), list_files(right_base)
    if left is None:
        return ["%s:%s 目录不存在" % (label, left_base)], 0
    if right is None:
        return ["%s:%s 目录不存在" % (label, right_base)], 0
    problems = []
    rels = sorted(set(left) | set(right))
    for rel in rels:
        if rel not in right:
            problems.append("%s:仅 %s 存在:%s" % (label, left_label, rel))
        elif rel not in left:
            problems.append("%s:仅 %s 存在:%s" % (label, right_label, rel))
        else:
            with open(left[rel], "rb") as fa, open(right[rel], "rb") as fb:
                if fa.read() != fb.read():
                    problems.append("%s:内容不一致:%s" % (label, rel))
    return problems, len(rels)


def load_json(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def check_versions(plugin_json, marketplace_json):
    """(c) plugin.json 与 marketplace.json 本插件条目 version 一致。"""
    try:
        pv = load_json(plugin_json).get("version")
    except (OSError, ValueError, AttributeError) as e:
        return None, ["(c) plugin.json 读取/解析失败(%s):%s" % (plugin_json, e)]
    try:
        entries = [p for p in load_json(marketplace_json).get("plugins", [])
                   if isinstance(p, dict) and p.get("name") == PLUGIN_NAME]
        mv = entries[0].get("version") if entries else None
    except (OSError, ValueError, AttributeError) as e:
        return None, ["(c) marketplace.json 读取/解析失败(%s):%s" % (marketplace_json, e)]
    if mv is None:
        return None, ["(c) marketplace.json 无 %s 条目(或缺 version)" % PLUGIN_NAME]
    if pv != mv:
        return None, ["(c) version 不一致:plugin.json=%s,marketplace.json=%s" % (pv, mv)]
    return "version=%s 一致" % pv, []


def check_registration(skill_md):
    """(d) 渠道登记行存在且不含写死版本号。"""
    try:
        with open(skill_md, encoding="utf-8") as f:
            lines = f.readlines()
    except (OSError, ValueError) as e:
        return None, ["(d) 真源 SKILL.md 读取失败(%s):%s" % (skill_md, e)]
    hits = [(i + 1, l.rstrip("\n")) for i, l in enumerate(lines) if REGISTRATION_MARK in l]
    if not hits:
        return None, ["(d) 真源 SKILL.md 无「%s」行(双渠道状态未登记)" % REGISTRATION_MARK]
    problems = []
    for lineno, text in hits:
        if PINNED_VERSION_RE.search(text):
            problems.append(
                "(d) 渠道登记行写死版本号(SKILL.md:%d):「%s」" % (lineno, text.strip()))
    if problems:
        return None, problems
    return "登记行无写死版本号", []


def plugin_entry(installed_plugins_json):
    """读 installed_plugins.json 的本插件条目;返回 (条目描述 or None, 问题列表)。"""
    if not os.path.exists(installed_plugins_json):
        return None, []
    try:
        installed = load_json(installed_plugins_json).get("plugins", [])
    except (OSError, ValueError, AttributeError) as e:
        return None, ["(e) installed_plugins.json 读取/解析失败(%s):%s"
                      % (installed_plugins_json, e)]
    entries = [p for p in installed if isinstance(p, dict)
               and (p.get("name") == PLUGIN_NAME
                    or str(p.get("id", "")).startswith(PLUGIN_NAME + "@"))]
    if not entries:
        return None, []
    return ", ".join(str(e.get("id") or e.get("name")) for e in entries), []


def check_dual_active(installed_plugins_json, installed_root):
    """(e) 插件已装且直装件并存=双活遮蔽。"""
    where, problems = plugin_entry(installed_plugins_json)
    if problems:
        return None, problems
    if where is None:
        return "未安装本插件(直装渠道)", []
    if os.path.isdir(installed_root):
        return None, ["(e) 双活遮蔽:插件已装(%s)且直装件 %s 并存,直装件永久遮蔽插件技能"
                      % (where, installed_root)]
    return "插件渠道(直装件已删,无遮蔽)", []


def main():
    ap = argparse.ArgumentParser(description="fused-team-console 分发同步守卫(只读)")
    ap.add_argument("--src-root", default=SRC_ROOT, help="真源目录")
    ap.add_argument("--installed-root", default=INSTALLED_ROOT, help="直装件目录")
    ap.add_argument("--snapshot-root", default=SNAPSHOT_ROOT, help="插件快照技能目录")
    ap.add_argument("--plugin-json", default=PLUGIN_JSON)
    ap.add_argument("--marketplace-json", default=MARKETPLACE_JSON)
    ap.add_argument("--installed-plugins-json", default=INSTALLED_PLUGINS_JSON)
    ap.add_argument("--skill-md", default=os.path.join(SRC_ROOT, "SKILL.md"),
                    help="真源 SKILL.md 路径")
    args = ap.parse_args()

    problems = []

    # 渠道感知:插件已装=插件渠道,(a) 只校验直装件不存在;未装=直装渠道,逐字节比对
    where, entry_problems = plugin_entry(args.installed_plugins_json)
    problems.extend(entry_problems)
    if entry_problems:
        print("(a) 直装件比对:无法判定渠道(installed_plugins.json 读取失败)")
    elif where is not None:
        if os.path.isdir(args.installed_root):
            # 留给 (e) 报双活遮蔽,这里不重复计
            print("(a) 直装件比对:插件渠道但直装件仍存在(见 (e))")
        else:
            print("(a) 直装件比对:插件渠道,直装件已正确移除")
    else:
        diff_a, count_a = diff_trees("(a)", args.src_root, args.installed_root, "真源", "直装件")
        if diff_a:
            problems.extend(diff_a)
            print("(a) 真源 vs 直装件:不一致")
        else:
            print("(a) 真源 vs 直装件:一致(排除项外 %d 文件)" % count_a)

    diff_b, count_b = diff_trees(
        "(b)", os.path.join(args.src_root, "scripts"),
        os.path.join(args.snapshot_root, "scripts"), "真源 scripts", "插件快照 scripts")
    if diff_b:
        problems.extend(diff_b)
        print("(b) 真源 scripts vs 插件快照 scripts:不一致")
    else:
        print("(b) 真源 scripts vs 插件快照 scripts:一致(排除项外 %d 文件)" % count_b)

    ok_c, bad_c = check_versions(args.plugin_json, args.marketplace_json)
    print("(c) plugin.json vs marketplace.json:%s" % (ok_c or "不一致"))
    problems.extend(bad_c)

    ok_d, bad_d = check_registration(args.skill_md)
    print("(d) 渠道登记行:%s" % (ok_d or "有问题"))
    problems.extend(bad_d)

    ok_e, bad_e = check_dual_active(args.installed_plugins_json, args.installed_root)
    print("(e) 双活遮蔽检查:%s" % (ok_e or "有遮蔽"))
    problems.extend(bad_e)

    if problems:
        print("\n共 %d 个问题:" % len(problems))
        for p in problems:
            print("  - %s" % p)
        return 2
    print("\n全部通过")
    return 0


if __name__ == "__main__":
    sys.exit(main())
