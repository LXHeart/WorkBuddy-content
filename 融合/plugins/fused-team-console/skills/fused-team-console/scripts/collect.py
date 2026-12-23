#!/usr/bin/env python3
"""fused-team-console 只读采集器。

采集五个融合团(fused-mp-req/dev/test-team、fused-android-team 与
fused-wx-miniprogram-team)席位配置、漂移、使用量、派发流转与跨团交接,输出一份 JSON。
- 只读:sqlite 以 mode=ro 打开;不写任何文件(除 --out);无网络;无服务。
- 降级链:席位对象透传 fallbackChain/fallbackState(fallback_ops.py 写入的席位级
  非渲染键),并推导 fallbackPosition(null=未配链;-1=主模型;0..n-1=激活备用下标);
  recent_errors/--last-call 的错误摘要带保守正则的 quota 提示布尔(仅提示,权威判定
  永远是主理人读错误原文)。
- 凭据隔离:绝不读取/输出 provider_config.json 中 providerRules[].config 的任何内容
  (那里有 apiKey);只取 providerId / providerName 与 providerModelRules 的 modelId。
  思考档目录同样只取 v2/config.json 中 provider.*.models.*.reasoning 的档位键
  (variants/defaultVariant 或 levels/defaultLevel,两种 schema 归一到前者),
  不输出该文件其余任何键。

用法:
  python3 collect.py [--out PATH] [--drift] [--sessions N] [--errors N]
      [--db PATH] [--agents-dir PATH] [--skills-dir PATH] [--package-config PATH]
      [--android-package-config PATH] [--provider-config PATH] [--catalog-config PATH]
  python3 collect.py --last-call AGENT_NAME   # 查某席位最近一次调用的模型(供应用后自证生效)

默认路径:
  db             ~/.zcode/cli/db/db.sqlite
  agents-dir     ~/.zcode/agents
  skills-dir     ~/.zcode/skills(读各团 package-manifest.json 判定手改;默认取 agents 目录同级)
  provider-config ~/.zcode/v2/provider_config.json
  catalog-config ~/.zcode/v2/config.json(逐模型思考档目录,只读)
  package-config 按序探测:环境变量 FUSED_TEAM_PACKAGE_CONFIG → 本脚本仓库位置
                 (脚本在 融合/fused-team-console/scripts 下时取 ../../fused-mp-tooling/)
                 → ~/claude/WorkBuddy-content/融合/fused-mp-tooling/package-config.json
  android-package-config 同链:环境变量 FUSED_ANDROID_PACKAGE_CONFIG → ../../fused-android-team/
                 → ~/claude/WorkBuddy-content/融合/fused-android-team/package-config.json;
                 缺失则安卓团缺席(config.android_config=null),不致命
  wx-package-config 同链:环境变量 FUSED_WX_PACKAGE_CONFIG → ../../fused-wx-miniprogram-team/
                 → ~/claude/WorkBuddy-content/融合/fused-wx-miniprogram-team/package-config.json;
                 缺失或适配包未构建则小程序全流程团缺席(config.wx_config=null),不致命

跨团交接(handoff 节,仅非 --drift 模式):按 usage.projects 调用次数降序取前 8 个项目根,
有界扫描各根 docs/ 下①需求(handoff.md/WORKING-CONTEXT.md)②开发(handoff-dev.md)
③测试(cycles/*/state.md|report.md、acceptance-report.md、三件套、E2E-BUG 计数)交接工件,
按文档头部约定行提取状态与日期;提取不到如实标「未识别(见原文)」,不猜状态。
安卓团不在①②③交接链内,handoff 节不涉及其工件。

席位名归一与诊断:--last-call 接受 zcode- 完整名或 fused-mp-/fused-android-/android-/mp-/
fused-wx-miniprogram- 团前缀名(wx → "zcode-"+原名);裸短名(不带任何团前缀)不再默认
并入 mp 团,stderr 列出五团候选完整名后以退出码 2 拒绝。config 面诊断键:
android_config_error/wx_config_error(两团配置文件存在但解析失败的明确原因,含异常文本;
该团缺席不致命)、wx_bundle_missing(个别席位适配包 md 缺失清单,席位保留并带
bundle_missing 标记)。
"""

import argparse
import datetime
import hashlib
import itertools
import json
import os
import re
import sqlite3
import sys
import urllib.parse

AGENT_PREFIXES = ("zcode-fused-mp-", "zcode-fused-android-", "zcode-fused-wx-miniprogram-")
AGENT_LIKE = "(" + " OR ".join("agent LIKE ?" for _ in AGENT_PREFIXES) + ")"
MU_AGENT_LIKE = "(" + " OR ".join("mu.agent LIKE ?" for _ in AGENT_PREFIXES) + ")"
AGENT_PARAMS = tuple(p + "%" for p in AGENT_PREFIXES)
# 漂移追踪的 frontmatter 字段(与 team_package.py 保留集合一致)
DRIFT_FIELDS = ("model", "thoughtLevel", "color", "injectAgentsMd")
TEAM_ORDER = ("req", "dev", "test", "android", "wx")
TEAM_LABELS = {"req": "需求团", "dev": "开发团", "test": "测试团",
               "android": "安卓团", "wx": "小程序全流程团"}
TEAM_SKILLS = {"req": "fused-mp-req-team", "dev": "fused-mp-dev-team",
               "test": "fused-mp-test-team", "android": "fused-android-team",
               "wx": "fused-wx-miniprogram-team"}
ANDROID_TOOLS = "Read, Write, Edit, Bash, Glob, Grep, WebSearch, WebFetch"
ANDROID_DESCRIPTION = ("安卓优先的跨平台应用专家团。用于团队模式下的需求澄清、高保真可点击原型、"
                       "客户端及业务需要的后端与Web管理后台开发、代码审查、测试和缺陷闭环;"
                       "Android确认完成后再推进其他平台,不负责生产部署或发布。")

# ---- 跨团交接扫描(二期) ----
HANDOFF_MAX_PROJECTS = 8   # 按用量降序取前 8 个项目根(usage.projects 天然降序)
HANDOFF_ARTIFACT_CAP = 60  # 每项目工件行上限(保 build_panel 的 1MB 内联上限)
HANDOFF_HEAD_LINES = 120   # 状态提取只读文件头部
# 排除规则是正确性前提:实测宽 find 会命中 history/snapshots 副本与 .zcode 迁移备份,不排除会重复计数
HANDOFF_EXCLUDED_PARTS = (".zcode", ".e2e", "node_modules", ".git", "venv", "__pycache__")
HANDOFF_EXCLUDED_MARKS = ("history/snapshots/", ".zcode/", ".e2e/", "node_modules", ".git", "venv", "__pycache__")
# 思考档回退清单:仅用于无目录条目(或目录无有效 variants)的模型;有目录模型 levels=
# 目录 variants 原样,不并入回退档、不注入在用值;
# 目录外安装值不进 levels,由面板按原始 id 展示,collect 输出保持原始 id
THOUGHT_FALLBACK_LEVELS = ("high", "xhigh")
# MiniMax 家族(provider 或 model 名含 minimax)对齐宿主五档(低/中/高/极高/最高),
# 其余无目录模型维持保守回退
MINIMAX_FALLBACK_LEVELS = ("low", "medium", "high", "xhigh", "max")
# 额度类错误保守正则:仅作面板提示徽标,权威判定永远是主理人读错误原文。
# 刻意不含裸 429/rate/exceeded(并发与速率限流不是额度耗尽,不触发降级;
# "exceeded your quota" 类由 quota 命中,"limit exceeded" 类不应命中)
QUOTA_ERROR_RE = re.compile(
    r"quota|arrear|insufficient|balance|额度|欠费|余额|配额|用量上限", re.I)


def quota_flag(message):
    return bool(message and QUOTA_ERROR_RE.search(message))


def fallback_position(chain, state):
    """席位在降级链上的位置:null=未配链;-1=主模型(链外);0..n-1=激活的备用下标。"""
    if not chain:
        return None
    if not isinstance(state, dict):
        return -1
    idx = state.get("activeIndex")
    if isinstance(idx, int) and 0 <= idx < len(chain):
        return idx
    return None


