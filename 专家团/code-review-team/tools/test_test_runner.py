# -*- coding: utf-8 -*-
"""test_runner 的代码自测：重点覆盖白名单拒绝与超时/异常兜底"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import test_runner  # noqa: E402


def test_build_argv_expands_known_key():
    argv, err = test_runner.build_argv("pytest")
    assert err is None
    assert argv[0] == sys.executable
    assert argv[1:] == ["-m", "pytest", "-q"]


def test_build_argv_rejects_unknown_key():
    argv, err = test_runner.build_argv("rm -rf /")
    assert argv is None
    assert "不在白名单" in err


def test_build_argv_rejects_empty_key():
    argv, err = test_runner.build_argv("   ")
    assert argv is None
    assert "为空" in err


def test_build_argv_rejects_bad_timeout():
    argv, err = test_runner.build_argv("pytest", timeout_s=0)
    assert argv is None
    assert "timeout_s" in err

    argv, err = test_runner.build_argv("pytest", timeout_s=10 ** 6)
    assert argv is None
    assert "timeout_s" in err


def test_run_refuses_non_whitelisted_command_without_executing():
    result = test_runner.run(".", "curl http://example.com")
    assert result["ok"] is False
    assert result["returncode"] is None
    assert "不在白名单" in result["reason"]
    assert "hint" in result


def test_run_rejects_unusable_root(tmp_path):
    result = test_runner.run(str(tmp_path / "missing"), "pytest")
    assert result["ok"] is False
    assert "不可用" in result["reason"]


def test_run_executes_pytest_in_isolated_repo(tmp_path):
    (tmp_path / "test_sample.py").write_text(
        "def test_ok():\n    assert 1 + 1 == 2\n", encoding="utf-8")
    result = test_runner.run(str(tmp_path), "pytest", timeout_s=120)
    assert result["ok"] is True
    assert result["returncode"] == 0
    assert result["passed"] == 1
    assert result["duration_s"] >= 0


def test_run_reports_failing_tests_without_raising(tmp_path):
    (tmp_path / "test_bad.py").write_text(
        "def test_bad():\n    assert 1 == 2\n", encoding="utf-8")
    result = test_runner.run(str(tmp_path), "pytest", timeout_s=120)
    assert result["ok"] is True
    assert result["returncode"] != 0
    assert result["failed"] == 1
    assert result["reason"]


def test_parse_summary_handles_unknown_output():
    passed, failed = test_runner._parse_summary("no summary here")
    assert passed is None and failed is None


def test_parse_summary_reads_counts():
    passed, failed = test_runner._parse_summary(
        "collected 3 items\n\n2 passed, 1 failed in 0.10s")
    assert passed == 2
    assert failed == 1


def test_describe_whitelist_is_stable():
    table = test_runner.describe_whitelist()
    assert "pytest" in table
    assert "mutation" in table
    assert all(isinstance(v, str) for v in table.values())


def test_whitelist_marks_network_commands():
    assert test_runner.is_network_command("npm_audit") is True
    assert test_runner.is_network_command("pytest") is False
    assert test_runner.is_network_command("不存在的标识") is False


def test_network_command_refused_without_authorization():
    result = test_runner.run(".", "npm_audit")
    assert result["ok"] is False
    assert "联网" in result["reason"]
    assert result["returncode"] is None
    assert "授权" in result["hint"]


def test_offline_static_scanner_bypasses_network_gate():
    """离线静态扫描不应被联网闸门拦下"""
    result = test_runner.run(".", "bandit", timeout_s=60)
    assert "联网" not in result["reason"]
    assert "授权" not in result.get("hint", "")


def test_description_lists_categories_and_network_flags():
    table = test_runner.describe_whitelist_detailed()
    assert table["pytest_cov"]["category"] == "覆盖率"
    assert table["mutation"]["category"] == "变异"
    assert table["locust"]["network"] is True
    assert table["pytest"]["network"] is False


if __name__ == "__main__":
    import pytest
    raise SystemExit(pytest.main([__file__, "-v", "--tb=short"]))
