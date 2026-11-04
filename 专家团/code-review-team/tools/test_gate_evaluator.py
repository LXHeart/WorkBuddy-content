# -*- coding: utf-8 -*-
"""gate_evaluator 的代码自测：覆盖三态裁决、一票否决与信息不足"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gate_evaluator as ge  # noqa: E402

DIMS = ["单元测试", "Gherkin 行为测试", "测试覆盖率", "变异测试",
        "QA 流程", "质量指标", "代码整洁度"]


def _findings(verdicts, severities=None):
    severities = severities or [""] * len(verdicts)
    return [{"dimension": d, "member": f"专家{i}", "verdict": v,
             "severity": s, "evidence": "证据"}
            for i, (d, v, s) in enumerate(zip(DIMS, verdicts, severities))]


def test_missing_fields_are_rejected():
    result = ge.evaluate([{"dimension": "单元测试", "verdict": "通过"}])
    assert result["ok"] is False
    assert any("member" in r for r in result["reasons"])


def test_empty_findings_rejected():
    result = ge.evaluate([])
    assert result["ok"] is False
    assert result["verdict"] is None


def test_illegal_verdict_rejected():
    result = ge.evaluate([{"dimension": "单元测试", "member": "苏雅",
                           "verdict": "还行"}])
    assert result["ok"] is False
    assert any("不合法" in r for r in result["reasons"])


def test_all_pass_yields_pass():
    result = ge.evaluate(_findings(["通过"] * 7))
    assert result["verdict"] == ge.VERDICT_PASS
    assert result["counts"][ge.VERDICT_PASS] == 7


def test_one_fail_yields_fail():
    verdicts = ["通过"] * 6 + ["不通过"]
    result = ge.evaluate(_findings(verdicts))
    assert result["verdict"] == ge.VERDICT_FAIL
    assert any("代码整洁度" in r for r in result["reasons"])


def test_unknown_yields_conditional_not_pass():
    verdicts = ["通过"] * 6 + ["待核实"]
    result = ge.evaluate(_findings(verdicts))
    assert result["verdict"] == ge.VERDICT_CONDITIONAL
    assert "待核实" in " ".join(result["reasons"])
    assert result["verdict"] != ge.VERDICT_PASS


def test_blocking_severity_is_veto():
    severities = [""] * 6 + ["阻断"]
    result = ge.evaluate(_findings(["通过"] * 7, severities))
    assert result["verdict"] == ge.VERDICT_FAIL
    assert result["blocking"]
    assert "一票否决" in " ".join(result["reasons"])


def test_insufficient_dimensions_blocks():
    result = ge.evaluate(_findings(["通过"] * 3))
    assert result["verdict"] == ge.VERDICT_FAIL
    assert "信息不足" in " ".join(result["reasons"])


def test_missing_required_dimension_blocks():
    result = ge.evaluate(_findings(["通过"] * 7),
                         required_dimensions=DIMS + ["性能"])
    assert result["verdict"] == ge.VERDICT_FAIL
    assert result["missing_dimensions"] == ["性能"]


def test_thresholds_are_echoed_back():
    result = ge.evaluate(_findings(["通过"] * 7))
    assert result["thresholds_used"]["min_dimensions"] == 7
    assert "阻断" in result["thresholds_used"]["blocking_severities"]


def test_plan_scoped_dimensions_pass_without_seven():
    """方案只选 3 个维度时，不应按 7 维下限误判「信息不足」"""
    scoped = ["单元测试", "系统/端到端", "性能测试"]
    findings = [{"dimension": d, "member": "专家", "verdict": "通过"}
                for d in scoped]
    result = ge.evaluate(findings, required_dimensions=scoped)
    assert result["verdict"] == ge.VERDICT_PASS


def test_plan_scoped_missing_dimension_blocks():
    scoped = ["单元测试", "集成测试", "性能测试"]
    findings = [{"dimension": "单元测试", "member": "专家", "verdict": "通过"}]
    result = ge.evaluate(findings, required_dimensions=scoped)
    assert result["verdict"] == ge.VERDICT_FAIL
    assert set(result["missing_dimensions"]) == {"集成测试", "性能测试"}


def test_excluded_dimensions_are_echoed_but_not_counted():
    scoped = ["单元测试", "集成测试"]
    findings = [{"dimension": d, "member": "专家", "verdict": "通过"}
                for d in scoped]
    result = ge.evaluate(findings, required_dimensions=scoped,
                         excluded_dimensions=["可用性测试"])
    assert result["verdict"] == ge.VERDICT_PASS
    assert result["excluded_dimensions"] == ["可用性测试"]


if __name__ == "__main__":
    import pytest
    raise SystemExit(pytest.main([__file__, "-v", "--tb=short"]))