def norm_scalar(v):
    """布尔归一:frontmatter 解析出的 'true' 与 config 里的 True 视为同值。"""
    if isinstance(v, bool):
        return "true" if v else "false"
    if isinstance(v, str) and v.strip().lower() in ("true", "false"):
        return v.strip().lower()
    return v


def project_root(directory):
    """把会话工作目录归并到项目根:家目录下一级视为项目(~/claude/temp/docs/x → ~/claude/temp)。"""
    if not directory:
        return directory
    home = os.path.expanduser("~")
    if directory == home or not directory.startswith(home + "/"):
        return directory
    parts = directory.split("/")
    if len(parts) <= 5:
        return directory
    return "/".join(parts[:5])


def ms_to_iso(ms):
    if ms is None:
        return None
    return datetime.datetime.fromtimestamp(ms / 1000).isoformat(timespec="seconds")


def day_of(ms):
    if ms is None:
        return None
    return datetime.datetime.fromtimestamp(ms / 1000).strftime("%Y-%m-%d")


def find_package_config(explicit):
    if explicit:
        return explicit
    env = os.environ.get("FUSED_TEAM_PACKAGE_CONFIG")
    if env and os.path.exists(env):
        return env
    here = os.path.dirname(os.path.abspath(__file__))
    cand = os.path.join(here, "..", "..", "fused-mp-tooling", "package-config.json")
    cand = os.path.normpath(cand)
    if os.path.exists(cand):
        return cand
    home = os.path.expanduser("~/claude/WorkBuddy-content/融合/fused-mp-tooling/package-config.json")
    if os.path.exists(home):
        return home
    return None


def find_android_package_config(explicit):
    """安卓团配置发现链(同 find_package_config;缺失则该团缺席,不致命)。"""
    if explicit:
        return explicit
    env = os.environ.get("FUSED_ANDROID_PACKAGE_CONFIG")
    if env and os.path.exists(env):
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


def android_spec(acfg):
    """把安卓团 package-config(roles[])转成与 mp 团同构的内部 spec。

    tools 用渲染器固定白名单(build_package.py zcode 分支);席位键即角色ID
    (android-*),统一命名 agent="fused-"+键 后与 mp 团一致。"""
    agents = {}
    for role in acfg.get("roles", []):
        rid = role.get("id") or ""
        if not rid:
            continue
        agents[rid] = {
            "description": role.get("description", ""),
            "tools": ANDROID_TOOLS,
            "label": "%s %s" % (role.get("title", rid), role.get("nickname", "")),
            "zcode_frontmatter": role.get("zcode_frontmatter") or {},
            "fallbackChain": role.get("fallbackChain") or [],
            "fallbackState": role.get("fallbackState"),
        }
    return {"description": ANDROID_DESCRIPTION, "agents": agents}


def find_wx_package_config(explicit):
    """小程序全流程团配置发现链(缺失则该团缺席,不致命)。"""
    if explicit:
        return explicit
    env = os.environ.get("FUSED_WX_PACKAGE_CONFIG")
    if env and os.path.exists(env):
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


WX_SEAT_PREFIX = "fused-wx-miniprogram-"


def wx_spec(wcfg, wx_root):
    """把小程序全流程团 package-config(members[])转成与 mp 团同构的内部 spec。

    席位 id 已含 fused-wx-miniprogram- 前缀(agent 名即 id,不再拼 fused-);
    description/tools 取自 适配包/zcode/agents/<id>.md 的渲染 frontmatter
    (build_package 生成,含逐席 tools 白名单)。适配包目录缺失或无可渲染席位时
    返回 (None, []);个别席位 md 缺失不再静默跳过——席位仍入 agents
    (description/tools 空串、bundle_missing=true),并随第二返回值给出缺失 id 清单。"""
    bundle = os.path.join(wx_root, "适配包", "zcode", "agents")
    if not os.path.isdir(bundle):
        return None, []
    agents = {}
    missing = []
    for member in wcfg.get("members", []):
        mid = member.get("id") or ""
        if not mid.startswith(WX_SEAT_PREFIX):
            continue
        fm, _region = parse_frontmatter_region(os.path.join(bundle, mid + ".md"))
        seat = {
            "description": "",
            "tools": "",
            "label": member.get("label", mid),
            "zcode_frontmatter": member.get("zcode_frontmatter") or {},
            "fallbackChain": member.get("fallbackChain") or [],
            "fallbackState": member.get("fallbackState"),
        }
        if fm is None:
            missing.append(mid)
            seat["bundle_missing"] = True
        else:
            seat["description"] = fm.get("description", "")
            seat["tools"] = fm.get("tools", "")
        agents[mid] = seat
    if not agents:
        return None, missing
    return {"description": wcfg.get("description", ""), "agents": agents}, missing


def load_android_spec(android_path):
    """读并校验安卓团 package-config;返回 (spec, 错误)。

    文件存在但读取失败/JSON 损坏/名称校验失败时 spec=None、错误含异常文本;
    由调用方打 stderr 与诊断键(该团缺席,不致命)。"""
    try:
        with open(android_path, encoding="utf-8") as f:
            acfg = json.load(f)
        if acfg.get("name") != "fused-android-team":
            raise ValueError("unexpected package name: %r" % acfg.get("name"))
        return android_spec(acfg), None
    except (OSError, ValueError) as e:
        return None, "安卓团 package-config 解析失败(%s):%s" % (android_path, e)


def load_wx_spec(wx_path):
    """读并校验小程序全流程团 package-config;返回 (spec, 错误, 适配包缺失席位 id 清单)。"""
    try:
        with open(wx_path, encoding="utf-8") as f:
            wcfg = json.load(f)
        if wcfg.get("slug") != "fused-wx-miniprogram-team":
            raise ValueError("unexpected team slug: %r" % wcfg.get("slug"))
        spec, missing = wx_spec(wcfg, os.path.dirname(os.path.abspath(wx_path)))
        if spec is None:
            raise ValueError("zcode 适配包缺失(未构建?)")
        return spec, None, missing
    except (OSError, ValueError) as e:
        return None, "小程序全流程团 package-config 解析失败(%s):%s" % (wx_path, e), []


def seat_names(key):
    """席位键 → (库侧 agent 名, 展示 short):mp 三团键带 mp- 前缀、安卓团键 android-*,
    统一拼 fused-;wx 团键已含 fused-wx-miniprogram- 前缀,agent 名即键、short 去整段团前缀。"""
    if key.startswith("fused-"):
        short = key[len(WX_SEAT_PREFIX):] if key.startswith(WX_SEAT_PREFIX) else key
        return key, short
    short = key[3:] if key.startswith("mp-") else key
    return "fused-" + key, short





def parse_frontmatter_region(path):
    """轻量 frontmatter 解析:返回 (顶层标量 dict 或 None[读失败], 原样 frontmatter 区或 None)。

    region 保留原字节风格(引号/顺序/行尾),供与生成器风格逐字节比对。"""
    try:
        with open(path, "rb") as f:
            raw = f.read()
    except OSError:
        return None, None
    text = raw.decode("utf-8", errors="replace")
    m = re.match(r"\A---\r?\n(.*?)\r?\n---", text, re.S)
    if not m:
        return {}, None
    out = {}
    for line in m.group(1).splitlines():
        s = line.strip()
        if not s or s.startswith("-") or s.startswith("#") or ":" not in s:
            continue
        key, _, val = s.partition(":")
        key = key.strip()
        val = val.strip()
        if len(val) >= 2 and val[0] == val[-1] and val[0] in "\"'":
            val = val[1:-1]
        if key not in out:
            out[key] = val
    return out, m.group(0)


def gen_scalar(value):
    """与 team_package.py 生成器一致的标量输出:字符串走 json.dumps,布尔小写。"""
    if isinstance(value, bool):
        return "true" if value else "false"
    return json.dumps(value, ensure_ascii=False)


def generator_header(name, description, tools, extras):
    """与 team_package.py 生成器/unlock_drift.py 一致的 frontmatter 区(不含结尾换行)。"""
    parts = ["---", "name: " + name, "description: " + gen_scalar(description),
             "tools: " + tools]
    parts.extend(k + ": " + gen_scalar(extras[k]) for k in sorted(extras))
    parts.append("---")
    return "\n".join(parts)


def file_sha256(path):
    try:
        with open(path, "rb") as f:
            return hashlib.sha256(f.read()).hexdigest()
    except OSError:
        return None


