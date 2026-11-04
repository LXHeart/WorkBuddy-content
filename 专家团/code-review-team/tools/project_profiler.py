#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""project_profiler —— 项目关键信息只读提取工具

职责：在代码审查开始前，只读读取项目的关键信息文件（README、依赖清单、
      入口文件、目录结构、文档、CI 配置），产出一份「项目画像」，供主理人
      回答三个问题：这个项目是做什么的、应当如何测、质量目标是什么。
      同时产出「测试类型矩阵」——按资产存在性识别 20 类测试（功能层次 /
      功能保障 / 非功能 / 度量与流程四大类），标出哪些有资产、哪些未发现，
      供主理人做覆盖缺口分析。
      它是「先分析、后测试」的前置工具——没有项目画像，不允许启动测试。

硬约束：
  * 全程只读——不创建、不修改、不删除任何文件
  * 不联网、不安装依赖，仅使用 Python 标准库
  * 不执行被扫描仓库内的任何脚本
  * 单个关键文件读取有字节上限，超长即截断并在 notes 中标注

用法：
    python project_profiler.py --root <仓库根目录> [--max-read-bytes 20000] [--json out.json]
    python project_profiler.py --list-key-files

依赖：Python 3.8+，仅标准库。
退出码：0 成功；2 路径不可用；3 参数错误。
"""

import argparse
import json
import os
import re
import sys
from datetime import datetime, timezone

# 扫描时跳过的目录（与 repo_scanner 口径一致）
SKIP_DIRS = {
    ".git", ".hg", ".svn", "node_modules", "__pycache__", ".venv", "venv",
    "env", "dist", "build", "target", "vendor", "coverage", ".pytest_cache",
    ".mypy_cache", ".ruff_cache", ".tox", ".idea", ".vscode", ".next", "out",
}

README_CANDIDATES = [
    "README.md", "README.rst", "README.txt", "README", "readme.md",
    "Readme.md", "README.markdown",
]

MANIFEST_FILES = [
    "package.json", "pyproject.toml", "setup.py", "setup.cfg", "requirements.txt",
    "requirements-dev.txt", "Pipfile", "poetry.lock", "pom.xml", "build.gradle",
    "build.gradle.kts", "go.mod", "Cargo.toml", "Gemfile", "composer.json",
]

DOC_FILES = [
    "CONTRIBUTING.md", "TESTING.md", "ARCHITECTURE.md", "DESIGN.md",
    "CHANGELOG.md", "SECURITY.md", "CODEOWNERS", "docs/index.md",
    "docs/README.md", "docs/architecture.md", "docs/testing.md", "docs/qa.md",
    "docs/quality.md",
]

ENTRY_CANDIDATES = [
    "main.py", "app.py", "manage.py", "wsgi.py", "asgi.py", "cli.py", "run.py",
    "index.js", "index.ts", "server.js", "main.go", "main.rs", "Main.java",
    "src/main.py", "src/app.py", "src/index.js", "src/index.ts", "src/main.ts",
    "src/main.go", "src/main/java/Main.java", "cmd/main.go", "app/main.py",
]

CI_FILES = [
    ".github/workflows", ".gitlab-ci.yml", ".travis.yml", "Jenkinsfile",
    "azure-pipelines.yml", ".circleci/config.yml", "bitbucket-pipelines.yml",
    ".drone.yml",
]

DOCKER_FILES = ["Dockerfile", "docker-compose.yml", "docker-compose.yaml",
                ".dockerignore", "Makefile"]

# 框架信号 → 推断的项目类型
SERVICE_SIGNALS = ["fastapi", "flask", "django", "spring", "gin-gonic",
                   "express", "koa", "nest", "rails", "laravel", "actix",
                   "tornado", "sanic", "aiohttp"]
FRONTEND_SIGNALS = ["react", "vue", "next", "nuxt", "svelte", "angular",
                    "vite", "webpack", "tailwind"]
DATA_SIGNALS = ["pandas", "numpy", "scikit-learn", "torch", "tensorflow",
                "jupyter", "notebook", "matplotlib"]
LIB_SIGNALS = ["lib", "sdk", "toolkit", "utils", "common"]

MAX_SUMMARY_CHARS = 300

# 建立文件索引时的文件数上限，超出即截断并标注
MAX_INDEX_FILES = 20000

# ---- 20 类测试的「资产存在性」识别规则 ----
# 每类字段：category 四大归类 / dirs 目录名 / files 精确文件名 /
#           exts 扩展名 / name_contains 文件名子串 / name_words 文件名词边界 /
#           deps 依赖关键词 / manual 是否必须人工确认（无法靠静态资产判定）
#
# name_contains vs name_words 的选择：
#   * name_contains：特征鲜明的长串（如 test_、load_test、security_test），
#     子串命中即可，误报风险低。
#   * name_words：**短词或易撞词**（如 perf / compat / metrics / integration），
#     必须按词边界匹配，否则会被「performance-xxx.md」这类无关文件名误命中。
#   两者均只在**文件名（basename）**上匹配，且只在**测试语境**下采信
#   （见 TEST_CONTEXT_DIRS / TEST_FILE_SIGNS），不扫描整条相对路径。
TEST_TYPE_SIGNALS = [
    {"type": "单元测试", "category": "功能层次",
     "dirs": ["test", "tests", "__tests__", "spec", "specs"],
     "name_contains": ["test_", "_test.", ".test.", ".spec.", "_spec."],
     "deps": ["pytest", "unittest", "nose", "jest", "junit", "testng",
              "mocha", "vitest", "rspec", "phpunit", "xunit"],
     "manual": False},
    {"type": "集成测试", "category": "功能层次",
     "dirs": ["integration", "integration_tests", "itests"],
     "name_words": ["integration", "it_"],
     "deps": ["testcontainers", "supertest", "rest-assured", "docker-compose",
              "spring-boot-starter-test", "httpx", "requests"],
     "manual": False},
    {"type": "契约测试", "category": "功能层次",
     "dirs": ["pacts", "contract", "contracts"],
     "exts": [".pact"],
     "name_words": ["pact", "contract"],
     "deps": ["pactflow", "pact-python", "spring-cloud-contract", "pactum",
              "dredd", "pact"],
     "manual": False},
    {"type": "系统/端到端", "category": "功能层次",
     "dirs": ["e2e", "end2end", "cypress", "playwright"],
     "name_contains": ["e2e", "end2end", "end_to_end"],
     "deps": ["cypress", "playwright", "selenium", "puppeteer", "webdriverio",
              "testcafe", "nightwatch", "codeceptjs"],
     "manual": False},
    {"type": "验收 UAT", "category": "功能层次",
     "dirs": ["uat", "acceptance"],
     "name_words": ["uat", "acceptance"],
     "deps": ["behave", "cucumber", "specflow", "serenity", "fitnesse",
              "robotframework", "pytest-bdd"],
     "manual": False},
    {"type": "冒烟测试", "category": "功能保障",
     "dirs": ["smoke"],
     "name_contains": ["smoke"],
     "deps": ["smoke"],
     "manual": False},
    {"type": "回归测试", "category": "功能保障",
     "dirs": ["regression"],
     "name_contains": ["regression"],
     "deps": ["regression"],
     "manual": False},
    {"type": "接口 API 测试", "category": "功能保障",
     "dirs": ["api", "api_tests"],
     "name_contains": ["api_test", "test_api", "api_spec", "openapi", "swagger"],
     "deps": ["supertest", "rest-assured", "postman", "newman", "schemathesis",
              "dredd", "spring-restdocs", "swagger", "openapi"],
     "manual": False},
    {"type": "探索性测试", "category": "功能保障",
     "dirs": ["exploratory"],
     "name_contains": ["exploratory", "session_based"],
     "deps": [],
     "manual": True},
    {"type": "性能测试", "category": "非功能",
     "dirs": ["perf", "performance", "benchmark", "benchmarks", "load"],
     "exts": [".jmx"],
     "name_contains": ["load_test", "stress", "gatling"],
     "name_words": ["perf", "benchmark"],
     "deps": ["locust", "jmeter", "k6", "gatling", "vegeta", "wrk",
              "artillery", "pytest-benchmark", "tsung"],
     "manual": False},
    {"type": "安全测试", "category": "非功能",
     "dirs": ["security", "sec"],
     "name_contains": ["security_test", "sast", "dast", "pentest", "vuln"],
     "deps": ["bandit", "semgrep", "safety", "pip-audit", "snyk", "trivy",
              "grype", "owasp", "zap", "dependabot", "renovate", "gosec",
              "brakeman", "sonarqube"],
     "manual": False},
    {"type": "兼容性测试", "category": "非功能",
     "dirs": ["compat", "compatibility"],
     "name_contains": ["crossbrowser", "browser_matrix"],
     "name_words": ["compat"],
     "deps": ["browserstack", "saucelabs", "lambdatest", "karma"],
     "manual": False},
    {"type": "可用性测试", "category": "非功能",
     "dirs": ["usability"],
     "name_contains": ["usability", "ux_test"],
     "deps": [],
     "manual": True},
    {"type": "无障碍测试", "category": "非功能",
     "dirs": ["a11y", "accessibility"],
     "name_contains": ["a11y", "accessib"],
     "name_words": ["axe"],
     "deps": ["axe-core", "pa11y", "lighthouse", "cypress-axe", "jest-axe",
              "eslint-plugin-jsx-a11y", "wcag"],
     "manual": False},
    {"type": "可靠性测试", "category": "非功能",
     "dirs": ["chaos", "reliability", "fault"],
     "name_contains": ["chaos", "failover", "recovery", "resilience",
                       "fault_injection"],
     "deps": ["chaosmonkey", "chaos-mesh", "litmus", "toxiproxy", "pumba",
              "gremlin", "chaostoolkit"],
     "manual": False},
    {"type": "测试覆盖率", "category": "度量与流程",
     "files": [".coveragerc", "codecov.yml", ".codecov.yml",
               "sonar-project.properties"],
     "name_contains": ["coverage"],
     "deps": ["coverage", "codecov", "nyc", "istanbul", "jacoco", "coveralls"],
     "manual": False},
    {"type": "变异测试", "category": "度量与流程",
     "dirs": ["mutation"],
     "name_contains": ["mutation", "mutmut", "stryker", "pitest"],
     "deps": ["mutmut", "cosmic-ray", "stryker", "pitest", "mutatest"],
     "manual": False},
    {"type": "QA 流程", "category": "度量与流程",
     "files": ["CONTRIBUTING.md", "TESTING.md", "SECURITY.md", "CODEOWNERS",
               "docs/qa.md", "docs/testing.md"],
     "dirs": [".github/ISSUE_TEMPLATE"],
     "name_contains": [],
     "deps": [],
     "manual": False},
    {"type": "质量指标", "category": "度量与流程",
     "files": ["sonar-project.properties", "codecov.yml", ".codecov.yml",
               "docs/quality.md"],
     "name_contains": ["quality_report"],
     "name_words": ["metrics"],
     "deps": ["sonarqube", "sonar", "codecov", "coveralls", "datadog"],
     "manual": False},
    {"type": "代码审查与整洁度", "category": "度量与流程",
     "files": [".eslintrc", ".eslintrc.js", ".eslintrc.json", ".eslintrc.yml",
               "eslint.config.js", ".flake8", ".pylintrc", "ruff.toml",
               ".ruff.toml", ".editorconfig", ".prettierrc", "checkstyle.xml",
               ".rubocop.yml", ".golangci.yml", "detekt.yml"],
     "name_contains": [],
     "deps": ["eslint", "prettier", "flake8", "pylint", "ruff", "black",
              "checkstyle", "spotbugs", "rubocop", "golangci", "stylelint",
              "detekt"],
     "manual": False},
]

# ---- 文件名词类信号的「测试语境」闸门 ----
# 目录名命中即视为测试语境（任一层目录名匹配即可）
TEST_CONTEXT_DIRS = frozenset({
    "test", "tests", "__tests__", "spec", "specs", "testing",
    "integration", "integration_tests", "itests", "pacts", "contract",
    "contracts", "e2e", "end2end", "cypress", "playwright", "uat",
    "acceptance", "smoke", "regression", "api", "api_tests", "exploratory",
    "perf", "performance", "benchmark", "benchmarks", "load", "security",
    "sec", "compat", "compatibility", "usability", "a11y", "accessibility",
    "chaos", "reliability", "fault", "mutation", "quality",
})

# 文件名自带的测试命名特征（命中即视为测试语境）
TEST_FILE_SIGNS = ("test_", "_test.", ".test.", ".spec.", "_spec.",
                   ".specs.", "_specs.")


def _norm(rel):
    """统一相对路径分隔符，保证跨平台输出一致"""
    return rel.replace("\\", "/")


def _read_text(path, limit=20000):
    """安全读取文本文件前若干字节；失败返回空串，不抛异常"""
    try:
        with open(path, "r", encoding="utf-8", errors="ignore") as f:
            return f.read(limit)
    except OSError:
        return ""


def _is_dir(root, rel):
    return os.path.isdir(os.path.join(root, rel.replace("/", os.sep)))


def _first_meaningful_paragraph(text, max_chars=MAX_SUMMARY_CHARS):
    """从 README 正文中抽取第一段有意义的话，用于概括「项目是做什么的」。

    跳过 HTML 注释、徽章行、标题行与图片行——这些都不是项目说明。
    """
    if not text:
        return ""
    body = re.sub(r"<!--.*?-->", "", text, flags=re.S)
    blocks = re.split(r"\n\s*\n", body)
    for block in blocks:
        lines = []
        for raw in block.splitlines():
            line = raw.strip()
            if not line:
                continue
            if line.startswith("#") or line.startswith("!") or line.startswith(">") \
                    or line.startswith("[!") or line.startswith("<img") \
                    or line.startswith("---") or line.startswith("===") \
                    or line.startswith("|") or line.startswith("*"):
                continue
            if re.match(r"^\[[^\]]+\]:", line):  # 引用式链接定义
                continue
            lines.append(line)
        para = " ".join(lines).strip()
        # 去掉行内 Markdown 链接与强调符号，保留可读文本
        para = re.sub(r"!?\[([^\]]*)\]\([^)]*\)", r"\1", para)
        para = para.replace("**", "").replace("`", "")
        if len(para) >= 20:
            return para[:max_chars]
    return ""


def _manifest_meta(fname, text):
    """从依赖清单中提取项目名、描述与关键脚本，仅用标准库解析"""
    base = os.path.basename(fname)
    meta = {"file": fname, "name": "", "description": "",
            "scripts": [], "dependency_count": None}
    if not text:
        return meta

    if base == "package.json":
        try:
            data = json.loads(text)
            meta["name"] = str(data.get("name") or "")
            meta["description"] = str(data.get("description") or "")
            scripts = data.get("scripts") or {}
            if isinstance(scripts, dict):
                meta["scripts"] = sorted(scripts.keys())[:10]
            deps = data.get("dependencies") or {}
            dev = data.get("devDependencies") or {}
            if isinstance(deps, dict) or isinstance(dev, dict):
                meta["dependency_count"] = len(deps) + len(dev)
        except (ValueError, TypeError):
            meta["description"] = "package.json 解析失败，请人工确认"
        return meta

    if base in ("pyproject.toml", "setup.cfg"):
        m = re.search(r'(?m)^\s*name\s*=\s*["\']([^"\']+)["\']', text)
        if m:
            meta["name"] = m.group(1)
        m = re.search(r'(?m)^\s*description\s*=\s*["\']([^"\']+)["\']', text)
        if m:
            meta["description"] = m.group(1)
        meta["scripts"] = sorted(set(re.findall(r"(?m)^\s*([\w\-]+)\s*=\s*[\"']?[\w.:\- ]+[\"']?\s*$",
                                               text)))[:10]
        return meta

    if base == "setup.py":
        m = re.search(r'name\s*=\s*["\']([^"\']+)["\']', text)
        if m:
            meta["name"] = m.group(1)
        m = re.search(r'description\s*=\s*["\']([^"\']+)["\']', text)
        if m:
            meta["description"] = m.group(1)
        return meta

    if base.startswith("requirements") or base == "Pipfile":
        lines = [ln.strip() for ln in text.splitlines()]
        deps = [ln for ln in lines if ln and not ln.startswith("#") and not ln.startswith("[")]
        meta["dependency_count"] = len(deps)
        return meta

    if base == "go.mod":
        m = re.search(r"(?m)^module\s+(\S+)", text)
        if m:
            meta["name"] = m.group(1)
        meta["dependency_count"] = len(re.findall(r"(?m)^\s+\S+\s+v[\d.]", text))
        return meta

    if base == "Cargo.toml":
        m = re.search(r'(?m)^\s*name\s*=\s*["\']([^"\']+)["\']', text)
        if m:
            meta["name"] = m.group(1)
        m = re.search(r'(?m)^\s*description\s*=\s*["\']([^"\']+)["\']', text)
        if m:
            meta["description"] = m.group(1)
        return meta

    return meta


def _infer_project_type(haystack, has_docker, has_tests, has_feature, has_notebook):
    """按信号推断项目类型；不确定时返回「未知（需核实）」，不硬猜"""
    signals = []
    if any(s in haystack for s in FRONTEND_SIGNALS):
        signals.append("前端应用")
    if any(s in haystack for s in SERVICE_SIGNALS):
        signals.append("后端服务/接口")
    if any(s in haystack for s in DATA_SIGNALS) or has_notebook:
        signals.append("数据/分析脚本")
    if has_feature:
        signals.append("含 BDD 端到端测试")
    if not signals:
        if any(s in haystack for s in LIB_SIGNALS):
            signals.append("库/SDK/工具包")
        elif has_docker:
            signals.append("可容器化应用")
        elif has_tests:
            signals.append("待确认（有测试但无明确类型信号）")
    if not signals:
        return "未知（需核实）"
    return " + ".join(dict.fromkeys(signals))


def _top_level_layout(root, max_items=25):
    """列出顶层目录与关键文件，供判断模块结构"""
    items = []
    try:
        names = sorted(os.listdir(root))
    except OSError:
        return items
    for n in names:
        if n in SKIP_DIRS or n.startswith("."):
            continue
        full = os.path.join(root, n)
        items.append(n + "/" if os.path.isdir(full) else n)
        if len(items) >= max_items:
            break
    return items


def _detect_test_types(root, file_index, dep_text, truncated):
    """按「资产存在性」识别 20 类测试，产出测试类型矩阵。

    三态口径（不是两态）：
      * present    已发现该类测试的资产（目录/文件/扩展名/依赖信号）
      * not_found  本次扫描未发现该类资产——**这只是「未发现」，不等于项目没做**
      * unverified 该类无法靠静态资产判定（如探索性/可用性），需人工确认

    Args:
        root: 仓库根目录
        file_index: 相对路径列表（已跳过依赖与构建目录）
        dep_text: 依赖清单文本（用于识别测试框架依赖）
        truncated: 文件索引是否被截断（截断时一律不给 not_found，改标 unverified）

    Returns:
        dict: {"summary": {...}, "types": [{type, category, status, evidence}],
               "note": 口径说明}
    """
    haystack = (dep_text or "").lower()
    lower_index = [f.lower() for f in file_index]
    base_names = {os.path.basename(f) for f in lower_index}

    dirs_present = set()
    for rel in lower_index:
        for part in rel.split("/")[:-1]:
            dirs_present.add(part)

    # 仅描述性文本的扩展名：这些文件「提到」某个测试词，不代表仓库「拥有」该资产。
    # 例：agents/integration-interface-reviewer.md 含「integration」，但它不是集成测试。
    DOC_ONLY_EXTS = (".md", ".txt", ".rst", ".adoc", ".json", ".yaml", ".yml",
                     ".toml", ".ini", ".cfg", ".png", ".jpg", ".jpeg", ".svg",
                     ".gif", ".ico", ".pdf")

    def _in_test_context(rel):
        """判断某文件是否处于「像测试资产」的语境。

        文件名类信号（name_contains / name_words）只在测试语境下才采信，
        避免被纯文档、图片、Agent 定义等描述性文件误命中。
        满足任一即为测试语境：
          1. 路径中任一层目录名像测试目录（tests/ test/ spec/ __tests__/
             integration/ e2e/ perf/ security/ ...）
          2. 文件名本身含测试命名特征（test_/_test./.test./.spec./_spec.）
        """
        parts = rel.split("/")
        for part in parts[:-1]:
            if part in TEST_CONTEXT_DIRS:
                return True
        name = parts[-1]
        return any(sig in name for sig in TEST_FILE_SIGNS)

    def _hit_dir(name):
        low = name.lower()
        if "/" in low:
            return any(rel == low or rel.endswith("/" + low)
                       or ("/" + low + "/") in ("/" + rel) for rel in lower_index)
        return low in dirs_present or _is_dir(root, name)

    def _hit_file(name):
        low = name.lower()
        return low in base_names or any(
            rel == low or rel.endswith("/" + low) for rel in lower_index)

    def _hit_ext(ext):
        low = ext.lower()
        return any(rel.endswith(low) for rel in lower_index)

    def _hit_name(sub):
        """在**文件名**（basename）上做子串匹配，且要求处于测试语境。

        只在 basename 上匹配，不扫整条相对路径；并且跳过纯描述性文件
        （文档/图片/配置），避免 agents/integration-interface-reviewer.md
        这类文件把「集成测试」误判为已发现。短词/易撞词请改用 name_words。
        """
        low = sub.lower()
        for rel in lower_index:
            base = os.path.basename(rel)
            if low not in base:
                continue
            if rel.endswith(DOC_ONLY_EXTS) and not _in_test_context(rel):
                continue
            return True
        return False

    def _hit_word(sub):
        """按词边界匹配短词，避免 uat 命中 gate_evaluator 这类误报；同样要求测试语境"""
        low = sub.lower()
        pat = re.compile(r"(?<![a-z0-9])" + re.escape(low) + r"(?![a-z0-9])")
        for rel in lower_index:
            base = os.path.basename(rel)
            if not pat.search(base):
                continue
            if rel.endswith(DOC_ONLY_EXTS) and not _in_test_context(rel):
                continue
            return True
        return False

    results = []
    for spec in TEST_TYPE_SIGNALS:
        evidence = []
        for d in spec.get("dirs", []):
            if _hit_dir(d):
                evidence.append(f"目录 {d}/")
        for f in spec.get("files", []):
            if _hit_file(f):
                evidence.append(f"配置 {f}")
        for e in spec.get("exts", []):
            if _hit_ext(e):
                evidence.append(f"扩展名 {e}")
        for nc in spec.get("name_contains", []):
            if _hit_name(nc):
                evidence.append(f"文件名含「{nc}」")
        for nw in spec.get("name_words", []):
            if _hit_word(nw):
                evidence.append(f"文件名含词「{nw}」")
        for kw in spec.get("deps", []):
            if kw in haystack:
                evidence.append(f"依赖声明「{kw}」")
        evidence = list(dict.fromkeys(evidence))[:5]

        if evidence:
            status = "present"
        elif spec.get("manual") or truncated:
            status = "unverified"
        else:
            status = "not_found"

        results.append({
            "type": spec["type"],
            "category": spec["category"],
            "status": status,
            "evidence": evidence,
        })

    summary = {
        "total": len(results),
        "present": sum(1 for r in results if r["status"] == "present"),
        "not_found": sum(1 for r in results if r["status"] == "not_found"),
        "unverified": sum(1 for r in results if r["status"] == "unverified"),
    }
    note = ("not_found 仅代表本次只读扫描未发现对应资产，"
            "不等于项目没有做该类测试；涉及「是否真的测过」须结合执行结果与人工确认，"
            "不得据 not_found 直接判定「未做」。")

    return {"summary": summary, "types": results, "note": note}


def profile(root, max_read_bytes=20000):
    """只读提取项目画像。

    Args:
        root: 仓库根目录
        max_read_bytes: 单个关键文件读取字节上限

    Returns:
        dict: 项目画像；路径不可用时返回 {"ok": False, "error": ..., "hint": ...}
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
                "hint": "project_profiler 需要一个仓库根目录，而不是单个文件"}

    missing = []
    truncated = []

    # ---- README ----
    readme_file = ""
    readme_summary = ""
    for cand in README_CANDIDATES:
        p = os.path.join(root, cand)
        if os.path.isfile(p):
            readme_file = cand
            text = _read_text(p, max_read_bytes)
            readme_summary = _first_meaningful_paragraph(text)
            break
    if not readme_file:
        missing.append("README（未找到任何 README.* 文件）")

    # ---- 依赖清单 ----
    manifests = []
    manifest_haystack = []
    for cand in MANIFEST_FILES:
        p = os.path.join(root, cand)
        if os.path.isfile(p):
            text = _read_text(p, max_read_bytes)
            manifests.append(_manifest_meta(cand, text))
            manifest_haystack.append(text.lower())
    if not manifests:
        missing.append("依赖清单（package.json / pyproject.toml / requirements.txt 等均未找到）")
    haystack = " ".join(manifest_haystack)

    # ---- 文档与 CI ----
    key_docs = [d for d in DOC_FILES if os.path.isfile(os.path.join(root, d))]
    ci = []
    for cand in CI_FILES:
        p = os.path.join(root, cand)
        if os.path.isdir(p):
            ci.append(cand)
        elif os.path.isfile(p):
            ci.append(cand)

    # ---- 入口与容器 ----
    entry_points = [e for e in ENTRY_CANDIDATES if os.path.isfile(os.path.join(root, e))]
    docker_files = [d for d in DOCKER_FILES if os.path.isfile(os.path.join(root, d))]

    # ---- 测试与特征文件 ----
    test_dirs = [d for d in ("tests", "test", "spec", "specs", "__tests__")
                 if _is_dir(root, d)]
    has_feature = _is_dir(root, "features")
    has_notebook = False
    file_index = []
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = [d for d in dirnames if d not in SKIP_DIRS]
        for fn in filenames:
            if len(file_index) >= MAX_INDEX_FILES:
                break
            file_index.append(_norm(
                os.path.relpath(os.path.join(dirpath, fn), root)))
            if fn.lower().endswith(".ipynb"):
                has_notebook = True
        if len(file_index) >= MAX_INDEX_FILES:
            break
    index_truncated = len(file_index) >= MAX_INDEX_FILES

    if not test_dirs and not has_feature:
        missing.append("测试目录（tests/ features/ 等均未找到——这是「未找到」而非「不存在」，需人工确认命名规则）")
    if not ci:
        missing.append("CI 配置（.github/workflows / .gitlab-ci.yml 等均未找到）")
    if not key_docs:
        missing.append("质量相关文档（CONTRIBUTING / TESTING / SECURITY 等均未找到）")

    # ---- 目标与质量线索 ----
    goal_hints = []
    for m in manifests:
        if m["description"]:
            goal_hints.append(f"{m['file']} 声明：{m['description']}")
        if m["scripts"]:
            goal_hints.append(f"{m['file']} 脚本：{', '.join(m['scripts'][:6])}")
    if ci:
        goal_hints.append(f"CI 存在（{', '.join(ci[:3])}），可据其判断既有质量门禁")
    if has_feature:
        goal_hints.append("存在 features/ 目录，项目可能采用 BDD 验收标准")

    project_type = _infer_project_type(
        haystack, bool(docker_files), bool(test_dirs) or has_feature,
        has_feature, has_notebook)

    to_verify = []
    if not readme_summary:
        to_verify.append("README 未给出可读的项目说明，项目定位需向用户确认")
    if project_type.startswith("未知"):
        to_verify.append("技术栈信号不足，项目类型需人工确认")
    for item in missing:
        to_verify.append(f"缺失关键信息：{item}")

    test_matrix = _detect_test_types(root, file_index, haystack, index_truncated)

    notes = []
    if truncated:
        notes.append("以下文件超出读取上限被截断，画像可能不完整：" + "、".join(truncated))
    if not readme_file:
        notes.append("未找到 README——这表示「未找到」，不代表项目没有说明文档")
    if index_truncated:
        notes.append(
            f"文件索引已达 {MAX_INDEX_FILES} 上限被截断，测试类型矩阵中的"
            "「未发现」一律改标「待核实」，不得据此判定项目未做该类测试")
    notes.append("本画像为只读推断结果，涉及「项目意图」的判断须与用户确认后再作为测试依据")

    return {
        "ok": True,
        "root": root,
        "profiled_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "project_name": next((m["name"] for m in manifests if m["name"]), "") or os.path.basename(root),
        "project_type": project_type,
        "readme_file": readme_file,
        "readme_summary": readme_summary,
        "manifests": manifests,
        "key_documents": key_docs,
        "ci_systems": ci,
        "entry_points": entry_points,
        "docker_files": docker_files,
        "test_dirs": test_dirs,
        "has_bdd_features": has_feature,
        "has_notebooks": has_notebook,
        "top_level_layout": _top_level_layout(root),
        "goal_hints": goal_hints,
        "test_type_matrix": test_matrix,
        "missing_key_files": missing,
        "to_verify": to_verify,
        "notes": notes,
    }


