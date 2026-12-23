#!/usr/bin/env python3
"""fused-team-console 分发同步守卫(只读)。

校验三份拷贝(真源/直装件/插件快照)与双渠道登记的一致性,SKILL 第六节 rsync 的前置与
收尾各跑一次。渠道感知:installed_plugins.json 装有本插件=插件渠道,(a) 退化为校验直装件
**不存在**(存在即遮蔽,详 (e));未装=直装渠道,(a) 逐字节比对:
  (a) 直装渠道:真源 vs 直装件(~/.zcode/skills/fused-team-console)排除项外逐字节一致;
      插件渠道:直装件必须不存在(留有即遮蔽);
  (b) 真源 scripts vs 插件快照 scripts 同口径逐字节一致;
  (c) plugin.json ↔ marketplace.json ↔ installed_plugins.json(本插件条目)三方 version 比对:
      已装落后发行版→报问题(提示用户完成插件市场刷新更新);已装≥发行→通过;
      installed_plugins.json 读取失败或无条目时按现有渠道逻辑处理、不在本项误报;
  (d) 真源 SKILL.md 渠道登记行不含写死版本号(写死会随版本递增静默过期);
  (e) 插件已装且直装件并存时报双活遮蔽(用户级 skills 第2层永久遮蔽插件第6层)。

路径解析:默认从本文件位置向上定位仓库根(可用环境变量 FTC_REPO_ROOT 覆盖),
宿主数据根默认 ~/.zcode(可用 ZCODE_HOME 覆盖);不写死固定用户名/绝对路径。
全新 clone 未安装直装件时 (a) 跳过比对,只校验真源与插件快照。

只读:不写任何文件、不执行 rsync。退出码:0=全绿;2=列出问题(逐条打印,人读)。
"""

import argparse
import json
import os
import re
import sys

def find_repo_root(start=None):
    """定位仓库根(含 融合/fused-team-console 与 融合/plugins 的目录)。

    优先读环境变量 FTC_REPO_ROOT;否则从本文件所在目录逐级向上探测,
    使真源脚本与插件快照脚本都能解析到同一仓库根,不依赖固定用户名/路径。
    """
    env = os.environ.get("FTC_REPO_ROOT")
    if env:
        return os.path.abspath(os.path.expanduser(env))
    here = os.path.dirname(os.path.abspath(start or __file__))
    probe = here
    for _ in range(8):
        if os.path.isdir(os.path.join(probe, "融合", "fused-team-console")) and \
           os.path.isdir(os.path.join(probe, "融合", "plugins")):
            return probe
        parent = os.path.dirname(probe)
        if parent == probe:
            break
        probe = parent
    return os.path.dirname(os.path.dirname(os.path.dirname(here)))


HOME = os.path.expanduser("~")
REPO_ROOT = find_repo_root()
# ZCODE_HOME 可覆盖宿主数据根(默认 ~/.zcode),便于多环境/测试使用
ZCODE_HOME = os.path.abspath(os.path.expanduser(os.environ.get("ZCODE_HOME", os.path.join(HOME, ".zcode"))))
SRC_ROOT = os.path.join(REPO_ROOT, "融合", "fused-team-console")
INSTALLED_ROOT = os.path.join(ZCODE_HOME, "skills", "fused-team-console")
SNAPSHOT_ROOT = os.path.join(REPO_ROOT, "融合", "plugins", "fused-team-console", "skills", "fused-team-console")
PLUGIN_JSON = os.path.join(REPO_ROOT, "融合", "plugins", "fused-team-console", ".zcode-plugin", "plugin.json")
MARKETPLACE_JSON = os.path.join(REPO_ROOT, "融合", "plugins", "marketplace.json")
INSTALLED_PLUGINS_JSON = os.path.join(ZCODE_HOME, "cli", "plugins", "installed_plugins.json")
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


def parse_version(v):
    """版本串→可比较元组(如 "0.3.1"→(0,3,1));非常规版本号返回 None(退回串比较)。"""
    try:
        return tuple(int(x) for x in str(v).strip().split("."))
    except ValueError:
        return None


def check_versions(plugin_json, marketplace_json, installed_plugins_json):
    """(c) plugin.json ↔ marketplace.json ↔ installed_plugins.json 三方 version 比对。

    plugin/marketplace 必须一致;已装落后发行版→报「市场更新」问题;已装≥发行→通过;
    installed_plugins.json 文件不存在、读取失败或无条目时不误报(读取失败由 (e) 报告,
    未装=直装渠道按现有渠道逻辑处理),本项退回两方比对。
    """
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

    # 第三方:installed_plugins.json 本插件条目(缺失/无条目/读取失败不在本项报)
    installed, installed_problems = installed_plugin_entries(installed_plugins_json)
    if installed_problems or not installed:
        return "version=%s 一致(已装件按渠道逻辑另判)" % pv, []
    iv = installed[0].get("version")
    if iv is None:
        return "version=%s 一致(已装条目缺 version)" % pv, []
    pk, ik = parse_version(pv), parse_version(iv)
    outdated = (str(iv) != str(pv)) if (pk is None or ik is None) else (ik < pk)
    if outdated:
        return None, ["(c) 已装 %s 落后发行版 %s:生效件仍是旧版,须用户在插件市场完成"
                      "市场更新(市场源刷新→个人→更新本插件)后再触发控制台协议" % (iv, pv)]
    return "version=%s 三方一致(plugin/marketplace/已装)" % pv, []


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


def installed_plugin_entries(installed_plugins_json):
    """读 installed_plugins.json 的本插件条目列表(保留 dict 原件,供 (c)/(e) 共用)。

    返回 (条目列表, 问题列表):文件不存在或无本插件条目→([], [])(未装,不误报);
    读取/解析失败→([], ["(e) …"])(渠道判定由 (a)/(e) 兜底报告,不在 (c) 重复报)。
    """
    if not os.path.exists(installed_plugins_json):
        return [], []
    try:
        installed = load_json(installed_plugins_json).get("plugins", [])
    except (OSError, ValueError, AttributeError) as e:
        return [], ["(e) installed_plugins.json 读取/解析失败(%s):%s"
                    % (installed_plugins_json, e)]
    return [p for p in installed if isinstance(p, dict)
            and (p.get("name") == PLUGIN_NAME
                 or str(p.get("id", "")).startswith(PLUGIN_NAME + "@"))], []


def plugin_entry(installed_plugins_json):
    """读 installed_plugins.json 的本插件条目;返回 (条目描述 or None, 问题列表)。"""
    entries, problems = installed_plugin_entries(installed_plugins_json)
    if not entries:
        return None, problems
    return ", ".join(str(e.get("id") or e.get("name")) for e in entries), problems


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
    elif not os.path.isdir(args.installed_root):
        # 未安装(全新 clone/未启用直装)时没有可比对的生效件:跳过而非报错,
        # 真源与插件快照的一致性仍由 (b)(c)(d)(e) 校验。
        print("(a) 直装件比对:未检测到直装安装(仅校验真源与插件快照)")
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

    ok_c, bad_c = check_versions(args.plugin_json, args.marketplace_json,
                                 args.installed_plugins_json)
    print("(c) 三方版本(plugin.json/marketplace.json/已装件):%s" % (ok_c or "有问题"))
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