def load_manifest_hashes(skills_dir, team):
    """读 <skills_dir>/<团slug>/package-manifest.json 的 files 哈希表。

    files 兼容两种 schema:mp 团为 [{path, sha256}] 列表,安卓团为 {path: sha256} 映射。
    返回 (path->sha256 或 None[manifest 缺失/损坏], manifest 路径);只读。"""
    mpath = os.path.join(skills_dir, TEAM_SKILLS[team], "package-manifest.json")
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
    elif isinstance(files, dict):
        for path, sha in files.items():
            if isinstance(path, str) and isinstance(sha, str):
                hashes[path] = sha
    return hashes, mpath


def collect_config(package_config_path, android_config_path, agents_dir, skills_dir,
                   wx_config_path=None):
    """席位配置面 + 漂移信号(统一口径,与 team_package/unlock_drift/install_zcode 对齐):

    - 席位命名统一 agent="fused-"+键:mp 团键带 mp- 前缀,安卓团键即 android-*;
    - drift_fields/value_drift:四个 frontmatter 字段的**键并集值对比**(任一侧缺失该键
      且另一侧有值也算漂移,不再只看安装件已有字段);
    - format_drift:安装件 frontmatter 区字节≠生成器期望风格(引号/排序/行尾,含
      config 侧 description/tools 变更导致的前移);
    - installed_edited:安装件 sha256 ≠ 所属团 package-manifest 记录(True=确有手改,
      即 team_package/install_zcode「Local installation edited」同口径;False=待应用状态;
      null=manifest 缺失/损坏/无该席条目,无法判定);
    - drift_seats=值或格式漂移席位数;edited_seats=确有手改席位数(§2 闸门口径);
      manifest_unknown_seats=无法判定 manifest 状态的已安装席位数。
    安卓团/wx 团配置缺失时该团缺席,android_config/wx_config 置 null,不致命;
    文件存在但读取/校验/适配包解析失败时同样缺席不致命,但 stderr 打印明确原因
    (含异常文本)并记入 android_config_error/wx_config_error 诊断键;
    wx 个别席位适配包 md 缺失时席位保留(bundle_missing=true)并记入 wx_bundle_missing。"""
    with open(package_config_path, encoding="utf-8") as f:
        pkg = json.load(f)
    teams = dict(pkg.get("teams", {}))
    android_path_used = None
    android_error = None
    if android_config_path:
        aspec, android_error = load_android_spec(android_config_path)
        if aspec is not None:
            teams["android"] = aspec
            android_path_used = android_config_path
        else:
            teams.pop("android", None)
            print("警告:" + android_error, file=sys.stderr)
    wx_path_used = None
    wx_error = None
    wx_missing = None
    if wx_config_path:
        wspec, wx_error, wx_missing = load_wx_spec(wx_config_path)
        if wspec is not None:
            teams["wx"] = wspec
            wx_path_used = wx_config_path
        else:
            teams.pop("wx", None)
            wx_missing = None
            print("警告:" + wx_error, file=sys.stderr)
    result = []
    drift_seats = 0
    edited_seats = 0
    manifest_unknown_seats = 0
    for team in TEAM_ORDER:
        spec = teams.get(team)
        if not spec:
            continue
        manifest_hashes, _mpath = load_manifest_hashes(skills_dir, team)
        seats = []
        for key, agent_cfg in spec.get("agents", {}).items():
            agent_name, short = seat_names(key)
            fm, region = parse_frontmatter_region(
                os.path.join(agents_dir, agent_name + ".md"))
            installed = {
                "exists": fm is not None,
                "model": (fm or {}).get("model"),
                "thoughtLevel": (fm or {}).get("thoughtLevel"),
                "color": (fm or {}).get("color"),
                "injectAgentsMd": (fm or {}).get("injectAgentsMd"),
            }
            zfm = agent_cfg.get("zcode_frontmatter") or {}
            configured = {
                "model": zfm.get("model"),
                "thoughtLevel": zfm.get("thoughtLevel"),
                "color": zfm.get("color"),
                "injectAgentsMd": zfm.get("injectAgentsMd"),
            }
            # 值漂移:键并集口径(单侧缺失且另一侧有值=漂移)
            drift = [
                fld
                for fld in DRIFT_FIELDS
                if (installed[fld] is not None) != (configured[fld] is not None)
                or (
                    installed[fld] is not None
                    and norm_scalar(installed[fld]) != norm_scalar(configured[fld])
                )
            ]
            # 格式漂移:与生成器期望的 frontmatter 区逐字节比对(同 unlock_drift)
            installed_extras = {}
            for fld in DRIFT_FIELDS:
                v = (fm or {}).get(fld)
                if v is None or v == "":
                    continue
                installed_extras[fld] = (v.lower() == "true") if fld == "injectAgentsMd" else v
            format_drift = fm is not None and region is not None and region != generator_header(
                agent_name, agent_cfg.get("description", ""), agent_cfg.get("tools", ""),
                installed_extras,
            )
            # 手改判定:安装件 sha256 vs package-manifest 记录(team_package 口径)
            if manifest_hashes is None or not installed["exists"]:
                installed_edited = None
            else:
                rel = "agents/%s.md" % agent_name
                sha = file_sha256(os.path.join(agents_dir, agent_name + ".md"))
                if rel not in manifest_hashes or sha is None:
                    installed_edited = None
                else:
                    installed_edited = sha != manifest_hashes[rel]
            if drift or format_drift:
                drift_seats += 1
            if installed_edited is True:
                edited_seats += 1
            elif installed_edited is None and installed["exists"]:
                manifest_unknown_seats += 1
            seat_out = {
                "key": key,
                "agent": agent_name,
                "short": short,
                "team": team,
                "label": agent_cfg.get("label", key),
                "tools": agent_cfg.get("tools", ""),
                "fallbackChain": agent_cfg.get("fallbackChain") or [],
                "fallbackState": agent_cfg.get("fallbackState"),
                "fallbackPosition": fallback_position(
                    agent_cfg.get("fallbackChain") or [],
                    agent_cfg.get("fallbackState"),
                ),
                "installed": installed,
                "configured": configured,
                "drift_fields": drift,
                "value_drift": bool(drift),
                "format_drift": format_drift,
                "installed_edited": installed_edited,
            }
            # wx 席位适配包 md 缺失:席位保留并带标记(诊断详情在 config.wx_bundle_missing)
            if agent_cfg.get("bundle_missing"):
                seat_out["bundle_missing"] = True
            seats.append(seat_out)
        result.append(
            {
                "team": team,
                "team_label": TEAM_LABELS[team],
                "skill": TEAM_SKILLS[team],
                "description": spec.get("description", ""),
                "seats": seats,
            }
        )
    return {
        "teams": result,
        "android_config": android_path_used,
        "wx_config": wx_path_used,
        "android_config_error": android_error,
        "wx_config_error": wx_error,
        "wx_bundle_missing": wx_missing,
        "drift_seats": drift_seats,
        "edited_seats": edited_seats,
        "manifest_unknown_seats": manifest_unknown_seats,
        "drift_note": "drift=值(键并集)+frontmatter格式;edited=安装件sha256≠package-manifest(team_package/install_zcode口径)",
    }


def open_db_ro(path):
    if not os.path.exists(path):
        return None
    # file: URI 拼接前先对路径做百分号转义:'?' '#' 在 URI 里是 query/fragment 语义,
    # 不转义会把路径截断(静默连错库或连不上);'%'/'空格'/中文等同样安全转出
    return sqlite3.connect(
        "file:%s?mode=ro" % urllib.parse.quote(path, safe="/"), uri=True)


