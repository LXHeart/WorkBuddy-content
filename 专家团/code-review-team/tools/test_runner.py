#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""test_runner —— 白名单内的受控测试执行工具

职责：在代码审查过程中，以受控方式执行测试、覆盖率、变异、集成、端到端、
      性能与安全扫描等命令，采集结构化执行结果，供专家团各成员基于**真实数据**
      出结论。

硬约束：
  * 只接受预先登记的白名单命令标识，绝不执行任意字符串
  * 不经过 shell（shell=False），不做路径拼接与变量展开
  * **需联网的命令默认拒绝**，仅在调用方显式传入 allow_network 时才允许执行
  * 不安装依赖、不写入被审查仓库
  * 单条命令强制超时，超时即终止并如实报告
  * 本地未安装的命令一律报「未找到」，降级为静态审查，不尝试下载

用法：
    python test_runner.py --root <仓库根目录> --command-key pytest [--timeout 300]
    python test_runner.py --list

依赖：Python 3.8+，仅标准库（被调用的测试框架需本地已安装）。
退出码：0 执行完成（无论通过与否）；2 拒绝执行；3 参数错误。
"""

import argparse
import json
import os
import shlex
import subprocess
import sys
import time

# 白名单：命令标识 → 规格。
#   argv     命令模板；"<PY>" 在执行时替换为当前解释器路径，其余为字面量，
#            不接受调用方传入额外参数，从根上杜绝命令注入
#   category 该命令对应的测试域，供报告归类
#   network  是否需要联网；为 True 时默认拒绝，须调用方显式授权
WHITELIST = {
    # ---- 单元 / 组件级 ----
    "pytest": {"argv": ["<PY>", "-m", "pytest", "-q"],
               "category": "单元", "network": False},
    "pytest_verbose": {"argv": ["<PY>", "-m", "pytest", "-v", "--tb=short"],
                       "category": "单元", "network": False},
    "npm_test": {"argv": ["npm", "test", "--silent"],
                 "category": "单元", "network": False},
    "jest": {"argv": ["npx", "--no-install", "jest", "--ci"],
             "category": "单元", "network": False},
    "vitest": {"argv": ["npx", "--no-install", "vitest", "run"],
               "category": "单元", "network": False},
    "go_test": {"argv": ["go", "test", "./..."],
                "category": "单元", "network": False},
    "go_test_race": {"argv": ["go", "test", "-race", "./..."],
                     "category": "单元", "network": False},
    "maven_test": {"argv": ["mvn", "-q", "test"],
                   "category": "单元", "network": False},
    "gradle_test": {"argv": ["gradle", "-q", "test"],
                    "category": "单元", "network": False},
    "dotnet_test": {"argv": ["dotnet", "test"],
                    "category": "单元", "network": False},
    "cargo_test": {"argv": ["cargo", "test"],
                   "category": "单元", "network": False},
    "rspec": {"argv": ["bundle", "exec", "rspec"],
              "category": "单元", "network": False},
    # ---- 覆盖率 / 变异（测试有效性度量） ----
    "pytest_cov": {"argv": ["<PY>", "-m", "pytest", "--cov=.", "-q"],
                   "category": "覆盖率", "network": False},
    "coverage_report": {"argv": ["<PY>", "-m", "coverage", "report", "-m"],
                        "category": "覆盖率", "network": False},
    "mutation": {"argv": ["<PY>", "-m", "mutmut", "run"],
                 "category": "变异", "network": False},
    # ---- 集成 / 契约 / 端到端 ----
    "pytest_integration": {"argv": ["<PY>", "-m", "pytest", "-q",
                                    "-m", "integration"],
                           "category": "集成", "network": False},
    "playwright_test": {"argv": ["npx", "--no-install", "playwright", "test"],
                        "category": "端到端", "network": False},
    "cypress_run": {"argv": ["npx", "--no-install", "cypress", "run"],
                    "category": "端到端", "network": False},
    "pact_verify": {"argv": ["npx", "--no-install", "pact", "verify"],
                    "category": "契约", "network": True},
    # ---- 安全（静态扫描可离线；依赖库漏洞库需联网） ----
    "bandit": {"argv": ["<PY>", "-m", "bandit", "-r", ".", "-q"],
               "category": "安全", "network": False},
    "semgrep": {"argv": ["semgrep", "--config", "auto", "--error"],
                "category": "安全", "network": True},
    "pip_audit": {"argv": ["<PY>", "-m", "pip_audit",
                           "--progress-spinner", "off"],
                  "category": "安全", "network": True},
    "npm_audit": {"argv": ["npm", "audit", "--json"],
                  "category": "安全", "network": True},
    "safety_check": {"argv": ["<PY>", "-m", "safety", "check"],
                     "category": "安全", "network": True},
    "trivy_fs": {"argv": ["trivy", "fs", "--quiet", "."],
                 "category": "安全", "network": True},
    # ---- 性能（需目标环境，默认拒绝） ----
    "locust": {"argv": ["<PY>", "-m", "locust", "--headless",
                        "-u", "10", "-r", "2", "-t", "30s"],
               "category": "性能", "network": True},
}

MAX_TIMEOUT_S = 900
OUTPUT_TAIL_CHARS = 4000


def build_argv(command_key, timeout_s=300):
    """把白名单标识展开为 argv 列表。

    Returns:
        (argv, error)：成功时 error 为 None；失败时 argv 为 None。
    """
    if not isinstance(command_key, str) or not command_key.strip():
        return None, "command_key 为空，必须指定白名单中的命令标识"
    key = command_key.strip()
    if key not in WHITELIST:
        allowed = ", ".join(sorted(WHITELIST))
        return None, f"命令标识「{key}」不在白名单内。允许的标识：{allowed}"

    try:
        timeout_s = int(timeout_s)
    except (TypeError, ValueError):
        return None, "timeout_s 必须是整数秒"
    if timeout_s <= 0 or timeout_s > MAX_TIMEOUT_S:
        return None, f"timeout_s 必须在 1~{MAX_TIMEOUT_S} 秒之间，收到 {timeout_s}"

    argv = [sys.executable if a == "<PY>" else a
            for a in WHITELIST[key]["argv"]]
    return argv, None


def is_network_command(command_key):
    """判断该标识是否需要联网执行；未知标识返回 False"""
    key = str(command_key or "").strip()
    return bool(WHITELIST.get(key, {}).get("network"))


def run(root, command_key, timeout_s=300, allow_network=False):
    """在受控条件下执行白名单命令并采集结果。

    Args:
        root: 仓库根目录，命令以其为工作目录
        command_key: 白名单命令标识
        timeout_s: 单条命令超时秒数（1~900）
        allow_network: 是否授权执行需联网的命令（默认 False = 拒绝）

    Returns:
        dict: {ok, command_key, category, command, returncode, duration_s,
               passed, failed, stdout_tail, reason}
    """
    argv, err = build_argv(command_key, timeout_s)
    if err:
        return {"ok": False, "command_key": command_key, "command": None,
                "returncode": None, "duration_s": 0.0,
                "stdout_tail": "", "reason": err,
                "hint": "改用白名单内的命令标识；不要传入自定义命令字符串"}

    category = WHITELIST[str(command_key).strip()]["category"]

    if is_network_command(command_key) and not allow_network:
        return {"ok": False, "command_key": command_key, "category": category,
                "command": argv, "returncode": None, "duration_s": 0.0,
                "stdout_tail": "",
                "reason": f"命令「{command_key}」需要联网执行，未获授权不得运行",
                "hint": "该类命令须用户显式授权（allow_network=True）后方可执行；"
                        "未授权时该维度标注「未能实测」，降级为静态审查与测试设计"}

    if not root or not os.path.isdir(root):
        return {"ok": False, "command_key": command_key, "category": category,
                "command": argv,
                "returncode": None, "duration_s": 0.0, "stdout_tail": "",
                "reason": f"仓库根目录不可用：{root}",
                "hint": "确认路径存在且为目录后再执行"}

    argv = list(argv)
    timeout_s = int(timeout_s)
    started = time.time()
    try:
        proc = subprocess.run(
            argv, cwd=root, capture_output=True, text=True,
            encoding="utf-8", errors="replace", timeout=timeout_s, shell=False)
    except subprocess.TimeoutExpired:
        return {"ok": False, "command_key": command_key, "category": category,
                "command": argv,
                "returncode": None, "duration_s": round(time.time() - started, 2),
                "stdout_tail": "",
                "reason": f"命令执行超时（>{timeout_s}s），已终止",
                "hint": "该维度标注「未能实测」，降级为静态审查，不要改写命令重试"}
    except FileNotFoundError as exc:
        return {"ok": False, "command_key": command_key, "category": category,
                "command": argv,
                "returncode": None, "duration_s": round(time.time() - started, 2),
                "stdout_tail": "",
                "reason": f"可执行文件未找到：{exc}",
                "hint": "本地缺少该测试框架，该维度标注「未能实测」并说明缺什么；"
                        "不安装依赖、不联网下载"}
    except OSError as exc:
        return {"ok": False, "command_key": command_key, "category": category,
                "command": argv,
                "returncode": None, "duration_s": round(time.time() - started, 2),
                "stdout_tail": "",
                "reason": f"执行失败：{type(exc).__name__}: {exc}",
                "hint": "检查执行权限与工作目录后重试"}

    out = (proc.stdout or "") + (proc.stderr or "")
    passed, failed = _parse_summary(out)
    return {
        "ok": True,
        "command_key": command_key,
        "category": category,
        "command": argv,
        "returncode": proc.returncode,
        "duration_s": round(time.time() - started, 2),
        "passed": passed,
        "failed": failed,
        "stdout_tail": out[-OUTPUT_TAIL_CHARS:],
        "reason": "" if proc.returncode == 0 else f"命令以非零退出码 {proc.returncode} 结束",
    }


def _parse_summary(text):
    """从测试输出尾部解析 passed/failed 数量；解析不到返回 (None, None)"""
    import re
    passed = failed = None
    for line in reversed(text.splitlines()[-40:]):
        if passed is None:
            m = re.search(r"(\d+)\s+passed", line)
            if m:
                passed = int(m.group(1))
        if failed is None:
            m = re.search(r"(\d+)\s+(?:failed|error)", line)
            if m:
                failed = int(m.group(1))
        if passed is not None and failed is not None:
            break
    return passed, failed


def describe_whitelist():
    """返回白名单摘要（标识 → 命令字符串），供报告与自测使用"""
    return {k: " ".join(shlex.quote(a) for a in v["argv"])
            for k, v in WHITELIST.items()}


def describe_whitelist_detailed():
    """返回白名单明细（含测试域与是否联网），供主理人做执行档判断"""
    return {k: {"category": v["category"], "network": v["network"],
                "command": " ".join(shlex.quote(a) for a in v["argv"])}
            for k, v in WHITELIST.items()}


def main():
    ap = argparse.ArgumentParser(description="白名单内的受控测试执行")
    ap.add_argument("--root", help="仓库根目录")
    ap.add_argument("--command-key",
                    help="白名单命令标识，如 pytest / pytest_cov / mutation")
    ap.add_argument("--timeout", type=int, default=300, help="超时秒数（默认 300）")
    ap.add_argument("--allow-network", action="store_true",
                    help="显式授权执行需联网的命令（默认拒绝）")
    ap.add_argument("--list", action="store_true",
                    help="列出白名单命令明细后退出")
    args = ap.parse_args()

    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except (AttributeError, OSError):
        pass

    if args.list:
        print(json.dumps(describe_whitelist_detailed(),
                         ensure_ascii=False, indent=2))
        return 0

    if not args.root or not args.command_key:
        print("参数错误：必须提供 --root 与 --command-key（或使用 --list）",
              file=sys.stderr)
        return 3

    result = run(args.root, args.command_key, args.timeout,
                 allow_network=args.allow_network)
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0 if result.get("ok") else 2


if __name__ == "__main__":
    sys.exit(main())
