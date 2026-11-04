# -*- coding: utf-8 -*-
"""project_profiler 的代码自测：覆盖正常路径、边界与异常兜底"""

import json
import os
import subprocess
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import project_profiler as pp  # noqa: E402


def _make_repo(tmp_path):
    """构造一个最小仓库样本：有 README、清单、源码、测试与 CI"""
    tmp_path.mkdir(parents=True, exist_ok=True)
    (tmp_path / "README.md").write_text(
        "# Order Service\n\n"
        "![build](https://img.shields.io/badge/build-passing-green)\n\n"
        "订单服务负责下单、库存扣减与金额计算，对外提供 REST 接口。\n",
        encoding="utf-8")
    (tmp_path / "package.json").write_text(json.dumps({
        "name": "order-service",
        "description": "Order service backend",
        "scripts": {"test": "jest", "lint": "eslint ."},
        "dependencies": {"express": "^4.18.0"},
        "devDependencies": {"jest": "^29.0.0"},
    }, ensure_ascii=False), encoding="utf-8")
    (tmp_path / "src").mkdir()
    (tmp_path / "src" / "index.js").write_text("module.exports = {};\n",
                                               encoding="utf-8")
    (tmp_path / "tests").mkdir()
    (tmp_path / "tests" / "test_order.js").write_text(
        "test('ok', () => {});\n", encoding="utf-8")
    (tmp_path / "docs").mkdir()
    (tmp_path / "docs" / "testing.md").write_text("# Testing\n", encoding="utf-8")
    (tmp_path / "Dockerfile").write_text("FROM node:20\n", encoding="utf-8")
    (tmp_path / ".github").mkdir()
    (tmp_path / ".github" / "workflows").mkdir()
    (tmp_path / ".github" / "workflows" / "ci.yml").write_text(
        "name: ci\n", encoding="utf-8")
    (tmp_path / "node_modules").mkdir()
    (tmp_path / "node_modules" / "junk.js").write_text("var a=1;\n",
                                                       encoding="utf-8")
    return tmp_path


def test_missing_root_returns_error():
    result = pp.profile("")
    assert result["ok"] is False
    assert "root 为空" in result["error"]
    assert result["hint"]


def test_nonexistent_path_returns_error():
    result = pp.profile("Z:/definitely/not/here")
    assert result["ok"] is False
    assert "不存在" in result["error"]


def test_file_instead_of_directory_is_rejected(tmp_path):
    target = tmp_path / "a.py"
    target.write_text("x = 1\n", encoding="utf-8")
    result = pp.profile(str(target))
    assert result["ok"] is False
    assert "不是目录" in result["error"]


def test_profile_extracts_readme_manifest_and_layout(tmp_path):
    repo = _make_repo(tmp_path)
    result = pp.profile(str(repo))
    assert result["ok"] is True
    assert result["readme_file"] == "README.md"
    # 摘要跳过标题与徽章，取第一段正文
    assert "订单服务" in result["readme_summary"]
    assert "img.shields" not in result["readme_summary"]
    assert result["project_name"] == "order-service"
    assert "前端应用" in result["project_type"] or "后端服务" in result["project_type"]
    assert any(m["file"] == "package.json" for m in result["manifests"])
    pkg = next(m for m in result["manifests"] if m["file"] == "package.json")
    assert pkg["dependency_count"] == 2
    assert "test" in pkg["scripts"]
    assert "tests" in result["test_dirs"]
    assert result["ci_systems"]
    assert "Dockerfile" in result["docker_files"]
    assert any(x.endswith("index.js") for x in result["entry_points"])
    # 目录结构不应包含被跳过目录
    assert not any("node_modules" in x for x in result["top_level_layout"])


def test_profile_reports_missing_key_files(tmp_path):
    """空目录：应把缺失项写进 missing_key_files 与 to_verify，而不是抛异常"""
    result = pp.profile(str(tmp_path))
    assert result["ok"] is True
    joined = " ".join(result["missing_key_files"])
    assert "README" in joined
    assert "依赖清单" in joined
    assert result["to_verify"]
    assert not result["readme_summary"]


def test_profile_does_not_throw_on_empty_root(tmp_path):
    result = pp.profile(str(tmp_path))
    assert result["project_type"] == "未知（需核实）"


def test_max_read_bytes_truncates_readme(tmp_path):
    repo = tmp_path / "r"
    repo.mkdir(parents=True)
    long_line = "项目说明" * 500
    (repo / "README.md").write_text("# T\n\n" + long_line + "\n", encoding="utf-8")
    result = pp.profile(str(repo), max_read_bytes=60)
    assert result["ok"] is True
    assert len(result["readme_summary"]) <= pp.MAX_SUMMARY_CHARS