def load_reasoning_catalog(path):
    """读 v2/config.json 的 provider.<pid>.models.<mid>.reasoning,建 (pid, mid) 索引。

    宿主档位有两种 schema,统一归一到 variants/default:①内建渠道条目(如
    builtin:bigmodel/*)用 variants/defaultVariant;②provider 条目(magpie 下的
    deepseek/glm/minimax/gpt 等)用 levels/defaultLevel——两者都只取档位键,
    不读取也不输出该文件其余任何内容(凭据隔离口径同样适用)。文件缺失/损坏时
    返回空目录(全部走回退档位)。
    """
    catalog = {}
    try:
        with open(path, encoding="utf-8") as f:
            cfg = json.load(f)
    except (OSError, ValueError):
        return catalog
    providers = cfg.get("provider") if isinstance(cfg, dict) else None
    if not isinstance(providers, dict):
        return catalog
    for pid, pconf in providers.items():
        models = pconf.get("models") if isinstance(pconf, dict) else None
        if not isinstance(models, dict):
            continue
        for mid, mconf in models.items():
            r = mconf.get("reasoning") if isinstance(mconf, dict) else None
            if isinstance(r, dict):
                # 双 schema:variants/defaultVariant(内建渠道)优先,缺失或空则
                # 用 levels/defaultLevel(magpie 等 provider 条目)
                variants, default = r.get("variants"), r.get("defaultVariant")
                if not (isinstance(variants, list) and variants):
                    levels = r.get("levels")
                    if isinstance(levels, list) and levels:
                        variants, default = levels, r.get("defaultLevel")
                catalog[(pid, mid)] = {
                    "variants": [v for v in (variants or []) if isinstance(v, str)],
                    "default": default if isinstance(default, str) else None,
                }
    return catalog


def reasoning_face(prov, model, catalog):
    """逐模型思考档位:①provider 段与目录键精确匹配(uuid 类直接命中);
    ②account:bigmodel-*-coding-plan→builtin:bigmodel-coding-plan、
    account:bigmodel-start-plan→builtin:bigmodel-start-plan 属启发式,仅当 modelId
    在该 builtin 条目下同时存在才采用,否则回退;③无目录条目或目录档位为空→回退清单。
    目录内模型 levels=目录档位原样(内建 variants 或 provider levels,两种 schema 已在
    加载时归一;含 disabled 这类非思考档位值,面板按原始 id/中文标签展示);目录外安装值
    (如旧配置把 xhigh 写到 GLM 目录模型上)不进 levels,由面板按原始 id 展示。回退按
    家族区分:provider/model 名含 minimax 走 MINIMAX_FALLBACK_LEVELS 五档(对齐宿主 UI),
    其余维持 THOUGHT_FALLBACK_LEVELS 保守回退。"""
    hit = catalog.get((prov, model))
    if hit is None and prov.startswith("account:"):
        tail = prov[len("account:"):]
        if tail == "bigmodel-start-plan":
            cand = "builtin:bigmodel-start-plan"
        elif tail.startswith("bigmodel-") and tail.endswith("-coding-plan"):
            cand = "builtin:bigmodel-coding-plan"
        else:
            cand = None
        if cand:
            hit = catalog.get((cand, model))
    if hit and hit["variants"]:
        levels, default, source = list(hit["variants"]), hit["default"], "catalog"
    else:
        if "minimax" in prov.lower() or model.lower().startswith("minimax"):
            levels = list(MINIMAX_FALLBACK_LEVELS)
        else:
            levels = list(THOUGHT_FALLBACK_LEVELS)
        default, source = None, "fallback"
    return {
        "reasoning_levels": levels,
        "default_level": default,
        "reasoning_source": source,
    }


def seat_display_names(config_face):
    """席位显示名映射(agent → 展示串):五团内 short 撞名时带团限定前缀(如 wx:dev-qa),
    不撞名保持 short。models.in_use_by 与 flow 派发点直接消费该字符串。"""
    counts = {}
    for team in config_face["teams"]:
        for seat in team["seats"]:
            counts[seat["short"]] = counts.get(seat["short"], 0) + 1
    out = {}
    for team in config_face["teams"]:
        for seat in team["seats"]:
            out[seat["agent"]] = (
                "%s:%s" % (seat["team"], seat["short"])
                if counts[seat["short"]] > 1 else seat["short"]
            )
    return out


def collect_models(db, provider_config_path, config_face, catalog):
    display = seat_display_names(config_face)
    in_use = {}  # "prov/model" -> [席位显示名, ...]
    for team in config_face["teams"]:
        for seat in team["seats"]:
            m = seat["installed"]["model"]
            if m:
                in_use.setdefault(m, []).append(display[seat["agent"]])

    used = set()
    if db is not None:
        rows = db.execute(
            "SELECT DISTINCT provider_id, model_id FROM model_usage "
            "WHERE " + AGENT_LIKE,
            AGENT_PARAMS,
        ).fetchall()
        for prov, model in rows:
            used.add("%s/%s" % (prov, model))

    names, rules = {}, []
    try:
        with open(provider_config_path, encoding="utf-8") as f:
            pc = json.load(f)
        cfg = pc.get("config", {})
        # 凭据隔离:只读 providerId/providerName,不进 config 子对象
        for rule in cfg.get("providerConfigRules", {}).get("providerRules", []):
            names[rule.get("providerId")] = rule.get("providerName")
        for rule in cfg.get("modelConfigRules", {}).get("providerModelRules", []):
            rules.append((rule.get("providerId"), rule.get("modelId")))
    except (OSError, ValueError):
        pass

    items = {}

    def put(value, tag):
        prov, _, model = value.partition("/")
        item = items.setdefault(
            value,
            {
                "value": value,
                "provider": prov,
                "provider_name": names.get(prov, prov),
                "model": model,
                "tag": tag,
                "in_use_by": sorted(in_use.get(value, [])),
            },
        )
        if tag == "in-use":
            item["tag"] = "in-use"

    for value in in_use:
        put(value, "in-use")
    for value in sorted(used):
        if value not in items:
            put(value, "used")
    for prov, model in sorted(set(rules)):
        if not prov or not model:
            continue
        value = "%s/%s" % (prov, model)
        if value not in items:
            put(value, "available")

    order = {"in-use": 0, "used": 1, "available": 2}
    for item in items.values():
        item.update(reasoning_face(item["provider"], item["model"], catalog))
    return sorted(items.values(), key=lambda x: (order[x["tag"]], x["value"]))


