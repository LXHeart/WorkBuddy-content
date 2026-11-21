#!/usr/bin/env python3
"""Validate an optional team-check JSON snapshot embedded in an existing report.
This checks declared facts for mechanical consistency, never proves business correctness.
"""
from pathlib import Path
from datetime import datetime
import argparse
import json
import re

MARKER = '<!-- team-check:v1 -->'
STATUSES = {'PASS', 'FAIL', 'BLOCKED', 'NOT-RUN', 'N/A'}


def read_record(path):
    text = path.read_text()
    if path.suffix == '.json':
        return json.loads(text)
    after = text.split(MARKER)
    if len(after) != 2:
        raise ValueError('Expected exactly one team-check:v1 snapshot')
    match = re.match(r'\s*(```|~~~)json\s*\n(.*?)\n\1', after[1], re.S)
    if not match:
        raise ValueError('Expected a JSON block immediately after team-check marker')
    return json.loads(match[2])


def timestamp(value):
    try:
        return isinstance(value, str) and datetime.fromisoformat(value.replace('Z', '+00:00')).tzinfo is not None
    except (ValueError, TypeError):
        return False


def meaningful(value):
    return isinstance(value, str) and value.strip().lower() not in {'', 'unknown', '不可得', '待填'} and '{' not in value


def validate(record, root):
    errors = []
    root = root.resolve()
    if not isinstance(record, dict):
        return ['Record must be an object']
    if record.get('schema') != 1: errors.append('schema must be 1')
    if record.get('scope') not in {'full', 'limited'}: errors.append('scope must be full/limited')
    if record.get('completion') not in {'complete', 'partial', 'blocked'}: errors.append('Invalid completion')
    complete = record.get('completion') == 'complete'
    if complete and record.get('scope') != 'full': errors.append('Limited task cannot claim full completion')
    if not timestamp(record.get('generated_at')): errors.append('generated_at requires an actual timestamp with timezone')
    baseline = record.get('baseline')
    if not isinstance(baseline, dict) or not all(meaningful(baseline.get(k)) for k in ['source', 'build', 'environment']):
        errors.append('baseline requires source, actual build and environment (explicit N/A for inapplicable fields)')
    required_ids = record.get('required_ids')
    checks = record.get('checks')
    if not isinstance(required_ids, list) or not all(meaningful(x) for x in required_ids):
        return errors + ['required_ids must be a list of IDs']
    if len(set(required_ids)) != len(required_ids): errors.append('Duplicate required IDs')
    if not isinstance(checks, list): return errors + ['checks must be a list']
    if complete and not required_ids: errors.append('Full completion requires declared mandatory checks')
    seen = set()
    for check in checks:
        if not isinstance(check, dict):
            errors.append('check must be an object'); continue
        cid = check.get('id')
        if not meaningful(cid):
            errors.append('Missing check id'); continue
        if cid in seen: errors.append(f'{cid}: duplicate check')
        seen.add(cid)
        status = check.get('status')
        if status not in STATUSES: errors.append(f'{cid}: invalid status')
        if complete and cid in required_ids and status not in {'PASS', 'N/A'}:
            errors.append(f'{cid}: required check {status} blocks completion')
        if status == 'N/A' and not meaningful(check.get('na_basis')):
            errors.append(f'{cid}: N/A requires assessment basis')
        if status == 'PASS':
            for field in ['method', 'executor', 'assertion_ref']:
                if not meaningful(check.get(field)): errors.append(f'{cid}: missing {field}')
            if not timestamp(check.get('executed_at')): errors.append(f'{cid}: missing execution time/timezone')
            if check.get('applicable') is not True: errors.append(f'{cid}: evidence applicability is not confirmed')
            observed = check.get('observed_baseline')
            if not isinstance(observed, dict) or not all(meaningful(observed.get(k)) for k in ['source', 'build', 'environment']):
                errors.append(f'{cid}: missing observed baseline')
            elif observed != baseline and not meaningful(check.get('applicability_basis')):
                errors.append(f'{cid}: baseline differs; needs applicability review')
            if check.get('origin') not in {'executed', 'adopted'}: errors.append(f'{cid}: invalid evidence origin')
            if not isinstance(check.get('independent_required'), bool): errors.append(f'{cid}: independent_required must be boolean')
            if check.get('independent_required') is True and check.get('origin') != 'executed':
                errors.append(f'{cid}: independently required check cannot use adopted evidence')
            evidence = check.get('evidence')
            if not isinstance(evidence, list) or not evidence:
                errors.append(f'{cid}: PASS needs original evidence paths')
            else:
                for rel in evidence:
                    if not meaningful(rel) or not (root / rel).is_file(): errors.append(f'{cid}: evidence file missing: {rel}')
    for cid in set(required_ids) - seen: errors.append(f'{cid}: required check missing')
    attempts = record.get('attempts', [])
    if not isinstance(attempts, list): return errors + ['attempts must be a list']
    counted = set()
    for attempt in attempts:
        if not isinstance(attempt, dict) or not all(meaningful(attempt.get(k)) for k in ['bug', 'id']):
            errors.append('attempt requires bug/id'); continue
        key = (attempt['bug'], attempt['id'])
        if key in counted: errors.append(f'{key}: duplicate counted repair attempt')
        counted.add(key)
    writes = record.get('writes', [])
    if not isinstance(writes, list): return errors + ['writes must be a list']
    owners = []
    for item in writes:
        if not isinstance(item, dict) or not all(meaningful(item.get(k)) for k in ['owner', 'path']):
            errors.append('write scope requires owner/path'); continue
        path = (root / item['path']).resolve()
        for old, owner in owners:
            if owner != item['owner'] and (path.is_relative_to(old) or old.is_relative_to(path)):
                errors.append(f'Overlapping concurrent write owners: {path} / {old}')
        owners.append((path, item['owner']))
    expected, actual = record.get('expected_contract'), record.get('actual_contract')
    if expected is not None and expected != actual: errors.append('Contract version mismatch')
    return errors


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('record', type=Path)
    parser.add_argument('--project-root', type=Path, required=True)
    args = parser.parse_args()
    try:
        errors = validate(read_record(args.record), args.project_root)
    except (ValueError, OSError, TypeError) as error:
        errors = [str(error)]
    print(json.dumps({'ok': not errors, 'errors': errors,
                      'scope': 'declared-record consistency only; not semantic approval'}, ensure_ascii=False, indent=2))
    return 1 if errors else 0

if __name__ == '__main__':
    raise SystemExit(main())