def test_profile_never_writes_to_repo(tmp_path):
    repo = _make_repo(tmp_path)
    before = sorted(str(p) for p in repo.rglob("*"))
    pp.profile(str(repo))
    after = sorted(str(p) for p in repo.rglob("*"))
    assert before == after


def test_manifest_parse_failure_is_reported(tmp_path):
    repo = tmp_path / "r"
    repo.mkdir(parents=True)
    (repo / "package.json").write_text("{ not valid json", encoding="utf-8")
    result = pp.profile(str(repo))
    assert result["ok"] is True
    pkg = next(m for m in result["manifests"] if m["file"] == "package.json")
    assert "解析失败" in pkg["description"]


def test_cli_list_key_files():
    script = os.path.join(os.path.dirname(os.path.abspath(__file__)),
                          "project_profiler.py")
    proc = subprocess.run([sys.executable, script, "--list-key-files"],
                          capture_output=True, text=True, encoding="utf-8",
                          errors="replace")
    assert proc.returncode == 0
    payload = json.loads(proc.stdout)
    assert payload["readme"]
    assert payload["manifests"]


def test_cli_requires_root():
    script = os.path.join(os.path.dirname(os.path.abspath(__file__)),
                          "project_profiler.py")
    proc = subprocess.run([sys.executable, script],
                          capture_output=True, text=True, encoding="utf-8",
                          errors="replace")
    assert proc.returncode == 3


def test_cli_returns_nonzero_on_bad_path(tmp_path):
    script = os.path.join(os.path.dirname(os.path.abspath(__file__)),
                          "project_profiler.py")
    proc = subprocess.run(
        [sys.executable, script, "--root", str(tmp_path / "nope")],
        capture_output=True, text=True, encoding="utf-8", errors="replace")
    assert proc.returncode == 2


def test_cli_writes_json_file(tmp_path):
    repo = _make_repo(tmp_path / "repo")
    out = tmp_path / "profile.json"
    script = os.path.join(os.path.dirname(os.path.abspath(__file__)),
                          "project_profiler.py")
    proc = subprocess.run(
        [sys.executable, script, "--root", str(repo), "--json", str(out)],
        capture_output=True, text=True, encoding="utf-8", errors="replace")
    assert proc.returncode == 0
    payload = json.loads(out.read_text(encoding="utf-8"))
    assert payload["ok"] is True
    assert payload["project_name"] == "order-service"


def test_test_type_matrix_flags_present_types(tmp_path):
    """矩阵应能按资产识别出端到端/性能/安全/单元四类"""
    repo = tmp_path / "r"
    (repo / "e2e").mkdir(parents=True)
    (repo / "e2e" / "checkout.spec.ts").write_text("// e2e\n", encoding="utf-8")
    (repo / "perf").mkdir()
    (repo / "perf" / "load_test.py").write_text("# load\n", encoding="utf-8")
    (repo / "security").mkdir()
    (repo / "security" / "sast.md").write_text("# sast\n", encoding="utf-8")
    (repo / "tests").mkdir()
    (repo / "tests" / "test_a.py").write_text(
        "def test_a():\n    assert 1\n", encoding="utf-8")
    matrix = pp.profile(str(repo))["test_type_matrix"]
    assert matrix["summary"]["total"] == 20
    by = {t["type"]: t for t in matrix["types"]}
    assert by["系统/端到端"]["status"] == "present"
    assert by["性能测试"]["status"] == "present"
    assert by["安全测试"]["status"] == "present"
    assert by["单元测试"]["status"] == "present"


def test_test_type_matrix_manual_types_are_unverified(tmp_path):
    """探索性/可用性无法靠静态资产判定，必须是「待核实」而非「不存在」"""
    repo = tmp_path / "r"
    (repo / "src").mkdir(parents=True)
    (repo / "src" / "main.py").write_text("x = 1\n", encoding="utf-8")
    by = {t["type"]: t for t in
          pp.profile(str(repo))["test_type_matrix"]["types"]}
    assert by["探索性测试"]["status"] == "unverified"
    assert by["可用性测试"]["status"] == "unverified"


def test_test_type_matrix_not_found_keeps_absence_wording(tmp_path):
    """not_found 必须附「不等于没做」的口径说明，且不带证据"""
    repo = tmp_path / "r"
    (repo / "src").mkdir(parents=True)
    (repo / "src" / "main.py").write_text("x = 1\n", encoding="utf-8")
    matrix = pp.profile(str(repo))["test_type_matrix"]
    assert "不等于" in matrix["note"]
    by = {t["type"]: t for t in matrix["types"]}
    assert by["契约测试"]["status"] == "not_found"
    assert by["契约测试"]["evidence"] == []