def collect_usage(db, config_face, errors_n):
    seats_meta = {}
    for team in config_face["teams"]:
        for seat in team["seats"]:
            # 键=库中真实 agent 名(seat["agent"] 已含 fused-mp-/fused-android- 前缀,
            # 再拼 AGENT_PREFIXES 会形成双段前缀,永不匹配)
            seats_meta["zcode-" + seat["agent"]] = seat

    result = {"seats": {}, "projects": [], "overall": {}}
    if db is None:
        return result

    agg = db.execute(
        "SELECT agent, count(*), sum(input_tokens), sum(output_tokens), "
        "sum(reasoning_tokens), sum(computed_total_tokens), "
        "cast(avg(duration_ms) as int), max(duration_ms), "
        "sum(status='error'), sum(status='cancelled'), "
        "min(started_at), max(started_at) "
        "FROM model_usage WHERE " + AGENT_LIKE + " GROUP BY agent",
        AGENT_PARAMS,
    ).fetchall()

    per_day = {}
    for agent, day, calls, tokens, errors, dur in db.execute(
        "SELECT agent, date(started_at/1000, 'unixepoch', 'localtime'), count(*), "
        "sum(computed_total_tokens), sum(status='error'), sum(duration_ms) "
        "FROM model_usage WHERE " + AGENT_LIKE + " "
        "GROUP BY agent, date(started_at/1000, 'unixepoch', 'localtime')",
        AGENT_PARAMS,
    ):
        per_day.setdefault(agent, []).append(
            {"d": day, "c": calls or 0, "t": tokens or 0, "e": errors or 0, "ms": dur or 0}
        )

    per_project = {}
    for agent, directory, calls, tokens, errors, dur in db.execute(
        "SELECT mu.agent, s.directory, count(*), sum(mu.computed_total_tokens), "
        "sum(mu.status='error'), sum(mu.duration_ms) "
        "FROM model_usage mu JOIN session s ON s.id = mu.session_id "
        "WHERE " + MU_AGENT_LIKE + " GROUP BY mu.agent, s.directory",
        AGENT_PARAMS,
    ):
        root = project_root(directory)
        bucket = per_project.setdefault(agent, {})
        item = bucket.setdefault(root, {"p": root, "c": 0, "t": 0, "e": 0, "ms": 0})
        item["c"] += calls or 0
        item["t"] += tokens or 0
        item["e"] += errors or 0
        item["ms"] += dur or 0

    per_model = {}
    for agent, prov, model, calls, tokens in db.execute(
        "SELECT agent, provider_id, model_id, count(*), sum(computed_total_tokens) "
        "FROM model_usage WHERE " + AGENT_LIKE + " GROUP BY agent, provider_id, model_id",
        AGENT_PARAMS,
    ):
        per_model.setdefault(agent, []).append(
            {"m": "%s/%s" % (prov, model), "c": calls, "t": tokens or 0}
        )

    recent_errors = {}
    # 错误下钻按席位分组取最近 errors_n 条(ROW_NUMBER 窗口),高频席位不再
    # 挤占全局样本;此前全局 LIMIT 400 会在错误总量超限时让低频席位出现
    # errors>0 而 recent_errors=[] 的矛盾展示
    for agent, started, prov, model, msg in db.execute(
        "SELECT agent, started_at, provider_id, model_id, error_message FROM ("
        " SELECT agent, started_at, provider_id, model_id, error_message,"
        " ROW_NUMBER() OVER (PARTITION BY agent ORDER BY started_at DESC) AS rn"
        " FROM model_usage WHERE " + AGENT_LIKE + " AND status='error'"
        ") WHERE rn <= ? ORDER BY started_at DESC",
        AGENT_PARAMS + (errors_n,),
    ):
        recent_errors.setdefault(agent, []).append(
            {
                "at": ms_to_iso(started),
                "m": "%s/%s" % (prov, model),
                "msg": (msg or "")[:200],
                "quota": quota_flag(msg),
            }
        )

    def empty_seat():
        return {
            "calls": 0, "in_tok": 0, "out_tok": 0, "reason_tok": 0, "total_tok": 0,
            "avg_ms": 0, "max_ms": 0, "errors": 0, "cancelled": 0,
            "first": None, "last": None, "by_day": [], "by_model": [], "by_project": [],
            "recent_errors": [],
        }

    total = {"calls": 0, "tokens": 0, "first": None, "last": None}
    for agent_meta in seats_meta.values():
        result["seats"][agent_meta["agent"]] = empty_seat()
    for row in agg:
        (agent, calls, in_tok, out_tok, reason_tok, total_tok, avg_ms, max_ms,
         errors, cancelled, first, last) = row
        name = agent[len("zcode-"):]
        seat = result["seats"].setdefault(name, empty_seat())
        seat.update(
            calls=calls or 0, in_tok=in_tok or 0, out_tok=out_tok or 0,
            reason_tok=reason_tok or 0, total_tok=total_tok or 0,
            avg_ms=avg_ms or 0, max_ms=max_ms or 0,
            errors=errors or 0, cancelled=cancelled or 0,
            first=ms_to_iso(first), last=ms_to_iso(last),
            by_day=per_day.get(agent, []),
            by_model=per_model.get(agent, []),
            by_project=sorted(
                per_project.get(agent, []).values(), key=lambda x: -x["c"]
            ),
            recent_errors=recent_errors.get(agent, []),
        )
        total["calls"] += calls or 0
        total["tokens"] += total_tok or 0
        if first and (total["first"] is None or first < total["first"]):
            total["first"] = first
        if last and (total["last"] is None or last > total["last"]):
            total["last"] = last
    result["overall"] = {
        "calls": total["calls"],
        "tokens": total["tokens"],
        "first": ms_to_iso(total["first"]),
        "last": ms_to_iso(total["last"]),
    }

    proj_rows = db.execute(
        "SELECT s.project_id, s.directory, count(*), max(mu.started_at) "
        "FROM model_usage mu JOIN session s ON s.id = mu.session_id "
        "WHERE " + MU_AGENT_LIKE + " GROUP BY s.project_id",
        AGENT_PARAMS,
    ).fetchall()
    rolled = {}
    for pid, directory, calls, last in proj_rows:
        root = project_root(directory)
        item = rolled.setdefault(root, {"id": root, "dir": root, "calls": 0, "last": 0})
        item["calls"] += calls
        if last and last > item["last"]:
            item["last"] = last
    for item in rolled.values():
        item["last"] = ms_to_iso(item["last"] or None)
    result["projects"] = sorted(rolled.values(), key=lambda x: -(x["calls"] or 0))
    return result


def collect_flow(db, sessions_n, config_face=None, max_points=500):
    if db is None:
        return {"sessions": []}
    # 派发点显示名:五团内 short 撞名带团限定前缀(wx:dev-qa),不撞名保持 short;
    # config 缺席席位回退为去 fused-mp- 前缀的裸名
    short_of = seat_display_names(config_face) if config_face else {}
    parents = db.execute(
        "SELECT sa.parent_id, p.title, p.directory, p.project_id, "
        "count(DISTINCT sa.id), min(mu.started_at), max(mu.completed_at) "
        "FROM model_usage mu "
        "JOIN session sa ON sa.id = mu.session_id "
        "LEFT JOIN session p ON p.id = sa.parent_id "
        "WHERE " + MU_AGENT_LIKE + " AND sa.parent_id IS NOT NULL "
        "GROUP BY sa.parent_id ORDER BY min(mu.started_at) DESC LIMIT ?",
        AGENT_PARAMS + (sessions_n,),
    ).fetchall()

    out = []
    for pid, title, directory, project_id, _, first, last in parents:
        dispatches = []
        for (sid, agent, calls, start, end, models, n_error, child_title) in db.execute(
            "SELECT mu.session_id, mu.agent, count(*), min(mu.started_at), "
            "max(mu.completed_at), group_concat(DISTINCT mu.provider_id || '/' || mu.model_id), "
            "sum(mu.status='error'), sa.title "
            "FROM model_usage mu JOIN session sa ON sa.id = mu.session_id "
            "WHERE sa.parent_id = ? AND " + MU_AGENT_LIKE + " "
            "GROUP BY mu.session_id ORDER BY min(mu.started_at)",
            (pid,) + AGENT_PARAMS,
        ):
            end = end or start
            name = agent[len("zcode-"):]
            dispatches.append(
                {
                    "agent": name,
                    "short": short_of.get(name, name.replace("fused-mp-", "", 1)),
                    "title": (child_title or "")[:120],
                    "start": start, "end": end,
                    "calls": calls,
                    "models": (models or "").split(","),
                    "errors": n_error or 0,
                }
            )
        if len(dispatches) > max_points:  # 抽样保密度
            step = len(dispatches) / max_points
            dispatches = [dispatches[int(i * step)] for i in range(max_points)]
        out.append(
            {
                "parent": pid,
                "title": (title or "未命名会话")[:80],
                "dir": project_root(directory),
                "project_id": project_id,
                "first": first,
                "last": last,
                "dispatches": dispatches,
            }
        )
    return {"sessions": out}


# ---- 跨团交接采集(二期)----

_DATE_RE = re.compile(r"\d{4}-\d{2}-\d{2}")


def _handoff_excluded(rel_posix):
    """排除规则:任何包含 history/snapshots/ 或列名目录成分的路径(正确性前提,非优化)。"""
    if "history/snapshots/" in rel_posix:
        return True
    return any(part in HANDOFF_EXCLUDED_PARTS for part in rel_posix.split("/"))


def _walk_named(base, maxdepth, names):
    """有界 find:base 下深度≤maxdepth、文件名在 names 内的相对 posix 路径(排除规则先行剪枝)。"""
    out = []

    def rec(dirpath, depth):
        try:
            entries = sorted(os.listdir(dirpath))
        except OSError:
            return
        for name in entries:
            rel = os.path.relpath(os.path.join(dirpath, name), base).replace(os.sep, "/")
            if _handoff_excluded(rel):
                continue
            full = os.path.join(dirpath, name)
            if os.path.isdir(full):
                if depth < maxdepth:
                    rec(full, depth + 1)
            elif name in names and depth <= maxdepth:
                out.append(rel)

    if os.path.isdir(base):
        rec(base, 1)
    return out


def _read_head(path, n=HANDOFF_HEAD_LINES):
    try:
        with open(path, encoding="utf-8", errors="replace") as f:
            return list(itertools.islice(f, n))
    except OSError:
        return []


def _strip_bold(s):
    s = s.strip()
    while s.startswith("**"):
        s = s[2:].strip()
    while s.endswith("**"):
        s = s[:-2].strip()
    return s


def _cut_paren(s):
    """键值取值主体:截「——」尾注→剥 ** 加粗→截首个全/半角括注;返回(主体, 括注)。"""
    s = _strip_bold(s.split("——")[0])
    m = re.match(r"([^（(]*)[（(]([^）)]*)[)）]?", s)
    if m:
        return _strip_bold(m.group(1)), m.group(2)
    return s, ""