def describe_key_files():
    """返回关键文件清单与测试类型清单，供报告与自测使用"""
    return {
        "readme": README_CANDIDATES,
        "manifests": MANIFEST_FILES,
        "documents": DOC_FILES,
        "entry_points": ENTRY_CANDIDATES,
        "ci": CI_FILES,
        "docker": DOCKER_FILES,
        "test_types": [s["type"] for s in TEST_TYPE_SIGNALS],
    }


def main():
    ap = argparse.ArgumentParser(description="只读提取项目关键信息，产出项目画像")
    ap.add_argument("--root", help="仓库根目录")
    ap.add_argument("--max-read-bytes", type=int, default=20000,
                    help="单个关键文件读取字节上限（默认 20000）")
    ap.add_argument("--json", help="将结果写入指定 JSON 文件")
    ap.add_argument("--list-key-files", action="store_true",
                    help="列出会读取的关键文件类型后退出")
    args = ap.parse_args()

    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except (AttributeError, OSError):
        pass

    if args.list_key_files:
        print(json.dumps(describe_key_files(), ensure_ascii=False, indent=2))
        return 0

    if not args.root:
        print("参数错误：必须提供 --root（或使用 --list-key-files）", file=sys.stderr)
        return 3
    if args.max_read_bytes <= 0:
        print("参数错误：--max-read-bytes 必须为正整数", file=sys.stderr)
        return 3

    try:
        result = profile(args.root, args.max_read_bytes)
    except Exception as exc:  # 兜底：任何未预期异常都要给出可读提示
        print(f"画像提取失败：{type(exc).__name__}: {exc}", file=sys.stderr)
        return 2

    text = json.dumps(result, ensure_ascii=False, indent=2)
    if args.json:
        with open(args.json, "w", encoding="utf-8") as f:
            f.write(text)
        print(f"项目画像已写入：{args.json}")
    else:
        print(text)

    return 0 if result.get("ok") else 2


if __name__ == "__main__":
    sys.exit(main())
