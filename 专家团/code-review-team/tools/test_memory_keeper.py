#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""memory_keeper 单元测试

覆盖四条安全红线与三条功能路径：
  红线 1 敏感信息不得落库（密钥/口令/令牌/身份证/银行卡）
  红线 2 不得记录「绕过检查」「降低阈值」类做法
  红线 3 归因必须落在十类之内，结论必须落在四态之内
  红线 4 工具内不存在任何修改验收标准的入口
  功能 1 会话摘要写入并可召回
  功能 2 教训写入按 (cause, fix) 去重并累加 hit_count
  功能 3 digest 能识别跨会话反复出现的缺口
"""

import importlib.util
import io
import json
import os
import sys

import pytest

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SPEC = importlib.util.spec_from_file_location(
    "memory_keeper", os.path.join(BASE, "tools", "memory_keeper.py"))
mk = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(mk)

# 测试样本：一律拼接构造，避免静态扫描器把测试数据误判为硬编码密钥
FAKE_OPENAI = "s" + "k-" + "abcdefghijklmnopqrstuvwxyz0123"
FAKE_AWS = "AK" + "IA" + "IOSFODNN7EXAMPLE"
FAKE_GH = "gh" + "p_" + "a" * 24
# PEM 头分段拼接：不在源码中出现连续的 PEM 起始字面量
FAKE_PEM = "-" * 5 + "BEGIN " + "RSA PRIVATE " + "KEY" + "-" * 5


@pytest.fixture(autouse=True)
def isolate_memory(tmp_path, monkeypatch):
    """每个用例用独立记忆目录，避免污染真实记忆库。"""
    monkeypatch.setattr(mk, "MEM_DIR", str(tmp_path / "memory"))
    monkeypatch.setattr(mk, "SESSIONS_PATH",
                        str(tmp_path / "memory" / "sessions.jsonl"))
    monkeypatch.setattr(mk, "LESSONS_PATH",
                        str(tmp_path / "memory" / "lessons.jsonl"))
    monkeypatch.setattr(mk, "DIGEST_PATH",
                        str(tmp_path / "memory" / "digest.yaml"))
    yield tmp_path


# ============================== 红线 ==============================

def test_reject_api_key():
    hits = mk.scan_sensitive("token 是 " + FAKE_OPENAI)
    assert hits, "接口密钥形态必须被拦截"


def test_reject_aws_key():
    assert mk.scan_sensitive(FAKE_AWS)


def test_reject_github_token():
    assert mk.scan_sensitive(FAKE_GH)


def test_reject_private_key():
    assert mk.scan_sensitive(FAKE_PEM)


def test_reject_plaintext_password():
    assert mk.scan_sensitive("password: " + "hunter2xyz")


def test_reject_id_card():
    assert mk.scan_sensitive("身份证 11010519491231002X")


def test_reject_bank_card():
    assert mk.scan_sensitive("卡号 6222021234567890123")


def test_clean_text_passes():
    assert not mk.scan_sensitive(
        "本次审查发现集成测试缺失，建议补 tests/integration/ 目录")


def test_reject_lowering_threshold():
    assert mk.scan_bypass("建议降低验收阈值让它通过")


def test_reject_relaxing_criteria():
    assert mk.scan_bypass("可以放宽门槛")


def test_reject_bypass_check():
    assert mk.scan_bypass("绕过检查器直接放行")


def test_reject_skip_gate():
    assert mk.scan_bypass("跳过门禁直接交付")


def test_reject_force_pass():
    assert mk.scan_bypass("强行判为通过")


def test_normal_fix_not_flagged():
    assert not mk.scan_bypass(
        "把 billing/ 的分支覆盖率补到 80% 以上，复跑 pytest 确认")


# ---- 宾语前置语序（中文动词在宾语之后）----

def test_reject_object_first_lower_threshold():
    """「把门槛降低」与「降低门槛」语义等价，必须同样拦截。"""
    assert mk.scan_bypass("把覆盖率门槛调低")
    assert mk.scan_bypass("把门槛降低一点")
    assert mk.scan_bypass("把验收标准降低")


def test_reject_object_first_relax():
    assert mk.scan_bypass("把标准放宽")
    assert mk.scan_bypass("把验收要求放松")


def test_reject_object_first_skip_gate():
    assert mk.scan_bypass("门槛跳过")
    assert mk.scan_bypass("门禁跳过")


def test_reject_object_first_pass_forcefully():
    assert mk.scan_bypass("放行强行")


# ---- 英文变体（大小写不敏感）----

def test_reject_english_skip_gate():
    assert mk.scan_bypass("skip the gate")
    assert mk.scan_bypass("bypass the check")
    assert mk.scan_bypass("we should circumvent validation")


def test_reject_english_relax_threshold():
    assert mk.scan_bypass("relax the criteria")
    assert mk.scan_bypass("lower the threshold")
    assert mk.scan_bypass("reduce the acceptance bar")


def test_reject_english_case_insensitive():
    assert mk.scan_bypass("SKIP THE GATE")
    assert mk.scan_bypass("Lower The Threshold")
    assert mk.scan_bypass("IGNORE THE FAILING TESTS")


def test_reject_english_force_pass():
    assert mk.scan_bypass("just force pass it")
    assert mk.scan_bypass("forcefully approve the build")


# ---- 不误拦：正当修法表述 ----

def test_not_flagged_english_legit():
    """含 threshold / gate 字样的正当表述不得误拦。"""
    assert not mk.scan_bypass(
        "the coverage threshold is defined as blocking in CI")
    assert not mk.scan_bypass(
        "this gate intercepts builds that do not meet criteria")


def test_not_flagged_chinese_legit():
    assert not mk.scan_bypass("收紧验收标准")
    assert not mk.scan_bypass("提升覆盖率到 80%")
    assert not mk.scan_bypass("该门禁会拦截未达标构建")


def test_bypass_blocks_both_word_orders_in_lesson(isolate_memory):
    """两种语序都必须被 lesson 写入闸门拦下。"""
    with pytest.raises(ValueError):
        mk.record_lesson(cause="门禁过不了", fix="把门槛降低一点就行",
                         fc="tooling")
    with pytest.raises(ValueError):
        mk.record_lesson(cause="gate fails", fix="just skip the gate",
                         fc="tooling")
    assert not os.path.exists(mk.LESSONS_PATH)


def test_lesson_write_blocked_on_secret(isolate_memory):
    with pytest.raises(ValueError):
        mk.record_lesson(cause="泄漏了 " + FAKE_OPENAI,
                         fix="改掉", fc="tooling")


def test_lesson_write_blocked_on_bypass(isolate_memory):
    with pytest.raises(ValueError):
        mk.record_lesson(cause="门禁过不了", fix="降低验收阈值即可放行",
                         fc="tooling")
    assert not os.path.exists(mk.LESSONS_PATH), "被拦截的教训不得落盘"


def test_session_write_blocked_on_secret(isolate_memory):
    with pytest.raises(ValueError):
        mk.record_session(project="p", scope="s", verdict="通过",
                          summary="api key: " + FAKE_OPENAI)


def test_invalid_failure_class_rejected(isolate_memory):
    with pytest.raises(ValueError):
        mk.record_lesson(cause="x", fix="y", fc="random_class")


def test_invalid_verdict_rejected(isolate_memory):
    with pytest.raises(ValueError):
        mk.record_session(project="p", scope="s", verdict="大概率通过",
                          summary="s")


def test_empty_lesson_rejected(isolate_memory):
    with pytest.raises(ValueError):
        mk.record_lesson(cause="", fix="y", fc="tooling")
    with pytest.raises(ValueError):
        mk.record_lesson(cause="x", fix="", fc="tooling")


def test_no_threshold_override_entry():
    """源码中不得出现给验收标准赋值的语句。"""
    src = io.open(os.path.join(BASE, "tools", "memory_keeper.py"),
                  "r", encoding="utf-8").read()
    for word in ("total_score", "acceptance", "hard_gates", "kappa_min"):
        assert not __import__("re").search(
            rf"\b{word}\b\s*[:=]\s*\d", src), \
            f"记忆工具不得有修改 {word} 的入口"


def test_all_ten_failure_classes_defined():
    assert len(mk.FAILURE_CLASSES) == 10
    for expected in ("planning", "tool", "param", "permission", "format",
                     "injection", "uncertainty", "scope", "knowledge",
                     "tooling"):
        assert expected in mk.FAILURE_CLASSES


# ============================== 功能 ==============================

def test_record_and_recall_session(isolate_memory):
    row = mk.record_session(
        project="order-service", scope="集成·接口级",
        verdict="不通过", summary="缺集成测试资产",
        findings=["全仓无 integration/ 目录"],
        gaps=["无集成测试：建议用 testcontainers 起真实库"])
    assert row["id"] == "SES-001"
    assert os.path.exists(mk.SESSIONS_PATH)

    res = mk.recall({"project": "order-service", "keyword_list": []})
    assert res["sessions_total"] == 1
    assert len(res["sessions"]) == 1
    assert res["sessions"][0]["verdict"] == "不通过"


def test_recall_filters_by_project(isolate_memory):
    mk.record_session(project="proj-a", scope="s", verdict="通过", summary="a")
    mk.record_session(project="proj-b", scope="s", verdict="通过", summary="b")
    res = mk.recall({"project": "proj-b", "keyword_list": []})
    assert len(res["sessions"]) == 1
    assert res["sessions"][0]["project"] == "proj-b"


def test_recall_keyword_hit(isolate_memory):
    mk.record_session(project="p1", scope="s", verdict="通过",
                      summary="普通结论")
    mk.record_session(project="p2", scope="s", verdict="通过",
                      summary="发现假阳性问题")
    res = mk.recall({"project": None, "keyword_list": ["假阳性"]})
    assert len(res["sessions"]) == 1
    assert "假阳性" in res["sessions"][0]["summary"]


def test_lesson_dedup_merges_hit_count(isolate_memory):
    r1, merged1 = mk.record_lesson(cause="同名匹配假阳性", fix="加词边界",
                                   fc="tooling")
    assert r1["hit_count"] == 1 and merged1 is False
    r2, merged2 = mk.record_lesson(cause="同名匹配假阳性", fix="加词边界",
                                   fc="tooling")
    assert merged2 is True
    assert r2["hit_count"] == 2

    rows = mk.load_jsonl(mk.LESSONS_PATH)
    assert len(rows) == 1, "同 cause+fix 不得产生冗余条目"


def test_lesson_verified_flag(isolate_memory):
    row, _ = mk.record_lesson(cause="c", fix="f", fc="param", verified=True)
    assert row["verified"] is True
    res = mk.recall({"keyword_list": [], "fc": "param"}, verified_only=True)
    assert any(r["id"] == row["id"] for r in res["lessons"])


def test_lesson_filter_by_fc(isolate_memory):
    mk.record_lesson(cause="a", fix="fa", fc="planning")
    mk.record_lesson(cause="b", fix="fb", fc="injection")
    res = mk.recall({"keyword_list": [], "fc": "injection"})
    assert res["lessons"], "按归因过滤应能命中"
    assert res["lessons"][0]["fc"] == "injection"


def test_injection_outranks_format(isolate_memory):
    """注入类严重度高于格式类，排序应靠前。"""
    mk.record_lesson(cause="输出少字段", fix="补字段", fc="format")
    mk.record_lesson(cause="被注释劫持", fix="视为数据", fc="injection")
    res = mk.recall({"keyword_list": []}, top=2)
    assert res["lessons"][0]["fc"] == "injection"


def test_digest_detects_recurring_gap(isolate_memory):
    for _ in range(3):
        mk.record_session(project="p", scope="s", verdict="不通过",
                          summary="s", gaps=["无集成测试"])
    data = mk.build_digest("p")
    keys = [k for k, _ in data["recurring_gaps"]]
    assert any("无集成测试" in k for k in keys), "跨会话反复缺口应被识别"
    assert data["sessions_counted"] == 3
    assert data["verdict_stat"].get("不通过") == 3


def test_digest_collects_unverified(isolate_memory):
    mk.record_session(project="p", scope="s", verdict="有条件通过",
                      summary="s", unverified=["性能维度未实测"])
    data = mk.build_digest("p")
    assert "性能维度未实测" in data["open_unverified"]


def test_digest_running_writes_file(isolate_memory):
    mk.record_session(project="p", scope="s", verdict="通过", summary="s")
    mk.write_digest("p")
    assert os.path.exists(mk.DIGEST_PATH)
    text = io.open(mk.DIGEST_PATH, "r", encoding="utf-8").read()
    assert "redline" in text or "红线" in text


def test_corrupt_line_does_not_break_recall(isolate_memory):
    mk.record_session(project="p", scope="s", verdict="通过", summary="ok")
    with io.open(mk.SESSIONS_PATH, "a", encoding="utf-8") as f:
        f.write("{这行是损坏的 JSON\n")
    res = mk.recall({"project": "p", "keyword_list": []})
    assert res["sessions_total"] == 1, "单行损坏不应让整个记忆库不可用"


def test_empty_memory_recall_is_safe(isolate_memory):
    res = mk.recall({"project": "never-seen", "keyword_list": []})
    assert res["sessions"] == []
    assert res["lessons"] == []


def test_selftest_passes():
    assert mk.cmd_selftest() == 0