def _first_date(text):
    m = _DATE_RE.search(text or "")
    return m.group(0) if m else None


def _stat_face(path):
    """(mtime ISO, mtime 日期);取不到返回 (None, None)。时间一律本地时区 ms_to_iso 风格。"""
    try:
        st = os.stat(path)
    except OSError:
        return None, None
    iso = datetime.datetime.fromtimestamp(st.st_mtime).isoformat(timespec="seconds")
    return iso, iso[:10]


def _cycle_date(name):
    """周期目录名内嵌日期:兼容 TEST-*-YYYYMMDD-*(temp 型)与裸 YYYY-MM-DD 前缀(CC Helper 型)。"""
    m = re.match(r"^(\d{4}-\d{2}-\d{2})", name)
    if m:
        return m.group(1)
    m = re.search(r"-(\d{4})(\d{2})(\d{2})-", name)
    if m:
        return "-".join(m.groups())
    return None


def _cycle_module(name):
    m = re.match(r"^TEST-(.+)-\d{8}-", name)
    return m.group(1) if m else ""


_VERDICT_WORDS = r"PASS|FAIL|BLOCKED|通过|不通过"


def parse_req_handoff(lines):
    """①需求交接:更新行(日期+括注,含评审结论)→梳理时间 blockquote(现状梳理型)→评审节复审行。"""
    for line in lines:
        m = re.match(r"^\s*(?:[-*>]\s*)*更新[:：]\s*(\d{4}-\d{2}-\d{2})\s*(?:[（(]([^）)]*)[)）])?", line)
        if m:
            date, note = m.group(1), m.group(2) or ""
            vm = re.search(r"评审[:：]?\s*\**\s*(%s)" % _VERDICT_WORDS, note)
            if vm:
                return {"status": "评审 %s(更新:%s)" % (vm.group(1), date),
                        "rule": "更新行+评审结论", "date": date}
            return {"status": _strip_bold(note) or "已更新(%s)" % date, "rule": "更新行", "date": date}
    for line in lines:
        m = re.match(r"^\s*>\s*梳理时间[:：]\s*(\d{4}-\d{2}-\d{2})\s*(?:[（(]([^）)]*)[)）])?", line)
        if m:
            rm = re.search(r"r(\d+)\s*更新", m.group(2) or "")
            stage = "现状梳理 r%s(未识别细态)" % rm.group(1) if rm else "现状梳理(未识别细态)"
            return {"status": "现状梳理(未识别)", "rule": "梳理时间 blockquote",
                    "date": m.group(1), "stage_status": stage}
    for i, line in enumerate(lines):
        tm = re.match(r"^#{2,4}\s*评审与走查状态[^0-9\n]*(\d{4}-\d{2}-\d{2})", line)
        if tm:
            for sub in lines[i + 1:i + 16]:
                vm = re.search(r"交付前复审[:：]?\s*\**\s*(%s)\**" % _VERDICT_WORDS, sub)
                if vm:
                    return {"status": "交付前复审:%s" % vm.group(1),
                            "rule": "评审节复审行", "date": tm.group(1)}
    return {"status": "未识别(见原文)", "rule": "-", "date": None}


def parse_dev_handoff(lines):
    """②开发交接:交付状态行(COMPLETE/PARTIAL/BLOCKED);日期取「日期:」值→cycle-id 内嵌日期→mtime。"""
    status = date = None
    for line in lines:
        if status is None:
            vm = re.match(r"^\s*(?:[-*>]\s*)*交付状态[:：]\s*\**\s*(COMPLETE|PARTIAL|BLOCKED)", line)
            if vm:
                status = vm.group(1)
        if date is None:
            dm = re.search(r"日期[:：]\s*(\d{4}-\d{2}-\d{2})", line)
            if dm:
                date = dm.group(1)
            else:
                cm = re.search(r"DEV-[A-Za-z0-9]+-(\d{4})(\d{2})(\d{2})-", line)
                if cm:
                    date = "-".join(cm.groups())
    return {"status": status or "未识别(见原文)", "rule": "交付状态行" if status else "-", "date": date}


def _state_face(kv, rule):
    """state.md 状态合成:status 原样保留;verdict 归一(pass/done/通过→通过,fail/不通过→不通过)。"""
    status = kv.get("status", ("", ""))[0]
    verdict, vparen = kv.get("verdict", ("", ""))
    norm = {"pass": "通过", "done": "通过", "通过": "通过",
            "fail": "不通过", "failed": "不通过", "不通过": "不通过"}.get(verdict.strip().lower())
    if not verdict:
        shown = "未出"
    elif norm and norm != verdict.strip():
        shown = "%s(%s)" % (verdict, norm)
    else:
        shown = verdict  # 已是归一词(如「不通过」)或目录外新词,原样展示
    return {"status": "status=%s;verdict=%s" % (status or "-", shown),
            "rule": rule, "date": _first_date(vparen)}


def parse_state(lines):
    """③state.md 两种格式按序尝试,命中即止:①单行管道键值(temp 型,｜或| 分隔);
    ②逐行键值(CC Helper 型,`: `/`= ` 均兼容,值两侧可能有 ** 加粗)。
    两分支均容忍行首/段首 `- `/`* ` 列表前缀。"""
    for line in lines:
        if ("｜" in line or "|" in line) and "=" in line:
            kv = {}
            for seg in re.split(r"[｜|]", line):
                m = re.match(r"\s*(?:[-*]\s*)?([A-Za-z_]+)\s*[=:：]\s*(.+?)\s*$", seg)
                if m:
                    kv[m.group(1)] = _cut_paren(m.group(2))
            if "status" in kv or "verdict" in kv:
                return _state_face(kv, "单行管道键值")
    kv = {}
    for line in lines:
        m = re.match(r"^(?:[-*]\s*)?(phase|status|verdict)\s*[=:：]\s*(.+?)\s*$", line)
        if m and m.group(1) not in kv:
            kv[m.group(1)] = _cut_paren(m.group(2))
    if "status" in kv or "verdict" in kv:
        return _state_face(kv, "逐行键值")
    return {"status": "未识别(见原文)", "rule": "-", "date": None}


def parse_acceptance(lines):
    """验收报告(约定件,两项目均未实测到):取结论行;首次遇到真实文件需人工核对。"""
    for line in lines:
        m = re.match(r"^\s*(?:[-*>]\s*)*(?:#+\s*)?(?:\*\*)?(结论|裁决|verdict)[:：]\s*(.+)$",
                     line, re.IGNORECASE)
        if m:
            val, _ = _cut_paren(m.group(2))
            return {"status": "结论:%s" % val, "rule": "验收结论行", "date": _first_date(line)}
    return {"status": "未识别(见原文)", "rule": "-", "date": None}


def _absent_note(dirpath, label, targets):
    if os.path.isdir(dirpath):
        return "扫描到 %s/,未发现 %s" % (label, targets)
    return "%s/ 不存在" % label


def _resolved(row):
    """细态识别成功=命中提取规则且非「现状梳理」(梳理时间只是文档自称基线,细态未识别)。"""
    return row["_rule"] != "-" and not row["status"].startswith("现状梳理")


