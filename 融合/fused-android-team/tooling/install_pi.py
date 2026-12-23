#!/usr/bin/env python3
"""Guarded PI install/sync for fused-android-team; read-only unless --apply.

Render with build_package.py, protect each destination with its own installed
manifest, and sync ~/.pi/agent with the 移植pi snapshot. Before replacing any
file, save every changed old byte under docs/history/<UTC>-pi-sync/. Individual
replacements are atomic, but the multi-file sync is NOT a transaction: failures
may leave a partial update. Manifests go last; rerun the same render to resume.
File verification does not verify the PI runtime or delegated agents.
"""
import argparse
import importlib.util
import json
import os
import re
import shutil
import stat
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
REPOSITORY_ROOT = ROOT.parents[1]
SLUG = 'fused-android-team'
INSTALL_MANIFEST_KEY = 'skills/%s/package-manifest.json' % SLUG
HASH = re.compile(r'[0-9a-f]{64}')
NOTE = ('Each file replacement is atomic; the multi-file sync is not a '
        'transaction. Backups are retained; rerun the same render after interruption.')

spec = importlib.util.spec_from_file_location('pi_builder', HERE / 'build_package.py')
b = importlib.util.module_from_spec(spec)
# Loading the builder must not create repository __pycache__ files in plan mode.
_bytecode = sys.dont_write_bytecode
try:
    sys.dont_write_bytecode = True
    spec.loader.exec_module(b)
finally:
    sys.dont_write_bytecode = _bytecode


