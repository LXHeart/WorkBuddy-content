#!/usr/bin/env python3
"""Hash an explicit project-relative file list; stdout only, never changes inputs."""
import argparse
import hashlib
import json
from pathlib import Path, PurePosixPath
import sys

VERSION = 'fused-file-baseline-v1'
ALGORITHM = 'sha256(utf8(LF.join(sorted_path + ":" + sha256(file_bytes))));no-final-LF'


def sha(data):
    return hashlib.sha256(data).hexdigest()


def paths_checked(paths):
    if not isinstance(paths, list) or not paths:
        raise ValueError('files must be a nonempty JSON array of project-relative file paths')
    for name in paths:
        if not isinstance(name, str) or not name or any(ord(c) < 32 for c in name):
            raise ValueError('invalid file path')
        p = PurePosixPath(name)
        if p.is_absolute() or '..' in p.parts or '\\' in name or p.as_posix() != name or name == '.':
            raise ValueError('paths must be canonical project-relative POSIX paths')
    if len(set(paths)) != len(paths):
        raise ValueError('duplicate file paths')
    return sorted(paths)


def signature(path):
    s = path.stat()
    return s.st_dev, s.st_ino, s.st_size, s.st_mtime_ns, s.st_ctime_ns


def capture(root, paths):
    root = Path(root).resolve(strict=True)
    if not root.is_dir():
        raise ValueError('root must be a directory')
    entries, stamps = [], []
    for name in paths_checked(paths):
        p = root / name
        if p.resolve(strict=True) != p:
            raise ValueError('symlinks in selected paths are unsupported: ' + name)
        if not p.is_file():
            raise ValueError('selected path is not a regular file: ' + name)
        before = signature(p)
        digest = hashlib.sha256()
        with p.open('rb') as stream:
            for block in iter(lambda: stream.read(1024 * 1024), b''):
                digest.update(block)
        stamps.append((p, before))
        entries.append({'path': name, 'size': before[2], 'sha256': digest.hexdigest()})
    if any(signature(p) != before for p, before in stamps):
        raise ValueError('selected files changed during capture; freeze writers and retry')
    joined = '\n'.join(e['path'] + ':' + e['sha256'] for e in entries)
    return {'schema': VERSION, 'algorithm': ALGORITHM, 'path_base': 'project-root',
            'root': str(root), 'files': entries, 'aggregate_sha256': sha(joined.encode('utf-8'))}


def verify(root, expected):
    if not isinstance(expected, dict) or expected.get('schema') != VERSION or expected.get('algorithm') != ALGORITHM or expected.get('path_base') != 'project-root':
        raise ValueError('unsupported manifest schema or algorithm')
    entries = expected.get('files')
    if not isinstance(entries, list) or not all(isinstance(e, dict) for e in entries):
        raise ValueError('invalid manifest files')
    paths = paths_checked([e.get('path') for e in entries])
    if paths != [e['path'] for e in entries]:
        raise ValueError('manifest files must be sorted')
    for e in entries:
        h = e.get('sha256')
        if not isinstance(h, str) or len(h) != 64 or any(c not in '0123456789abcdef' for c in h) or type(e.get('size')) is not int or e['size'] < 0:
            raise ValueError('invalid file digest or size')
    aggregate = sha('\n'.join(e['path'] + ':' + e['sha256'] for e in entries).encode('utf-8'))
    if aggregate != expected.get('aggregate_sha256'):
        raise ValueError('manifest aggregate does not match its file entries')
    current = capture(root, paths)
    changed = [a['path'] for a, b in zip(entries, current['files']) if a != b]
    return {'schema': VERSION, 'ok': not changed, 'changed_files': changed,
            'aggregate_sha256': current['aggregate_sha256']}


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', type=Path, required=True)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument('--files', type=Path, help='JSON array of explicit file paths')
    mode.add_argument('--verify', type=Path, help='Previously captured manifest')
    args = parser.parse_args(argv)
    try:
        data = json.loads((args.files or args.verify).read_text(encoding='utf-8'))
        result = capture(args.root, data) if args.files else verify(args.root, data)
        print(json.dumps(result, ensure_ascii=False, indent=2))
        return 0 if result.get('ok', True) else 1
    except (OSError, ValueError) as exc:
        print(json.dumps({'ok': False, 'error': str(exc)}, ensure_ascii=False), file=sys.stderr)
        return 2


if __name__ == '__main__':
    raise SystemExit(main())