def test_test_type_matrix_short_word_no_false_positive(tmp_path):
    """短词需按词边界匹配：gate_evaluator 不应被当成 UAT 资产"""
    repo = tmp_path / "r"
    (repo / "tools").mkdir(parents=True)
    (repo / "tools" / "gate_evaluator.py").write_text("x = 1\n", encoding="utf-8")
    by = {t["type"]: t for t in
          pp.profile(str(repo))["test_type_matrix"]["types"]}
    assert by["验收 UAT"]["status"] != "present"


def test_test_type_matrix_doc_names_no_false_positive(tmp_path):
    """回归：仅描述性文件名（含 integration/perf/compat/acceptance/metrics
    等词）不得被判为「已发现」——这是 v2.0.0 的 P1 缺陷。

    构造零测试仓库，只放 5 个 agent 定义 md 与头像 png，
    此前会被误报出 5 类测试；修复后必须全部 not_found/unverified。
    """
    repo = tmp_path / "r"
    (repo / "agents").mkdir(parents=True)
    for name in ("integration-interface-reviewer.md",
                 "performance-reliability-reviewer.md",
                 "compatibility-experience-reviewer.md",
                 "system-acceptance-reviewer.md",
                 "process-metrics-reviewer.md"):
        (repo / "agents" / name).write_text("# agent\n", encoding="utf-8")
    (repo / "avatars").mkdir()
    (repo / "avatars" / "performance-reliability-reviewer.png").write_bytes(b"x")
    (repo / "README.md").write_text("# Demo\n", encoding="utf-8")

    by = {t["type"]: t for t in
          pp.profile(str(repo))["test_type_matrix"]["types"]}
    for ty in ("集成测试", "验收 UAT", "性能测试", "兼容性测试", "质量指标"):
        assert by[ty]["status"] != "present", (
            f"{ty} 被描述性文件名误判为已发现：{by[ty]['evidence']}")


def test_test_type_matrix_doc_only_file_with_keyword_not_matched(tmp_path):
    """文档里提到测试词 ≠ 拥有该测试资产：docs/performance.md 不应命中"""
    repo = tmp_path / "r"
    (repo / "docs").mkdir(parents=True)
    (repo / "docs" / "performance.md").write_text("# perf\n", encoding="utf-8")
    (repo / "docs" / "compatibility.md").write_text("# compat\n", encoding="utf-8")
    by = {t["type"]: t for t in
          pp.profile(str(repo))["test_type_matrix"]["types"]}
    assert by["性能测试"]["status"] != "present"
    assert by["兼容性测试"]["status"] != "present"


def test_test_type_matrix_real_assets_still_detected(tmp_path):
    """修复不得误伤真实资产：测试目录/测试文件名仍须正确命中"""
    repo = tmp_path / "r"
    (repo / "tests" / "integration").mkdir(parents=True)
    (repo / "tests" / "integration" / "test_db.py").write_text(
        "def test_db():\n    assert 1\n", encoding="utf-8")
    (repo / "e2e").mkdir()
    (repo / "e2e" / "checkout.spec.ts").write_text("// e2e\n", encoding="utf-8")
    (repo / "perf").mkdir()
    (repo / "perf" / "load_test.py").write_text("# load\n", encoding="utf-8")
    (repo / "security").mkdir()
    (repo / "security" / "sast_scan.py").write_text("# sast\n", encoding="utf-8")
    by = {t["type"]: t for t in
          pp.profile(str(repo))["test_type_matrix"]["types"]}
    assert by["集成测试"]["status"] == "present"
    assert by["系统/端到端"]["status"] == "present"
    assert by["性能测试"]["status"] == "present"
    assert by["安全测试"]["status"] == "present"


def test_test_type_matrix_test_dir_integration_name_hits(tmp_path):
    """测试语境下的文件名命中仍有效：tests/integration_flow.py"""
    repo = tmp_path / "r"
    (repo / "tests").mkdir(parents=True)
    (repo / "tests" / "integration_flow.py").write_text("x = 1\n",
                                                        encoding="utf-8")
    by = {t["type"]: t for t in
          pp.profile(str(repo))["test_type_matrix"]["types"]}
    assert by["集成测试"]["status"] == "present"
    assert any("integration" in e for e in by["集成测试"]["evidence"])


def test_cli_list_key_files_includes_test_types():
    script = os.path.join(os.path.dirname(os.path.abspath(__file__)),
                          "project_profiler.py")
    proc = subprocess.run([sys.executable, script, "--list-key-files"],
                          capture_output=True, text=True, encoding="utf-8",
                          errors="replace")
    assert proc.returncode == 0
    payload = json.loads(proc.stdout)
    assert len(payload["test_types"]) == 20


if __name__ == "__main__":
    import pytest
    raise SystemExit(pytest.main([__file__, "-v", "--tb=short"]))
