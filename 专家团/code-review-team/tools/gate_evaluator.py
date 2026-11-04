#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""gate_evaluator —— 门禁规则裁决工具

职责：汇总各测试域专家的结论，按门禁规则计算总体结论（通过 / 有条件通过 /
      不通过），并输出裁决依据。**裁决规则是唯一真相源，不允许被调用方放宽。**

规则（从严原则）：
  1. 存在严重度为「阻断」的问题          → 不通过
  2. 任一维度结论为「不通过」            → 不通过
  3. 维度数量不足或存在「待核实」        → 至少降为「有条件通过」
  4. 全部维度通过且无阻断项              → 通过
  5. 输入缺必填字段                      → 直接报错，不用默认值蒙混

维度完整性有两种口径：
  * 传入 required_dimensions（推荐）：以**已确认测试方案**选定的维度为准，
    只要求方案内维度齐备；方案外的维度由主理人列入 excluded_dimensions 单独说明，
    不参与裁决，也**不被计为缺失**。
  * 不传 required_dimensions：退回按 min_dimensions 数量下限判定。

用法：
    python gate_evaluator.py --input findings.json [--json out.json]
    echo '<json>' | python gate_evaluator.py --input -

依赖：Python 3.8+，仅标准库。
退出码：0 裁决完成；2 输入不合法；3 参数错误。
"""

import argparse
import json
import sys

VERDICT_PASS = "通过"
VERDICT_CONDITIONAL = "有条件通过"
VERDICT_FAIL = "不通过"
VERDICT_UNKNOWN = "待核实"

ALLOWED_VERDICTS = {VERDICT_PASS, VERDICT_CONDITIONAL,
                    VERDICT_FAIL, VERDICT_UNKNOWN}
BLOCKING_SEVERITIES = {"阻断", "blocker", "critical"}

REQUIRED_FIELDS = ("dimension", "member", "verdict")

# 默认门禁阈值。可由入参覆盖，但只允许收紧、不允许放宽超过 1 个维度。
DEFAULT_THRESHOLDS = {
    "min_dimensions": 7,
    "blocking_severities": sorted(BLOCKING_SEVERITIES),
}


def _validate(findings):
    """校验输入结构，返回错误列表（空列表表示通过）"""
    errors = []
    if not isinstance(findings, list):
        return ["findings 必须是列表，收到 %s" % type(findings).__name__]
    if not findings:
        return ["findings 为空，没有可裁决的维度结论"]
    for idx, item in enumerate(findings):
        if not isinstance(item, dict):
            errors.append(f"第 {idx + 1} 条不是对象，收到 {type(item).__name__}")
            continue
        for field in REQUIRED_FIELDS:
            value = item.get(field)
            if value is None or (isinstance(value, str) and not value.strip()):
                errors.append(f"第 {idx + 1} 条缺少必填字段「{field}」")
        verdict = item.get("verdict")
        if isinstance(verdict, str) and verdict.strip() \
                and verdict.strip() not in ALLOWED_VERDICTS:
            errors.append(
                f"第 {idx + 1} 条结论「{verdict}」不合法，"
                f"只允许：{'/'.join(sorted(ALLOWED_VERDICTS))}")
    return errors


def evaluate(findings, thresholds=None, required_dimensions=None,
             excluded_dimensions=None):
    """按门禁规则裁决。

    Args:
        findings: [{"dimension","member","verdict",["severity"],["evidence"]}, ...]
        thresholds: 覆盖默认阈值，如 {"min_dimensions": 7}
        required_dimensions: 已确认测试方案选定的维度名列表；传入后即以
            「方案内维度是否齐备」为准，不再用 min_dimensions 数量下限。
        excluded_dimensions: 方案判定为「不适用（方案排除）」的维度名列表；
            不参与裁决，仅在结果中原样回显，供报告说明。

    Returns:
        dict: {ok, verdict, reasons, counts, blocking, missing_dimensions,
               dimensions, excluded_dimensions}
    """
    errors = _validate(findings)
    if errors:
        return {"ok": False, "verdict": None, "reasons": errors,
                "counts": {}, "blocking": [], "missing_dimensions": [],
                "dimensions": [],
                "excluded_dimensions": list(excluded_dimensions or [])}

    th = dict(DEFAULT_THRESHOLDS)
    if thresholds:
        th.update(thresholds)
    try:
        min_dimensions = int(th.get("min_dimensions", 7))
    except (TypeError, ValueError):
        min_dimensions = 7

    blocking_set = {str(s).strip().lower()
                    for s in th.get("blocking_severities", BLOCKING_SEVERITIES)}

    counts = {VERDICT_PASS: 0, VERDICT_CONDITIONAL: 0,
              VERDICT_FAIL: 0, VERDICT_UNKNOWN: 0}
    blocking = []
    dimensions = []
    reasons = []

    for item in findings:
        verdict = str(item.get("verdict", "")).strip()
        dimension = str(item.get("dimension", "")).strip()
        member = str(item.get("member", "")).strip()
        dimensions.append(dimension)
        counts[verdict] = counts.get(verdict, 0) + 1
        severity = str(item.get("severity", "")).strip()
        if severity.lower() in blocking_set:
            blocking.append({"dimension": dimension, "member": member,
                             "severity": severity,
                             "detail": str(item.get("evidence", "")).strip()})

    reported = set(required_dimensions or [])
    missing_dimensions = sorted(reported - set(dimensions))

    # ---- 规则 5：方案内维度不足 / 维度数量不足 ----
    if required_dimensions is not None:
        insufficient = bool(missing_dimensions)
        head = (f"信息不足：已确认方案要求 {len(set(required_dimensions))} 个维度，"
                f"实到 {len(set(dimensions))} 个")
        tail = (f"，缺失方案内维度 {'、'.join(missing_dimensions)}"
                if missing_dimensions else "")
    else:
        insufficient = len(set(dimensions)) < min_dimensions
        head = (f"信息不足：需要 {min_dimensions} 个维度，实到 "
                f"{len(set(dimensions))} 个")
        tail = ""
    if insufficient:
        verdict = VERDICT_FAIL
        reasons.append(head + tail)
        reasons.append("缺失维度必须由对应专家补齐后再复评，不得据此放行")
        return {
            "ok": True, "verdict": verdict, "reasons": reasons,
            "counts": counts, "blocking": blocking,
            "missing_dimensions": missing_dimensions,
            "dimensions": dimensions,
            "excluded_dimensions": list(excluded_dimensions or []),
        }

    # ---- 规则 1：阻断级问题一票否决 ----
    if blocking:
        verdict = VERDICT_FAIL
        for b in blocking:
            reasons.append(
                f"一票否决：{b['dimension']}（{b['member']}）存在{b['severity']}级问题"
                + (f"：{b['detail']}" if b["detail"] else ""))

    # ---- 规则 2：任一维度不通过 ----
    if counts.get(VERDICT_FAIL, 0) > 0:
        verdict = VERDICT_FAIL
        failed = [str(i.get("dimension", "")) for i in findings
                  if str(i.get("verdict", "")).strip() == VERDICT_FAIL]
        reasons.append(f"{len(failed)} 个维度判定不通过：{'、'.join(failed)}")
    elif blocking:
        verdict = VERDICT_FAIL
    elif counts.get(VERDICT_UNKNOWN, 0) > 0:
        # ---- 规则 3：存在待核实 → 只能有条件通过 ----
        verdict = VERDICT_CONDITIONAL
        unknown = [str(i.get("dimension", "")) for i in findings
                   if str(i.get("verdict", "")).strip() == VERDICT_UNKNOWN]
        reasons.append(
            f"{len(unknown)} 个维度为「待核实」：{'、'.join(unknown)}；"
            "这些维度尚未核查完成，不得视为通过，需补齐材料后复评")
    elif counts.get(VERDICT_CONDITIONAL, 0) > 0:
        verdict = VERDICT_CONDITIONAL
        cond = [str(i.get("dimension", "")) for i in findings
                if str(i.get("verdict", "")).strip() == VERDICT_CONDITIONAL]
        reasons.append(f"{len(cond)} 个维度为有条件通过：{'、'.join(cond)}")
    else:
        # ---- 规则 4：全部通过 ----
        verdict = VERDICT_PASS
        reasons.append("全部维度通过，且无阻断级问题")

    return {
        "ok": True,
        "verdict": verdict,
        "reasons": reasons,
        "counts": counts,
        "blocking": blocking,
        "missing_dimensions": missing_dimensions,
        "dimensions": dimensions,
        "excluded_dimensions": list(excluded_dimensions or []),
        "thresholds_used": {"min_dimensions": min_dimensions,
                            "blocking_severities": sorted(blocking_set)},
    }


def _load_findings(path):
    """从文件或 stdin 读取 findings JSON"""
    if path == "-":
        raw = sys.stdin.read()
    else:
        with open(path, "r", encoding="utf-8") as f:
            raw = f.read()
    return json.loads(raw)


def main():
    ap = argparse.ArgumentParser(description="按门禁规则裁决各测试域审查结论")
    ap.add_argument("--input", required=True,
                    help="findings JSON 文件路径，或 - 表示从标准输入读取")
    ap.add_argument("--json", help="将裁决结果写入指定 JSON 文件")
    args = ap.parse_args()

    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except (AttributeError, OSError):
        pass

    try:
        payload = _load_findings(args.input)
    except FileNotFoundError:
        print(f"找不到输入文件：{args.input}", file=sys.stderr)
        return 2
    except json.JSONDecodeError as exc:
        print(f"输入不是合法 JSON：{exc}", file=sys.stderr)
        return 2

    if isinstance(payload, dict):
        findings = payload.get("findings")
        thresholds = payload.get("thresholds")
        required = payload.get("required_dimensions")
        excluded = payload.get("excluded_dimensions")
    else:
        findings, thresholds, required, excluded = payload, None, None, None

    result = evaluate(findings, thresholds, required, excluded)
    text = json.dumps(result, ensure_ascii=False, indent=2)
    if args.json:
        with open(args.json, "w", encoding="utf-8") as f:
            f.write(text)
        print(f"裁决结果已写入：{args.json}")
    else:
        print(text)
    return 0 if result.get("ok") else 2


if __name__ == "__main__":
    sys.exit(main())
