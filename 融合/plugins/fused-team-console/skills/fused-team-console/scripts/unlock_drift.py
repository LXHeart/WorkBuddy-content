#!/usr/bin/env python3
"""一次性漂移解锁:让手改过的席位安装件恢复与生成器逐字节一致。

背景:team_package.py 的同步守卫在「安装件≠manifest 且 安装件≠渲染结果」时拒绝写入。
席位安装件被单独改过(常见:手改模型后格式走了 YAML 列表风格)后,仅把值合回
package-config.json 不够——frontmatter 必须恢复生成器的字节风格才能解锁。

成因区分(先于一切写操作):读各团 package-manifest.json,把漂移席位分成两类——
- 安装件 sha256 与 manifest 记录一致 → 并非手改,而是「config/源已更新、
  team_package --apply 未跑」的待应用状态;解锁会把 config 较新意图回退成安装件
  旧值,本脚本**拒绝**处理这类席位并提示直接 team_package --apply 即可(漂移席位
  全部属此类时整体退出不执行);
- 安装件≠manifest → 确为手改,进入解锁计划(混合状态只处理手改席位,待应用席位
  留给后续 team_package --apply 正常刷新)。
manifest 缺失/损坏或无该席条目时无法区分,按手改处理并打印警示。

本脚本对进入计划的席位做三件事(默认 dry-run 只预览;--apply 才写):
1. 合回:以安装件 frontmatter 现值(model/thoughtLevel/color/injectAgentsMd)**覆盖**
   package-config.json 对应席位 zcode_frontmatter 的同名键——config 现值会被安装件
   值覆盖,这不是「纯录入不改值」;config 有而安装件缺失的漂移键(config-only 键)
   绝不静默删除:预览单列「将被删除的键」,--apply 遇到即硬失败退出,需
   --drop-missing 显式确认后才仅删列出的键并逐键打印;
2. 备份:将被重写的安装件与 package-config.json 备份到
   <repo>/融合/fused-mp-tooling/history/<UTC时间戳>-before-drift-unlock/;
3. 重写漂移安装件的 frontmatter 为生成器风格(name/description/tools 取自
   config,extras 按键排序、字符串加 JSON 引号、布尔小写),body 字节不动。

重写后必须跑 team_package.py 检查确认漂移文件不再 out-of-sync(仍报的按 SKILL
第三节第 3 步二分归因),再 --apply 刷新 manifest。绝不用本脚本改 body 或绕过检查。

用法:
  unlock_drift.py --package-config PATH [--agents-dir PATH] [--skills-dir PATH]
                  [--drop-missing] [--apply]
"""

import argparse
import datetime
import hashlib
import json
import os
import re
import shutil
import sys

DRIFT_FIELDS = ("model", "thoughtLevel", "color", "injectAgentsMd")
TEAM_ORDER = ("req", "dev", "test")
HEADER_KEYS = ("name", "description", "tools")


def parse_frontmatter_raw(path):
    """返回 (dict, region_text, body_text):frontmatter 顶层标量、原样 frontmatter 区、原样 body。"""
    with open(path, "rb") as f:
        raw = f.read()
    text = raw.decode("utf-8")
    m = re.match(r"\A---\r?\n(.*?)\r?\n---", text, re.S)
    if not m:
        return {}, text, ""
    fm = {}
    for line in m.group(1).splitlines():
        s = line.strip()
        if not s or s.startswith("-") or s.startswith("#") or ":" not in s:
            continue
        key, _, val = s.partition(":")
        val = val.strip()
        if len(val) >= 2 and val[0] == val[-1] and val[0] in "\"'":
            val = val[1:-1]
        fm.setdefault(key.strip(), val)
    return fm, m.group(0), text[m.end():]


def scalar(value):
    """与生成器一致的标量输出:字符串走 json.dumps,布尔小写。"""
    if isinstance(value, bool):
        return "true" if value else "false"
    return json.dumps(value, ensure_ascii=False)


def rebuild_header(name, description, tools, extras):
    """与 team_package.py 生成器逐字节一致的 frontmatter(不含结尾换行,body 自带)。"""
    parts = ["---", "name: " + name, "description: " + scalar(description),
             "tools: " + tools]
    parts.extend(k + ": " + scalar(extras[k]) for k in sorted(extras))
    parts.append("---")
    return "\n".join(parts)