def scan_project_handoff(root):
    """扫描一个项目根的 docs/,返回 (stages, artifacts, truncated);工件路径相对项目根。"""
    docs = os.path.join(root, "docs")
    req_dir = os.path.join(docs, "requirements")
    dev_dir = os.path.join(docs, "development")
    tst_dir = os.path.join(docs, "testing")
    groups = {"req": [], "dev": [], "test": []}

    def add(stage, kind, module, rel, parsed, afile):
        iso, mday = _stat_face(afile)
        if iso is None:
            return None
        row = {
            "stage": stage, "kind": kind, "module": module, "path": rel,
            "status": parsed["status"], "status_rule": parsed["rule"],
            "date": parsed["date"] or mday, "mtime": iso,
            "_mday": mday, "_rule": parsed["rule"],
            "_stage_status": parsed.get("stage_status") or parsed["status"],
        }
        groups[stage].append(row)
        return row

    # ①需求:docs/requirements 下 handoff.md(≤3 层)+ 顶层 WORKING-CONTEXT.md(存在性标志)
    req_handoffs = []
    for rel in _walk_named(req_dir, 3, ("handoff.md",)):
        module = rel.split("/")[0] if "/" in rel else ""
        row = add("req", "handoff", module, "docs/requirements/" + rel,
                  parse_req_handoff(_read_head(os.path.join(req_dir, rel))),
                  os.path.join(req_dir, rel))
        if row:
            req_handoffs.append(row)
    wc_ok = os.path.isfile(os.path.join(req_dir, "WORKING-CONTEXT.md"))
    if req_handoffs:
        # 主工件:顶层 handoff.md 优先(现状梳理型汇编件),否则取最新 mtime
        primary = next((r for r in req_handoffs if r["module"] == ""),
                       max(req_handoffs, key=lambda r: r["_mday"]))
        day = primary["date"] if _resolved(primary) else max(r["_mday"] for r in req_handoffs)
        req_stage = {"found": True, "status": primary["_stage_status"], "date": day,
                     "modules": sorted({r["module"] for r in req_handoffs if r["module"]})}
    elif wc_ok:
        _, day = _stat_face(os.path.join(req_dir, "WORKING-CONTEXT.md"))
        req_stage = {"found": True, "status": "已介入(WORKING-CONTEXT.md 在,无 handoff.md)",
                     "date": day, "modules": []}
    else:
        req_stage = {"found": False,
                     "note": _absent_note(req_dir, "docs/requirements", "handoff.md / WORKING-CONTEXT.md")}

    # ②开发:docs/development 下 handoff-dev.md(≤3 层)
    dev_handoffs = []
    for rel in _walk_named(dev_dir, 3, ("handoff-dev.md",)):
        module = rel.split("/")[0] if "/" in rel else ""
        row = add("dev", "handoff-dev", module, "docs/development/" + rel,
                  parse_dev_handoff(_read_head(os.path.join(dev_dir, rel))),
                  os.path.join(dev_dir, rel))
        if row:
            dev_handoffs.append(row)
    if dev_handoffs:
        primary = max(dev_handoffs, key=lambda r: r["_mday"])
        day = primary["date"] if _resolved(primary) else max(r["_mday"] for r in dev_handoffs)
        dev_stage = {"found": True, "status": primary["_stage_status"], "date": day,
                     "modules": sorted({r["module"] for r in dev_handoffs if r["module"]})}
    else:
        dev_stage = {"found": False,
                     "note": _absent_note(dev_dir, "docs/development", "handoff-dev.md")}

    # ③测试:cycles/<id>/{state.md,report.md} + acceptance-report.md + 三件套存在性 + E2E-BUG 计数
    cyc_root = os.path.join(tst_dir, "cycles")
    if os.path.isdir(cyc_root):
        try:
            cyc_names_ = sorted(os.listdir(cyc_root))
        except OSError:
            cyc_names_ = []
        for name in cyc_names_:
            cdir = os.path.join(cyc_root, name)
            if not os.path.isdir(cdir):
                continue
            sfile = os.path.join(cdir, "state.md")
            if os.path.isfile(sfile):
                parsed = parse_state(_read_head(sfile))
                # 日期链:verdict 括号内日期→cycle 目录名内嵌日期→(add 内)回退 mtime
                parsed["date"] = parsed["date"] or _cycle_date(name)
                add("test", "state", _cycle_module(name),
                    "docs/testing/cycles/%s/state.md" % name, parsed, sfile)
            rfile = os.path.join(cdir, "report.md")
            if os.path.isfile(rfile):  # 辅源:只记存在与路径,不解析正文(verdict 事实源在 state.md)
                add("test", "report", _cycle_module(name),
                    "docs/testing/cycles/%s/report.md" % name,
                    {"status": "辅源(汇编件,不解析)", "rule": "-", "date": _cycle_date(name)}, rfile)
    acc_file = os.path.join(tst_dir, "acceptance-report.md")
    if os.path.isfile(acc_file):
        add("test", "acceptance", "", "docs/testing/acceptance-report.md",
            parse_acceptance(_read_head(acc_file)), acc_file)
    trio = [n for n in ("test-plan.md", "test-cases.md", "coverage.md")
            if os.path.isfile(os.path.join(tst_dir, n))]
    bugs = 0
    bugs_dir = os.path.join(tst_dir, "bugs")
    if os.path.isdir(bugs_dir):
        try:
            bugs = sum(1 for f in os.listdir(bugs_dir)
                       if f.startswith("E2E-BUG-") and f.endswith(".md"))
        except OSError:
            bugs = 0

    test_rows = groups["test"]
    state_rows = [r for r in test_rows if r["kind"] == "state"]
    cycles = sorted({r["path"].split("/")[-2] for r in test_rows
                     if r["kind"] in ("state", "report")},
                    key=lambda n: (_cycle_date(n) or "", n), reverse=True)
    if state_rows:
        primary = max(state_rows, key=lambda r: r["_mday"])
        day = primary["date"] if _resolved(primary) else max(r["_mday"] for r in test_rows)
        test_stage = {"found": True, "status": primary["status"], "date": day,
                      "cycles": cycles, "bugs": bugs}
    elif test_rows or trio:
        bits = []
        if any(r["kind"] == "report" for r in test_rows):
            bits.append("仅 report.md 辅源")
        if any(r["kind"] == "acceptance" for r in test_rows):
            bits.append("acceptance-report 在")
        if trio:
            bits.append("三件套在")
        status = "已介入(%s,无周期 state.md)" % "、".join(bits) if bits else "已介入(无周期 state.md)"
        days = [r["_mday"] for r in test_rows] + [
            d for d in (_stat_face(os.path.join(tst_dir, n))[1] for n in trio) if d]
        test_stage = {"found": True, "status": status, "date": max(days) if days else None,
                      "cycles": cycles, "bugs": bugs}
    else:
        test_stage = {"found": False,
                      "note": _absent_note(tst_dir, "docs/testing", "state.md / report.md 等约定工件")}

    # 排序:阶段 req→dev→test;阶段内日期降序(新周期在前),同日 state 先于 report
    kind_order = {"handoff": 0, "handoff-dev": 0, "state": 0, "acceptance": 0, "report": 1}
    ordered = []
    for stage in ("req", "dev", "test"):
        rows = sorted(groups[stage], key=lambda r: (kind_order[r["kind"]], r["path"]))
        rows.sort(key=lambda r: r["date"] or "0000", reverse=True)
        ordered.extend(rows)
    truncated = len(ordered) > HANDOFF_ARTIFACT_CAP
    if truncated:
        ordered = ordered[:HANDOFF_ARTIFACT_CAP]
    artifacts = [{k: v for k, v in r.items() if not k.startswith("_")} for r in ordered]
    return {"req": req_stage, "dev": dev_stage, "test": test_stage}, artifacts, truncated


def collect_handoff(usage):
    """handoff 节:项目按 usage.projects(调用次数降序)发现,上限 8;--drift 时本节不生成。"""
    projects = []
    truncated = False
    for item in usage.get("projects", [])[:HANDOFF_MAX_PROJECTS]:
        root = item.get("id") or item.get("dir")
        if not root:
            continue
        stages, artifacts, trunc = scan_project_handoff(root)
        truncated = truncated or trunc
        projects.append({
            "root": root,
            "name": root.rstrip("/").rpartition("/")[2],
            "usage_calls": item.get("calls", 0),
            "last_use": item.get("last"),
            "stages": stages,
            "artifacts": artifacts,
        })
    return {
        "projects": projects,
        "scan": {
            "max_projects": HANDOFF_MAX_PROJECTS,
            "excluded": list(HANDOFF_EXCLUDED_MARKS),
            "per_project_artifact_cap": HANDOFF_ARTIFACT_CAP,
            "truncated": truncated,
        },
    }


def normalize_agent_name(agent):
    """--last-call 席位名归一为库侧完整名(zcode- 前缀)。

    mp-/fused-mp-/fused-android-/android-/fused-wx-miniprogram- 团前缀照旧归一
    (wx → "zcode-"+原名);裸短名(不带任何团前缀)返回 None,由调用方消歧拒绝——
    五团下同名短名分属不同席位,不再默认并入 mp 团。"""
    name = agent
    if name.startswith("zcode-"):
        return name
    if name.startswith("mp-"):
        return "zcode-fused-mp-" + name[3:]
    if name.startswith(("fused-mp-", "fused-android-", "fused-wx-miniprogram-")):
        return "zcode-" + name
    if name.startswith("android-"):
        return "zcode-fused-" + name
    return None


