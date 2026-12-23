#!/usr/bin/env python3
"""可移植性检查：找出仓库中仍然写死的本机绝对路径（/Users/<name>、/home/<name>、C:\\Users\\<name>）。

用法:
  python3 scripts/check_portability.py            # 摘要；有未归类命中时退出码 1
  python3 scripts/check_portability.py --json     # 机器可读输出（含 --verbose 明细）
  python3 scripts/check_portability.py --verbose  # 额外列出每组命中的文件

路径分类（只有 current 类要求必须为 0；其余为按约定保留的类别）:
  current            当前源码/文档/配置（需用相对路径、<repo>/~/环境变量或占位符）
  generated-snapshot 各团队的多宿主安装快照（移植zcode/移植claude/移植codex/移植pi/适配包）:
                     由构建管线按本机 install_root 生成，manifest 记录其哈希，手改会导致漂移校验失败
  history-evidence   history/、docs/history/、docs/validation/、docs/environment/ 等历史证据与备份
  archive            仓库根下的早期只读归档目录（不在作品主线）
  test-guard         测试中 assertNotIn 之类的“禁止出现”断言字面量
  known-external     已登记的生成源外部引用（改动需配合 team_package.py --apply 刷新安装件）
"""
import argparse
import json
import os
import re
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PATTERN = re.compile(r'(?<![A-Za-z0-9._-])/(?:Users|home)/[A-Za-z0-9._-]+|[A-Za-z]:\\\\Users\\\\[A-Za-z0-9._-]+')
ARCHIVE_PREFIXES = ('专家/', '专家团/')
SNAPSHOT_RE = re.compile(r'^融合/[^/]+/(?:移植zcode|移植claude|移植codex|移植pi|适配包)/')
HISTORY_PARTS = ('/history/', '/docs/history/', '/docs/validation/', '/docs/environment/',
                 '/source-lock-history/', '/.workbuddy/')
KNOWN_EXTERNAL_FILES = {'融合/fused-mp-req-team/references/sources.md'}
GUARD_MARKERS = ('assertNotIn', 'assertNotRegex')


def candidate_files(root):
    """git 跟踪 + 未忽略的新文件（与真正会提交的集合一致）；无 git 时退回目录遍历。"""
    try:
        out = subprocess.run(['git', '-c', 'core.quotepath=off', 'ls-files', '-z',
                              '--cached', '--others', '--exclude-standard'],
                             cwd=root, capture_output=True, check=True).stdout
        names = sorted(set(p for p in out.decode('utf-8', 'surrogateescape').split('\0') if p))
    except (OSError, subprocess.CalledProcessError):
        names = []
        for dirpath, dirnames, filenames in os.walk(root):
            dirnames[:] = [d for d in dirnames if d not in {'.git', 'node_modules', '__pycache__'}]
            for n in filenames:
                names.append(os.path.relpath(os.path.join(dirpath, n), root).replace(os.sep, '/'))
    result = []
    for rel in names:
        full = os.path.join(root, rel)
        if not os.path.isfile(full) or '/node_modules/' in rel:
            continue
        try:
            with open(full, 'rb') as f:
                if b'\0' in f.read(2048):
                    continue
        except OSError:
            continue
        result.append(rel)
    return result


def classify(path, hit_lines):
    if path in KNOWN_EXTERNAL_FILES:
        return 'known-external'
    if path.startswith(ARCHIVE_PREFIXES):
        return 'archive'
    if SNAPSHOT_RE.match(path):
        return 'generated-snapshot'
    if any(part in path for part in HISTORY_PARTS):
        return 'history-evidence'
    base = os.path.basename(path)
    if base.startswith('test_') and hit_lines and all(
            any(marker in text for marker in GUARD_MARKERS) for _, text in hit_lines):
        return 'test-guard'
    return 'current'


def scan(root):
    groups = {}
    violations = []
    for rel in candidate_files(root):
        try:
            text = open(os.path.join(root, rel), encoding='utf-8', errors='replace').read()
        except OSError:
            continue
        hit_lines = []
        total = 0
        for lineno, line in enumerate(text.splitlines(), 1):
            found = PATTERN.findall(line)
            if found:
                hit_lines.append((lineno, line))
                total += len(found)
        if not total:
            continue
        category = classify(rel, hit_lines)
        slot = groups.setdefault(category, {'files': 0, 'occurrences': 0, 'samples': []})
        slot['files'] += 1
        slot['occurrences'] += total
        if len(slot['samples']) < 30:
            slot['samples'].append({'path': rel, 'occurrences': total, 'lines': len(hit_lines)})
        if category == 'current':
            violations.extend({'path': rel, 'line': lineno, 'occurrences': len(PATTERN.findall(line))}
                              for lineno, line in hit_lines)
    return groups, violations


def main():
    ap = argparse.ArgumentParser(description='可移植性检查：写死本机绝对路径')
    ap.add_argument('--json', action='store_true', help='输出 JSON')
    ap.add_argument('--verbose', action='store_true', help='列出各组文件明细')
    args = ap.parse_args()
    groups, violations = scan(ROOT)
    order = ['current', 'generated-snapshot', 'history-evidence', 'archive', 'test-guard', 'known-external']
    if args.json:
        payload = {k: {kk: vv for kk, vv in groups[k].items() if kk != 'samples' or args.verbose}
                   for k in order if k in groups}
        payload['violations'] = violations
        payload['ok'] = not violations
        print(json.dumps(payload, ensure_ascii=False, indent=2))
    else:
        print('可移植性检查（根目录：%s）' % ROOT)
        labels = {
            'current': '当前源码/文档/配置（必须为 0）',
            'generated-snapshot': '生成的多宿主安装快照（保留，跨机由构建管线重生成）',
            'history-evidence': '历史证据/备份（保留）',
            'archive': '早期只读归档目录（保留）',
            'test-guard': '测试守卫字面量（保留）',
            'known-external': '已登记的生成源外部引用（保留）',
        }
        for key in order:
            g = groups.get(key)
            if not g:
                if key == 'current':
                    print('  [current] 0 个文件 —— 通过')
                continue
            print('  [%s] %s：%d 个文件 / %d 处' % (key, labels[key], g['files'], g['occurrences']))
            if args.verbose or key == 'current':
                for s in g['samples']:
                    print('      %5d 处  %s' % (s['occurrences'], s['path']))
        if violations:
            print('\n未归类的写死路径命中（请改为相对路径、<repo>/~ 占位符或环境变量）:')
            for v in violations[:40]:
                print('  - %s:%d' % (v['path'], v['line']))
            print('\n共 %d 行未处理。' % len(violations))
        else:
            print('\n通过：当前源码/文档/配置中没有写死的本机绝对路径。')
    return 1 if violations else 0


if __name__ == '__main__':
    sys.exit(main())