def file_sha256(path):
    with open(path, "rb") as f:
        return hashlib.sha256(f.read()).hexdigest()


def load_manifest_hashes(skills_dir, team):
    """读 <skills_dir>/fused-mp-<team>-team/package-manifest.json 的 files 哈希表。

    返回 (path->sha256 或 None[manifest 缺失/损坏], manifest 路径)。"""
    mpath = os.path.join(skills_dir, "fused-mp-%s-team" % team, "package-manifest.json")
    try:
        with open(mpath, encoding="utf-8") as f:
            m = json.load(f)
    except (OSError, ValueError):
        return None, mpath
    hashes = {}
    files = m.get("files") if isinstance(m, dict) else None
    if isinstance(files, list):
        for item in files:
            if (isinstance(item, dict) and isinstance(item.get("path"), str)
                    and isinstance(item.get("sha256"), str)):
                hashes[item["path"]] = item["sha256"]
    return hashes, mpath


def main():
    home = os.path.expanduser("~")
    ap = argparse.ArgumentParser(description="一次性漂移解锁(dry-run 默认)")
    ap.add_argument("--package-config", required=True)
    ap.add_argument("--agents-dir", default=os.path.join(home, ".zcode/agents"))
    ap.add_argument("--skills-dir", default=None,
                    help="各团 package-manifest.json 所在 skills 根(默认取 agents 目录同级 skills/)")
    ap.add_argument("--drop-missing", action="store_true",
                    help="显式确认删除预览列出的 config-only 键(默认遇此类键 --apply 硬失败)")
    ap.add_argument("--apply", action="store_true", help="真正写入(默认只预览)")
    args = ap.parse_args()
    if args.skills_dir is None:
        parent = os.path.dirname(os.path.abspath(args.agents_dir.rstrip("/")))
        args.skills_dir = os.path.join(parent, "skills")

    with open(args.package_config, encoding="utf-8") as f:
        pkg = json.load(f)

    plan = []     # 手改席位:(team, key, agent_name, 安装件路径, merge值, 新frontmatter区, body, 漂移原因, config-only键)
    pending = []  # 待应用席位(安装件==manifest,拒绝解锁,指路 team_package --apply)
    warnings = []
    manifests = {}
    for team in TEAM_ORDER:
        spec = pkg.get("teams", {}).get(team)
        if not spec:
            continue
        if team not in manifests:
            manifests[team] = load_manifest_hashes(args.skills_dir, team)
        hashes, mpath = manifests[team]
        if hashes is None:
            warnings.append("警示:%s 不可读,无法区分手改/待应用,该团按手改处理。" % mpath)
        for key, agent_cfg in spec.get("agents", {}).items():
            short = key[3:] if key.startswith("mp-") else key
            agent_path = os.path.join(args.agents_dir, "fused-mp-" + short + ".md")
            if not os.path.exists(agent_path):
                continue
            fm, region, body = parse_frontmatter_raw(agent_path)
            installed_extras = {}
            for k in DRIFT_FIELDS:
                v = fm.get(k)
                if v is None or v == "":
                    continue
                installed_extras[k] = (v.lower() == "true") if k == "injectAgentsMd" else v
            configured = agent_cfg.get("zcode_frontmatter") or {}
            value_drift = any(
                scalar(installed_extras.get(k)) != scalar(configured.get(k))
                for k in set(installed_extras) | set(
                    k for k in DRIFT_FIELDS if k in configured)
            )
            header = rebuild_header(
                "fused-mp-" + short, agent_cfg["description"], agent_cfg["tools"],
                installed_extras,
            )
            format_drift = region != header
            if not value_drift and not format_drift:
                continue
            reason = ("值未录回config" if value_drift else "") + \
                     (" " if value_drift and format_drift else "") + \
                     ("frontmatter字节≠生成器风格" if format_drift else "")
            missing = [k for k in DRIFT_FIELDS
                       if k in configured and k not in installed_extras]
            entry = (team, key, "fused-mp-" + short, agent_path,
                     installed_extras, header, body, reason, missing)
            rel = "agents/fused-mp-%s.md" % short
            if hashes is not None and rel in hashes:
                if file_sha256(agent_path) == hashes[rel]:
                    pending.append(entry)  # 安装件==manifest:无手改,待应用状态
                    continue
            elif hashes is not None:
                warnings.append("警示:manifest 无该席条目(%s),按手改处理。" % rel)
            plan.append(entry)

    if pending:
        print("拒绝解锁 %d 个席位——安装件与 package-manifest 逐字节一致,并非手改," % len(pending))
        print("而是「config/源已更新、team_package --apply 未跑」的待应用状态;解锁会把 config 较新意图回退:")
        for team, key, name, path, extras, header, body, reason, missing in pending:
            print("  [%s] %s  原因: %s" % (team, name, reason))
        print("处置:直接 team_package --apply 即可"
              "(python3 融合/fused-mp-tooling/team_package.py --target zcode --apply),无需解锁。")
    for line in warnings:
        print(line)
    if not plan:
        if pending:
            return 2
        print("无漂移,无需解锁。")
        return 0
    if pending:
        print("\n以下 %d 个席位确为手改(安装件≠manifest),本次仅处理这些席位;"
              "上述待应用席位不做任何改动,由后续 team_package --apply 按较新 config 刷新:"
              % len(plan))

    print("手改漂移席位 %d 个:" % len(plan))
    for team, key, name, path, extras, header, body, reason, missing in plan:
        print("  [%s] %s  原因: %s  将以安装件现值覆盖 config 键: %s" % (
            team, name, reason, json.dumps(extras, ensure_ascii=False)))
        if missing:
            print("      将删除的 config-only 键(安装件缺失,默认拒绝): %s" % ", ".join(missing))

    if not args.apply:
        print("\ndry-run:未写入。确认后加 --apply 执行(自动备份)。")
        return 0

    if any(missing for *_, missing in plan) and not args.drop_missing:
        print("错误:存在 config-only 键(见上「将删除的 config-only 键」),默认硬失败、绝不静默删除;",
              file=sys.stderr)
        print("确认删除请加 --drop-missing 重新执行;否则先在安装件补齐该键或人工处置:", file=sys.stderr)
        for team, key, name, path, extras, header, body, reason, missing in plan:
            if missing:
                print("  [%s] %s: %s" % (team, name, ", ".join(missing)), file=sys.stderr)
        return 2

    # 备份(与既有惯例同位置:fused-mp-tooling/history/)
    tooling_dir = os.path.dirname(os.path.abspath(args.package_config))
    ts = datetime.datetime.now(datetime.timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    backup_dir = os.path.join(tooling_dir, "history", ts + "-before-drift-unlock")
    os.makedirs(backup_dir, exist_ok=True)
    shutil.copy2(args.package_config, os.path.join(backup_dir, "package-config.json"))
    for team, key, name, path, extras, header, body, reason, missing in plan:
        shutil.copy2(path, os.path.join(backup_dir, os.path.basename(path)))

    # 写 config(合回:安装件存在的漂移键以安装件现值覆盖 config 同名键;
    # config-only 键仅在 --drop-missing 显式确认下删除,且只删预览列出的键)
    dropped = []
    for team, key, name, path, extras, header, body, reason, missing in plan:
        zfm = dict(pkg["teams"][team]["agents"][key].get("zcode_frontmatter") or {})
        zfm.update(extras)
        if args.drop_missing:
            for k in missing:
                zfm.pop(k, None)
                dropped.append("[%s] %s.%s" % (team, name, k))
        pkg["teams"][team]["agents"][key]["zcode_frontmatter"] = zfm
    with open(args.package_config, "w", encoding="utf-8") as f:
        json.dump(pkg, f, ensure_ascii=False, indent=2)
        f.write("\n")
    for line in dropped:
        print("已删除 config-only 键: %s" % line)

    # 重写安装件 frontmatter(body 字节不动;临时文件+原子替换,失败不留半截文件)
    for team, key, name, path, extras, header, body, reason, missing in plan:
        tmp_path = path + ".unlock-tmp"
        with open(tmp_path, "w", encoding="utf-8", newline="") as f:
            f.write(header + body)
        os.replace(tmp_path, path)

    print("已写入:config 合回 %d 席(删除 config-only 键 %d 个),安装件 frontmatter 重写 %d 个;备份在 %s"
          % (len(plan), len(dropped), len(plan), backup_dir))
    print("下一步:先跑 team_package.py 检查(漂移文件应不再 out-of-sync),再 --apply。")
    return 0


if __name__ == "__main__":
    sys.exit(main())
