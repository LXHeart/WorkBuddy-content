#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""repo_scanner —— 代码仓库只读基线探测工具

职责：只读扫描一个代码仓库，产出「代码基线档案」，供代码审查专家团各成员使用。

硬约束：
  * 全程只读——不创建、不修改、不删除任何文件
  * 不联网、不安装依赖，仅使用 Python 标准库
  * 不执行被扫描仓库内的任何脚本

用法：
    python repo_scanner.py --root <仓库根目录> [--max-files 20000] [--json out.json]

依赖：Python 3.8+，仅标准库。
退出码：0 扫描成功；2 路径不可用；3 参数错误。
"""

import argparse
import json
import os
import sys
from datetime import datetime, timezone

# 扫描时跳过的目录（避免把依赖目录和构建产物算进代码量）
SKIP_DIRS = {
    ".git", ".hg", ".svn", "node_modules", "__pycache__", ".venv", "venv",
    "env", "dist", "build", "target", "vendor", "coverage", ".pytest_cache",
    ".mypy_cache", ".ruff_cache", ".tox", ".idea", ".vscode", ".next", "out",
}

# 扩展名 → 语言
LANG_BY_EXT = {
    ".py": "Python", ".js": "JavaScript", ".jsx": "JavaScript",
    ".ts": "TypeScript", ".tsx": "TypeScript", ".java": "Java",
    ".kt": "Kotlin", ".go": "Go", ".rs": "Rust", ".rb": "Ruby",
    ".php": "PHP", ".cs": "C#", ".cpp": "C++", ".cc": "C++", ".cxx": "C++",
    ".c": "C", ".h": "C/C++ Header", ".hpp": "C/C++ Header",
    ".swift": "Swift", ".m": "Objective-C", ".scala": "Scala",
    ".sh": "Shell", ".sql": "SQL", ".vue": "Vue", ".dart": "Dart",
}

# 测试文件识别
TEST_DIR_NAMES = {"test", "tests", "__tests__", "spec", "specs", "features"}

# 依赖清单文件
DEPENDENCY_FILES = {
    "requirements.txt", "requirements-dev.txt", "pyproject.toml", "setup.py",
    "setup.cfg", "Pipfile", "poetry.lock", "package.json", "pom.xml",
    "build.gradle", "build.gradle.kts", "go.mod", "Cargo.toml", "Gemfile",
    "composer.json", "packages.config",
}

# 测试框架识别信号：信号词 → 框架名
FRAMEWORK_SIGNALS = [
    ("pytest", "pytest"), ("unittest", "unittest"), ("nose2", "nose2"),
    ("tox", "tox"), ("jest", "Jest"), ("mocha", "Mocha"),
    ("vitest", "Vitest"), ("jasmine", "Jasmine"), ("karma", "Karma"),
    ("junit", "JUnit"), ("testng", "TestNG"), ("mockito", "Mockito"),
    ("rspec", "RSpec"), ("minitest", "Minitest"), ("phpunit", "PHPUnit"),
    ("behave", "behave"), ("pytest-bdd", "pytest-bdd"), ("cucumber", "Cucumber"),
    ("serenity", "Serenity BDD"), ("specflow", "SpecFlow"),
]

# CI 配置识别
CI_SIGNALS = [
    (".github/workflows", "GitHub Actions"),
    (".gitlab-ci.yml", "GitLab CI"),
    (".travis.yml", "Travis CI"),
    ("Jenkinsfile", "Jenkins"),
    ("azure-pipelines.yml", "Azure Pipelines"),
    (".circleci/config.yml", "CircleCI"),
    ("bitbucket-pipelines.yml", "Bitbucket Pipelines"),
    (".drone.yml", "Drone"),
]

# 覆盖率配置识别
COVERAGE_SIGNALS = [
    ".coveragerc", "coverage.json", "codecov.yml", ".codecov.yml",
    "jest.config.js", "jest.config.ts", "vitest.config.ts", "sonar-project.properties",
]

# 流程度量相关文件
PROCESS_SIGNALS = [
    "CONTRIBUTING.md", "TESTING.md", "docs/qa.md", "docs/testing.md",
    "CODEOWNERS", "CHANGELOG.md", "SECURITY.md", "docs/quality.md",
]


def _norm(rel):
    """统一相对路径分隔符，保证跨平台输出一致"""
    return rel.replace("\\", "/")


def _read_text(path, limit=200000):
    """安全读取文本文件前若干字节；失败返回空串，不抛异常"""
    try:
        with open(path, "r", encoding="utf-8", errors="ignore") as f:
            return f.read(limit)
    except OSError:
        return ""


def _is_test_file(rel_path, name):
    """判断是否为测试文件：位于测试目录，或文件名带 test/spec 约定"""
    parts = rel_path.split("/")
    if any(p.lower() in TEST_DIR_NAMES for p in parts[:-1]):
        return True
    low = name.lower()
    return (
        low.startswith("test_") or low.endswith("_test.py")
        or low.endswith(".test.js") or low.endswith(".test.ts")
        or low.endswith(".spec.js") or low.endswith(".spec.ts")
        or low.endswith("_test.go") or low.endswith("test.java")
        or low.endswith("tests.cs") or low.endswith("_spec.rb")
    )


def scan(root, max_files=20000):
    """只读扫描仓库，返回基线档案字典。

    Args:
        root: 仓库根目录（绝对或相对路径）
        max_files: 扫描文件数上限，超出即截断并置 truncated=True

    Returns:
        dict: 基线档案；路径不可用时返回 {"ok": False, "error": ...}
    """
    if not root or not str(root).strip():
        return {"ok": False, "error": "未提供仓库根目录（root 为空）",
                "hint": "请传入有效的仓库根目录绝对路径"}

    root = os.path.abspath(os.path.expanduser(str(root)))
    if not os.path.exists(root):
        return {"ok": False, "error": f"路径不存在：{root}",
                "hint": "确认路径拼写、挂载点与访问权限后重试"}
    if not os.path.isdir(root):
        return {"ok": False, "error": f"路径不是目录：{root}",
                "hint": "repo_scanner 需要一个仓库根目录，而不是单个文件"}

    languages = {}
    file_index = []
    test_files = []
    source_files = 0
    other_files = 0
    truncated = False

    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = [d for d in dirnames if d not in SKIP_DIRS
                       and not d.startswith(".")]
        for fn in filenames:
            if len(file_index) >= max_files:
                truncated = True
                break
            full = os.path.join(dirpath, fn)
            rel = _norm(os.path.relpath(full, root))
            file_index.append(rel)
            ext = os.path.splitext(fn)[1].lower()
            lang = LANG_BY_EXT.get(ext)
            if lang:
                languages[lang] = languages.get(lang, 0) + 1
                source_files += 1
            else:
                other_files += 1
            if _is_test_file(rel, fn):
                test_files.append(rel)
        if truncated:
            break

    # 依赖文件与依赖内容（用于识别测试框架）
    dep_files = [f for f in file_index
                 if os.path.basename(f) in DEPENDENCY_FILES]
    dep_text = ""
    for rel in dep_files[:20]:
        dep_text += _read_text(os.path.join(root, rel)) + "\n"

    frameworks = []
    haystack = dep_text.lower()
    for signal, label in FRAMEWORK_SIGNALS:
        if signal in haystack and label not in frameworks:
            frameworks.append(label)
    if any(f.endswith("_test.go") for f in file_index):
        if "Go testing" not in frameworks:
            frameworks.append("Go testing")
    if any(f.startswith("test_") or f.endswith("_test.py") for f in file_index):
        if "pytest" not in frameworks and "unittest" not in frameworks:
            frameworks.append("pytest/unittest（按文件命名推断）")

    # CI 配置
    ci = []
    joined = "\n".join(file_index)
    for signal, label in CI_SIGNALS:
        if signal in joined and label not in ci:
            ci.append(label)

    coverage_cfg = [f for f in file_index
                    if os.path.basename(f) in COVERAGE_SIGNALS]
    process_files = [f for f in file_index
                     if _norm(f) in PROCESS_SIGNALS]

    feature_files = [f for f in file_index if f.lower().endswith(".feature")]
    step_dirs = [d for d in ("steps", "step_definitions", "features/steps")
                 if os.path.isdir(os.path.join(root, d))]

    # 语言按文件数降序
    lang_sorted = dict(sorted(languages.items(), key=lambda kv: -kv[1]))

    return {
        "ok": True,
        "root": root,
        "scanned_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "total_files": len(file_index),
        "source_files": source_files,
        "other_files": other_files,
        "truncated": truncated,
        "max_files": max_files,
        "languages": lang_sorted,
        "primary_language": next(iter(lang_sorted), None),
        "test_frameworks": frameworks,
        "test_files": sorted(test_files)[:500],
        "test_file_count": len(test_files),
        "feature_files": sorted(feature_files)[:200],
        "gherkin_step_dirs": step_dirs,
        "dependency_files": sorted(dep_files),
        "ci_systems": ci,
        "coverage_configs": sorted(coverage_cfg),
        "process_documents": sorted(process_files),
        "notes": _build_notes(truncated, source_files, test_files, feature_files),
    }


def _build_notes(truncated, source_files, test_files, feature_files):
    """生成给主理人看的口径提示，避免下游把「没扫到」读成「不存在」"""
    notes = []
    if truncated:
        notes.append("扫描已达文件数上限，结果为截断样本，结论需标注抽样范围")
    if source_files == 0:
        notes.append("未识别到已知语言的源码文件，请确认路径是否正确")
    if not test_files:
        notes.append("未识别到测试文件——这是「未找到」而非「不存在」，"
                     "需人工确认测试目录命名规则")
    if not feature_files:
        notes.append("未发现 .feature 文件，无法判断项目是否采用 Gherkin/BDD")
    return notes


def main():
    ap = argparse.ArgumentParser(
        description="只读扫描代码仓库，输出代码基线档案")
    ap.add_argument("--root", required=True, help="仓库根目录")
    ap.add_argument("--max-files", type=int, default=20000,
                    help="扫描文件数上限（默认 20000）")
    ap.add_argument("--json", help="将结果写入指定 JSON 文件")
    args = ap.parse_args()

    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except (AttributeError, OSError):
        pass

    if args.max_files <= 0:
        print("参数错误：--max-files 必须为正整数", file=sys.stderr)
        return 3

    try:
        result = scan(args.root, args.max_files)
    except Exception as exc:  # 兜底：任何未预期异常都要给出可读提示
        print(f"扫描失败：{type(exc).__name__}: {exc}", file=sys.stderr)
        return 2

    text = json.dumps(result, ensure_ascii=False, indent=2)
    if args.json:
        with open(args.json, "w", encoding="utf-8") as f:
            f.write(text)
        print(f"基线档案已写入：{args.json}")
    else:
        print(text)

    return 0 if result.get("ok") else 2


if __name__ == "__main__":
    sys.exit(main())