def load_seat_index(package_config_path=None, android_config_path=None,
                    wx_config_path=None):
    """--last-call 裸短名消歧索引:short → 排序后的库侧完整名列表(尽力而为)。

    mp 主配置缺失/损坏返回 None(算不出候选,调用方提示传完整名);
    android/wx 团缺失或解析失败仅该团缺席,不影响其余团候选。"""
    pkg_path = find_package_config(package_config_path)
    if not pkg_path or not os.path.exists(pkg_path):
        return None
    try:
        with open(pkg_path, encoding="utf-8") as f:
            pkg = json.load(f)
    except (OSError, ValueError):
        return None
    teams = dict(pkg.get("teams", {}))
    android_path = find_android_package_config(android_config_path)
    if android_path and os.path.exists(android_path):
        aspec, _err = load_android_spec(android_path)
        if aspec is not None:
            teams["android"] = aspec
    wx_path = find_wx_package_config(wx_config_path)
    if wx_path and os.path.exists(wx_path):
        wspec, _err, _missing = load_wx_spec(wx_path)
        if wspec is not None:
            teams["wx"] = wspec
    index = {}
    for team in TEAM_ORDER:
        spec = teams.get(team)
        if not spec:
            continue
        for key in spec.get("agents", {}):
            agent_name, short = seat_names(key)
            index.setdefault(short, []).append("zcode-" + agent_name)
    for names in index.values():
        names.sort()
    return index


def last_call(db, agent, seat_index=None):
    """--last-call:席位名归一后查该席位最近一次调用。

    裸短名(不带团前缀)不猜团:seat_index(尽力加载的五团席位索引)算得出候选
    则随错误列出完整名,算不出则提示传完整名;两种情况均 raise ValueError,
    由调用方以退出码 2 结束。"""
    name = normalize_agent_name(agent)
    if name is None:
        cands = (seat_index or {}).get(agent) or []
        if cands:
            raise ValueError(
                "--last-call 裸短名 %r 不带团前缀,五团候选:%s;请传完整席位名"
                % (agent, ", ".join(cands)))
        raise ValueError(
            "--last-call 裸短名 %r 不带团前缀,且无法从 package-config 算出候选;"
            "请传完整席位名(如 zcode-fused-mp-dev-qa)" % agent)
    if db is None:
        return {"found": False, "agent": name, "error": "db 不可用(文件不存在或无法打开)"}
    row = db.execute(
        "SELECT provider_id, model_id, status, started_at, duration_ms, error_message "
        "FROM model_usage WHERE agent = ? ORDER BY started_at DESC LIMIT 1",
        (name,),
    ).fetchone()
    if not row:
        return {"found": False, "agent": name}
    return {
        "found": True,
        "agent": name,
        "model": "%s/%s" % (row[0], row[1]),
        "status": row[2],
        "at": ms_to_iso(row[3]),
        "duration_ms": row[4],
        "error": (row[5] or "")[:200],
        "quota": quota_flag(row[5]),
    }


def main():
    home = os.path.expanduser("~")
    ap = argparse.ArgumentParser(description="fused-team-console 只读采集器")
    ap.add_argument("--out", help="输出 JSON 文件路径(默认 stdout)")
    ap.add_argument("--drift", action="store_true", help="只采集配置面与漂移(不查 sqlite)")
    ap.add_argument("--sessions", type=int, default=15, help="流转视图取最近 N 个主会话")
    ap.add_argument("--errors", type=int, default=5, help="每席位最近错误摘要条数")
    ap.add_argument("--last-call", metavar="AGENT", help="查某席位最近一次调用的模型")
    ap.add_argument("--db", default=os.path.join(home, ".zcode/cli/db/db.sqlite"))
    ap.add_argument("--agents-dir", default=os.path.join(home, ".zcode/agents"))
    ap.add_argument("--skills-dir", default=None,
                    help="各团 package-manifest.json 所在 skills 根(默认取 agents 目录同级 skills/;只读)")
    ap.add_argument(
        "--provider-config", default=os.path.join(home, ".zcode/v2/provider_config.json")
    )
    ap.add_argument(
        "--catalog-config", default=os.path.join(home, ".zcode/v2/config.json"),
        help="逐模型思考档目录(只读;仅取 reasoning 的 variants/defaultVariant 与 levels/defaultLevel)",
    )
    ap.add_argument("--package-config", default=None)
    ap.add_argument("--android-package-config", default=None,
                    help="安卓团 package-config.json(默认按脚本位置/家目录探测;缺失则该团缺席)")
    ap.add_argument("--wx-package-config", default=None,
                    help="小程序全流程团 package-config.json(默认按脚本位置/家目录探测;缺失则该团缺席)")
    args = ap.parse_args()

    # --last-call 只查 sqlite(供应用后自证生效,应随时可跑),不依赖 package-config,
    # 故先于 package-config 存在性检查处理;裸短名消歧候选尽力加载三份 config,
    # 加载失败只是少了候选提示,不影响查询本身
    if args.last_call:
        db = open_db_ro(args.db)
        try:
            seat_index = load_seat_index(args.package_config,
                                         args.android_package_config,
                                         args.wx_package_config)
            print(json.dumps(last_call(db, args.last_call, seat_index),
                             ensure_ascii=False, indent=2))
        except ValueError as e:
            print("错误:%s" % e, file=sys.stderr)
            return 2
        except sqlite3.DatabaseError as e:
            print("错误:db 读取失败(%s):%s" % (args.db, e), file=sys.stderr)
            return 2
        return 0

    if args.package_config and not os.path.exists(args.package_config):
        print("错误:--package-config 指定的文件不存在:%s" % args.package_config, file=sys.stderr)
        return 2

    pkg_path = find_package_config(args.package_config)
    if not pkg_path:
        print("错误:找不到 package-config.json,用 --package-config 指定", file=sys.stderr)
        return 2
    android_pkg_path = find_android_package_config(args.android_package_config)
    if args.android_package_config and not os.path.exists(args.android_package_config):
        print("错误:--android-package-config 指定的文件不存在:%s" % args.android_package_config,
              file=sys.stderr)
        return 2
    wx_pkg_path = find_wx_package_config(args.wx_package_config)
    if args.wx_package_config and not os.path.exists(args.wx_package_config):
        print("错误:--wx-package-config 指定的文件不存在:%s" % args.wx_package_config,
              file=sys.stderr)
        return 2
    if args.skills_dir is None:
        parent = os.path.dirname(os.path.abspath(args.agents_dir.rstrip("/")))
        args.skills_dir = os.path.join(parent, "skills")

    db = None if args.drift else open_db_ro(args.db)

    try:
        try:
            config_face = collect_config(pkg_path, android_pkg_path,
                                         args.agents_dir, args.skills_dir,
                                         wx_pkg_path)
        except (OSError, ValueError) as e:
            print("错误:package-config.json 读取/解析失败:%s" % e, file=sys.stderr)
            return 2
        data = {
            "generated_at": ms_to_iso(
                int(datetime.datetime.now().timestamp() * 1000)
            ),
            "paths": {
                "package_config": pkg_path,
                "android_package_config": android_pkg_path,
                "wx_package_config": wx_pkg_path,
                "agents_dir": args.agents_dir,
                "skills_dir": args.skills_dir,
                "db": None if db is None else args.db,
            },
            "config": config_face,
            "models": [],
        }
        if not args.drift:
            catalog = load_reasoning_catalog(args.catalog_config)
            data["models"] = collect_models(db, args.provider_config, config_face, catalog)
            usage = collect_usage(db, config_face, args.errors)
            data["usage"] = usage
            data["flow"] = collect_flow(db, args.sessions, config_face)
            data["handoff"] = collect_handoff(usage)

        text = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
        if args.out:
            with open(args.out, "w", encoding="utf-8") as f:
                f.write(text)
        else:
            print(json.dumps(data, ensure_ascii=False, indent=2))
        if db is not None:
            db.close()
    except sqlite3.DatabaseError as e:
        # OperationalError 的父类:同时覆盖 schema 不兼容与非 sqlite 文件两种失败
        print("错误:db 读取失败(文件不存在/非 sqlite/schema 不兼容,%s):%s" % (args.db, e), file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