def _unique_object(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError('Duplicate manifest key: %s' % key)
        result[key] = value
    return result


def _json(data):
    return json.loads(data, object_pairs_hook=_unique_object)


def _managed_path(rel):
    """Accept only canonical POSIX paths in this team's installed namespaces."""
    if (not isinstance(rel, str) or not rel or '\\' in rel
            or any(ord(c) < 32 or ord(c) == 127 for c in rel)):
        raise ValueError('Unsafe manifest path: %r' % (rel,))
    parts = rel.split('/')
    if (any(part in ('', '.', '..') or ':' in part for part in parts)
            or not (rel.startswith('skills/%s/' % SLUG)
                    or re.fullmatch(r'agents/fused-android-[a-z][a-z-]*\.md', rel))):
        raise ValueError('Unsafe manifest path: %s' % rel)
    path = Path(rel)
    if path.is_absolute() or path.as_posix() != rel:
        raise ValueError('Unsafe manifest path: %s' % rel)
    return path


def _mode(path):
    try:
        return path.lstat().st_mode
    except FileNotFoundError:
        return None


def _directory(path):
    """Reject symlinks (including ancestors) and non-directory root paths."""
    path = Path(path).absolute()
    for current in reversed((path, *path.parents)):
        mode = _mode(current)
        if mode is not None:
            if stat.S_ISLNK(mode):
                raise ValueError('Refuse symlink destination: %s' % current)
            if not stat.S_ISDIR(mode):
                raise ValueError('Destination parent/root is not a directory: %s' % current)
    return path.resolve()


def _roots(install_root, snapshot_root):
    install_root, snapshot_root = _directory(install_root), _directory(snapshot_root)
    if install_root.is_relative_to(REPOSITORY_ROOT.resolve()):
        raise ValueError('Refuse to install into the repository tree')
    if (install_root.is_relative_to(snapshot_root)
            or snapshot_root.is_relative_to(install_root)):
        raise ValueError('Install and snapshot roots must not overlap')
    return install_root, snapshot_root


def _target(root, rel):
    target = root / _managed_path(rel)
    mode = _mode(root)
    if mode is not None:
        if stat.S_ISLNK(mode):
            raise ValueError('Refuse symlink destination: %s' % root)
        if not stat.S_ISDIR(mode):
            raise ValueError('Destination root is not a directory: %s' % root)
    for current in reversed((target, *target.parents)):
        if not current.is_relative_to(root) or current == root:
            continue
        mode = _mode(current)
        if mode is None:
            continue
        if stat.S_ISLNK(mode):
            raise ValueError('Refuse symlink destination: %s' % current)
        if current == target:
            if not stat.S_ISREG(mode):
                raise ValueError('Destination is not a regular file: %s' % target)
        elif not stat.S_ISDIR(mode):
            raise ValueError('Destination parent is not a directory: %s' % current)
    return target


def _manifest(data, location):
    """Validate identity, metadata and every entry before trusting guard hashes."""
    manifest = _json(data)
    if (not isinstance(manifest, dict) or type(manifest.get('schema')) is not int
            or manifest['schema'] != 1 or manifest.get('name') != SLUG
            or manifest.get('host') != 'pi' or manifest.get('status') != 'installed'
            or not isinstance(manifest.get('files'), dict)
            or not isinstance(manifest.get('version'), str) or not manifest['version']):
        raise ValueError('Invalid installation manifest: %s' % location)
    stamp, install = manifest.get('installed_at'), manifest.get('install_root')
    if not isinstance(stamp, str) or not isinstance(install, str):
        raise ValueError('Invalid installation metadata: %s' % location)
    try:
        parsed = datetime.fromisoformat(stamp)
    except ValueError:
        raise ValueError('Invalid installed_at: %s' % location) from None
    if parsed.tzinfo is None or not Path(install).is_absolute() or str(Path(install)) != install:
        raise ValueError('Invalid installation metadata: %s' % location)
    if not isinstance(manifest.get('review_manifest_sha256'), str) or not HASH.fullmatch(
            manifest['review_manifest_sha256']):
        raise ValueError('Invalid review manifest hash: %s' % location)
    files = manifest['files']
    for rel, expected in files.items():
        _managed_path(rel)
        if rel == INSTALL_MANIFEST_KEY or not isinstance(expected, str) or not HASH.fullmatch(expected):
            raise ValueError('Invalid manifest hash entry: %s' % rel)
    for rel in files:
        if any(parent.as_posix() in files for parent in Path(rel).parents):
            raise ValueError('Manifest file/parent collision: %s' % rel)
    return manifest


def _read_manifest(root):
    target = _target(root, INSTALL_MANIFEST_KEY)
    return _manifest(target.read_bytes(), target) if target.exists() else None


def render_installed(install_root, snapshot_root=None):
    """Render PI, move its manifest, and keep the first timestamp for this root.

    A surviving snapshot manifest can preserve the timestamp when repairing a
    missing installation manifest. The two trees are still guarded independently.
    """
    install_root = _directory(install_root)
    artifacts = dict(b.render(ROOT, 'pi'))
    review_bytes = artifacts.pop('package-manifest.json')
    manifest = _json(review_bytes)
    stamp = None
    for root in (install_root, snapshot_root):
        if root is not None:
            old = _read_manifest(_directory(root))
            if old is not None and old['install_root'] == str(install_root) and stamp is None:
                stamp = old['installed_at']
    manifest.update({'status': 'installed', 'install_root': str(install_root),
                     'installed_at': stamp or datetime.now(timezone.utc).isoformat(),
                     'review_manifest_sha256': b.sha(review_bytes)})
    artifacts[INSTALL_MANIFEST_KEY] = (
        json.dumps(manifest, ensure_ascii=False, indent=2) + '\n').encode()
    return artifacts


def _artifacts(artifacts, install_root):
    if not isinstance(artifacts, dict) or INSTALL_MANIFEST_KEY not in artifacts:
        raise ValueError('Expected rendered installation manifest')
    for rel, data in artifacts.items():
        _managed_path(rel)
        if not isinstance(data, bytes):
            raise ValueError('Rendered file is not bytes: %s' % rel)
    manifest = _manifest(artifacts[INSTALL_MANIFEST_KEY], 'rendered tree')
    files = manifest['files']
    if (set(files) != set(artifacts) - {INSTALL_MANIFEST_KEY}
            or manifest['install_root'] != str(install_root)):
        raise ValueError('Rendered manifest does not match the installation tree')
    for rel, expected in files.items():
        if b.sha(artifacts[rel]) != expected:
            raise ValueError('Rendered manifest hash mismatch: %s' % rel)
    return manifest


def _unmanaged_files(root, expected, label):
    """Find package-namespaced files absent from the current rendered tree."""
    found = []
    skill_root = root / 'skills' / SLUG
    if skill_root.exists() or skill_root.is_symlink():
        if skill_root.is_symlink():
            found.append('Unmanaged %s symlink: %s' % (label, skill_root))
        elif skill_root.is_dir():
            for path in skill_root.rglob('*'):
                rel = path.relative_to(root).as_posix()
                if path.is_symlink():
                    found.append('Unmanaged %s symlink: %s' % (label, path))
                elif path.is_file() and rel not in expected:
                    found.append('Unmanaged %s package file: %s' % (label, path))
    agents_root = root / 'agents'
    if agents_root.exists() or agents_root.is_symlink():
        if agents_root.is_symlink():
            found.append('Unmanaged %s symlink: %s' % (label, agents_root))
        elif agents_root.is_dir():
            for path in agents_root.iterdir():
                if path.name.startswith('fused-android-') and path.suffix == '.md':
                    rel = path.relative_to(root).as_posix()
                    if path.is_symlink() or not path.is_file():
                        found.append('Unmanaged %s member path: %s' % (label, path))
                    elif rel not in expected:
                        found.append('Unmanaged %s member file: %s' % (label, path))
    return found


def plan(install_root, snapshot_root, artifacts):
    """Read only; any guard error discards the entire write plan.

    Missing files are repairable. Existing non-manifest files must match their
    own tree's previous hash or the current render (interrupted-sync recovery).
    Stale entries are never silently removed or left active.
    """
    errors, changes = [], []
    try:
        install_root, snapshot_root = _roots(install_root, snapshot_root)
        _artifacts(artifacts, install_root)
        for root, label in ((install_root, 'installation'), (snapshot_root, 'snapshot')):
            old = _read_manifest(root)
            old_files = old['files'] if old is not None else {}
            for rel in old_files:
                _target(root, rel)
            obsolete = sorted(set(old_files) - (set(artifacts) - {INSTALL_MANIFEST_KEY}))
            if obsolete:
                errors.append('Obsolete manifest entries; resolve explicitly: %s' % ', '.join(obsolete))
            for rel, data in artifacts.items():
                target = _target(root, rel)
                current = target.read_bytes() if target.exists() else None
                if current is not None and current != data and rel != INSTALL_MANIFEST_KEY:
                    if rel not in old_files:
                        errors.append('Unmanaged destination exists: %s' % target)
                    elif b.sha(current) != old_files[rel]:
                        errors.append('Local %s edited; reconcile before sync: %s' % (label, target))
                if current != data:
                    changes.append((target, data))
            errors.extend(_unmanaged_files(root, set(artifacts), label))
    except (OSError, ValueError) as exc:
        errors.append(str(exc))
    return errors, [] if errors else changes


def apply_writes(install_root, snapshot_root, backup_base, changes):
    """Back up ALL changed existing files before ANY atomic file replacement.

    This is not a multi-file transaction. On failure, retain backups and rerun
    the same rendered version; completed current bytes pass the manifest guard.
    """
    install_root, snapshot_root = _roots(install_root, snapshot_root)
    prepared, seen = [], set()
    for target, data in changes:
        target = Path(target).absolute()
        root = next((p for p in (install_root, snapshot_root) if target.is_relative_to(p)), None)
        if root is None:
            raise ValueError('Write target is outside destination roots: %s' % target)
        rel = target.relative_to(root).as_posix()
        target = _target(root, rel)
        if target in seen or not isinstance(data, bytes):
            raise ValueError('Invalid or duplicate write target: %s' % target)
        seen.add(target)
        prepared.append((target, data, root, rel, target.read_bytes() if target.exists() else None))
    if not prepared:
        return []
    backup_base = _directory(backup_base)
    if backup_base.exists() or any(
            backup_base.is_relative_to(root) or root.is_relative_to(backup_base)
            for root in (install_root, snapshot_root)):
        raise ValueError('Backup directory must be new and outside destination trees')
    prepared.sort(key=lambda item: (item[3] == INSTALL_MANIFEST_KEY, str(item[0])))
    backups = []
    for target, _, root, rel, before in prepared:
        if before is not None:
            area = 'installed' if root == install_root else 'snapshot'
            backup = _target(backup_base / area, rel)
            backup.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(target, backup)
            if backup.read_bytes() != before:
                raise ValueError('Backup verification failed: %s' % backup)
            backups.append(str(backup))
    # Refuse changed destinations between planning/backups and replacement.
    for target, _, root, rel, before in prepared:
        _directory(root)
        _target(root, rel)
        current = target.read_bytes() if target.exists() else None
        if current != before:
            raise ValueError('Destination changed during backup: %s' % target)
    for target, data, root, rel, before in prepared:
        _directory(root)
        _target(root, rel)
        current = target.read_bytes() if target.exists() else None
        if current != before:
            raise ValueError('Destination changed during sync: %s' % target)
        target.parent.mkdir(parents=True, exist_ok=True)
        temp = None
        try:
            with tempfile.NamedTemporaryFile(dir=target.parent, prefix='.pi-sync-', delete=False) as f:
                temp = Path(f.name)
                f.write(data)
                f.flush()
                os.fsync(f.fileno())
            _directory(root)
            _target(root, rel)
            temp.replace(target)
        finally:
            if temp is not None and temp.exists():
                temp.unlink()
    for target, data, root, rel, _ in prepared:
        _directory(root)
        if _target(root, rel).read_bytes() != data:
            raise ValueError('Post-write verification failed: %s' % target)
    return backups


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--pi-root', type=Path, default=Path.home() / '.pi' / 'agent')
    parser.add_argument('--snapshot-root', type=Path, default=ROOT / '移植pi')
    parser.add_argument('--apply', action='store_true',
                        help='Back up and write both trees; default is a read-only plan')
    args = parser.parse_args(argv)
    try:
        install_root, snapshot_root = _roots(args.pi_root, args.snapshot_root)
        artifacts = render_installed(install_root, snapshot_root)
        errors, changes = plan(install_root, snapshot_root, artifacts)
    except (OSError, ValueError) as exc:
        errors, changes = [str(exc)], []
    result = {'ok': not errors, 'applied': False, 'team': SLUG, 'host': 'pi',
              'planned_changes': len(changes), 'planned_files': [str(t) for t, _ in changes],
              'changed_files': [], 'errors': errors, 'runtime_verified': False, 'note': NOTE}
    if errors or not args.apply:
        print(json.dumps(result, ensure_ascii=False, indent=2))
        return 1 if errors else 0
    stamp = datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ-pi-sync')
    backup_base = ROOT / 'docs' / 'history' / stamp
    try:
        backups = apply_writes(install_root, snapshot_root, backup_base, changes)
        verify_errors, remaining = plan(install_root, snapshot_root, artifacts)
    except (OSError, ValueError) as exc:
        result.update({'ok': False, 'applied': True, 'backups_dir': str(backup_base),
                       'errors': ['sync: %s' % exc]})
        print(json.dumps(result, ensure_ascii=False, indent=2))
        return 1
    result.update({'applied': True, 'changed_files': [str(t) for t, _ in changes],
                   'backups_dir': str(backup_base), 'backups': backups,
                   'errors': verify_errors + ['still out of sync: %s' % t for t, _ in remaining]})
    result['ok'] = not result['errors']
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0 if result['ok'] else 1


if __name__ == '__main__':
    sys.exit(main())
