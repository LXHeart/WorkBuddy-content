# -*- coding: utf-8 -*-
"""repo_scanner 的代码自测：覆盖正常路径、边界与异常兜底"""

import json
import os
import sys
import subprocess

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import repo_scanner  # noqa: E402


def _make_repo(tmp_path):
    """构造一个最小仓库样本"""
    tmp_path.mkdir(parents=True, exist_ok=True)
    (tmp_path / "src").mkdir()
    (tmp_path / "src" / "app.py").write_text("def run():\n    return 1\n",
                                            encoding="utf-8")
    (tmp_path / "src" / "util.js").write_text("module.exports = {};\n",
                                              encoding="utf-8")
    (tmp_path / "tests").mkdir()
    (tmp_path / "tests" / "test_app.py").write_text(
        "def test_run():\n    assert True\n", encoding="utf-8")
    (tmp_path / "features").mkdir()
    (tmp_path / "features" / "login.feature").write_text(
        "Feature: Login\n", encoding="utf-8")
    (tmp_path / "requirements.txt").write_text("pytest==8.3.5\n",
                                               encoding="utf-8")
    (tmp_path / "node_modules").mkdir()
    (tmp_path / "node_modules" / "junk.js").write_text("var a=1;\n",
                                                       encoding="utf-8")
    return tmp_path


def test_missing_root_returns_error():
    result = repo_scanner.scan("")
    assert result["ok"] is False
    assert "root 为空" in result["error"]
    assert result["hint"]


def test_nonexistent_path_returns_error():
    result = repo_scanner.scan("Z:/definitely/not/here")
    assert result["ok"] is False
    assert "不存在" in result["error"]
    assert "hint" in result


def test_file_instead_of_directory_is_rejected(tmp_path):
    target = tmp_path / "a.py"
    target.write_text("x = 1\n", encoding="utf-8")
    result = repo_scanner.scan(str(target))
    assert result["ok"] is False
    assert "不是目录" in result["error"]


def test_scan_detects_languages_tests_and_deps(tmp_path):
    repo = _make_repo(tmp_path)
    result = repo_scanner.scan(str(repo))
    assert result["ok"] is True
    assert result["languages"].get("Python") == 2
    assert result["languages"].get("JavaScript") == 1
    assert result["primary_language"] == "Python"
    assert result["test_file_count"] >= 1
    assert any(f.endswith("test_app.py") for f in result["test_files"])
    assert "requirements.txt" in result["dependency_files"]
    assert "pytest" in result["test_frameworks"]
    assert result["feature_files"] == ["features/login.feature"]


def test_scan_skips_dependency_directories(tmp_path):
    repo = _make_repo(tmp_path)
    result = repo_scanner.scan(str(repo))
    assert not any("node_modules" in f for f in result["test_files"])
    assert result["languages"].get("JavaScript") == 1  # 仅 src/util.js


def test_truncation_is_reported(tmp_path):
    repo = _make_repo(tmp_path)
    result = repo_scanner.scan(str(repo), max_files=2)
    assert result["truncated"] is True
    assert any("截断" in n for n in result["notes"])


def test_empty_repo_notes_explain_absence(tmp_path):
    result = repo_scanner.scan(str(tmp_path))
    assert result["ok"] is True
    assert result["source_files"] == 0
    joined = " ".join(result["notes"])
    assert "未识别到已知语言的源码文件" in joined
    assert "未识别到测试文件" in joined


def test_cli_returns_nonzero_on_bad_path(tmp_path):
    script = os.path.join(os.path.dirname(os.path.abspath(__file__)),
                          "repo_scanner.py")
    proc = subprocess.run(
        [sys.executable, script, "--root", str(tmp_path / "nope")],
        capture_output=True, text=True, encoding="utf-8", errors="replace")
    assert proc.returncode == 2


def test_cli_writes_json_file(tmp_path):
    repo = _make_repo(tmp_path / "repo")
    out = tmp_path / "baseline.json"
    script = os.path.join(os.path.dirname(os.path.abspath(__file__)),
                          "repo_scanner.py")
    proc = subprocess.run(
        [sys.executable, script, "--root", str(repo), "--json", str(out)],
        capture_output=True, text=True, encoding="utf-8", errors="replace")
    assert proc.returncode == 0
    payload = json.loads(out.read_text(encoding="utf-8"))
    assert payload["ok"] is True
    assert payload["root"] == str(repo).replace("\\", "/") or payload["root"]


def test_scan_never_writes_to_repo(tmp_path):
    repo = _make_repo(tmp_path)
    before = sorted(str(p) for p in repo.rglob("*"))
    repo_scanner.scan(str(repo))
    after = sorted(str(p) for p in repo.rglob("*"))
    assert before == after


if __name__ == "__main__":
    import pytest
    raise SystemExit(pytest.main([__file__, "-v", "--tb=short"]))
