#!/usr/bin/env python3
"""Guarded ZCode installer for fused-android-team.

build_package.py only writes review bundles; this script is the compliant
installation entry (team_package-style guarded sync): render via build_package,
compare against the installed manifest, refuse local edits, back up changed
bytes to docs/history/<UTC stamp>-zcode-sync/, then atomically write
~/.zcode/{agents,skills} and the 移植zcode snapshot. Read-only by default;
--apply performs the writes.
"""
import argparse
import importlib.util
import json
import shutil
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
SLUG = 'fused-android-team'
INSTALL_MANIFEST_KEY = 'skills/%s/package-manifest.json' % SLUG

spec = importlib.util.spec_from_file_location('builder', HERE / 'build_package.py')
b = importlib.util.module_from_spec(spec)
spec.loader.exec_module(b)


def render_installed(install_root):
    """Render the zcode bundle and stamp it as an installation manifest.

    The manifest key moves from the bundle root to skills/<slug>/ so the
    installed tree and the 移植zcode snapshot share one layout.
    installed_at stays at the first-install time (same install root) so
    repeated checks stay byte-idempotent; sync history lives in
    docs/history backups, not in this timestamp."""
    artifacts = dict(b.render(ROOT, 'zcode'))
    review_bytes = artifacts.pop('package-manifest.json')
    manifest = json.loads(review_bytes)
    manifest['status'] = 'installed'
    manifest['installed_at'] = _installed_at(install_root)
    manifest['install_root'] = str(install_root)
    manifest['review_manifest_sha256'] = b.sha(review_bytes)
    artifacts[INSTALL_MANIFEST_KEY] = (
        json.dumps(manifest, ensure_ascii=False, indent=2) + '\n').encode()
    return artifacts


def _installed_at(install_root):
    """Reuse the existing manifest timestamp when installing at the same root."""
    try:
        old = json.loads((install_root / INSTALL_MANIFEST_KEY).read_text())
    except (OSError, ValueError):
        old = None
    if (isinstance(old, dict) and old.get('install_root') == str(install_root)
            and isinstance(old.get('installed_at'), str)):
        return old['installed_at']
    return datetime.now().astimezone().isoformat()


def _unmanaged_files(root, expected, label):
    """Find package-namespaced files not named by the current rendered tree."""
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
    """Guard each tree against its own manifest before planning any writes.

    Missing files can be repaired; local edits, obsolete entries, unsafe paths
    and symlink descendants must be reconciled explicitly. A current rendered
    file is also accepted so a previously interrupted sync can resume.
    """
    errors, changes = [], []
    try:
        if install_root.is_symlink() or snapshot_root.is_symlink():
            raise ValueError('Refuse symlink destination root')
        install_root, snapshot_root = install_root.resolve(), snapshot_root.resolve()
        if (install_root.is_relative_to(snapshot_root)
                or snapshot_root.is_relative_to(install_root)):
            raise ValueError('Install and snapshot roots must not overlap')
        for rel in artifacts:
            _managed_path(rel)
        for root, label in ((install_root, 'installation'), (snapshot_root, 'snapshot')):
            manifest_path = _target(root, INSTALL_MANIFEST_KEY)
            old_files = {}
            if manifest_path.exists():
                old = json.loads(manifest_path.read_text())
                if (not isinstance(old, dict) or old.get('name') != SLUG
                        or old.get('host') != 'zcode' or old.get('status') != 'installed'
                        or not isinstance(old.get('files'), dict)):
                    raise ValueError('Invalid installation manifest: %s' % manifest_path)
                old_files = old['files']
                for rel, expected in old_files.items():
                    _managed_path(rel)
                    if (rel == INSTALL_MANIFEST_KEY or not isinstance(expected, str)
                            or len(expected) != 64
                            or any(c not in '0123456789abcdef' for c in expected)):
                        raise ValueError('Invalid manifest hash entry: %s' % rel)
                # Check all paths, including obsolete keys, before reading bytes.
                for rel in old_files:
                    _target(root, rel)
            obsolete = sorted(set(old_files) - set(artifacts))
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


def _managed_path(rel):
    if not isinstance(rel, str):
        raise ValueError('Unsafe manifest path')
    path = Path(rel)
    if (path.is_absolute() or '..' in path.parts or path.as_posix() != rel
            or not (rel.startswith('skills/%s/' % SLUG)
                    or (path.parent == Path('agents') and path.name.startswith('fused-android-')
                        and path.suffix == '.md'))):
        raise ValueError('Unsafe manifest path: %s' % rel)
    return path


def _target(root, rel):
    target = root / _managed_path(rel)
    for p in (target, *target.parents):
        if p.is_relative_to(root) and p.is_symlink():
            raise ValueError('Refuse symlink destination: %s' % p)
    if target.exists() and not target.is_file():
        raise ValueError('Destination is not a regular file: %s' % target)
    return target


def apply_writes(install_root, snapshot_root, backup_base, changes):
    """Back up every changed existing byte, then atomically write new bytes."""
    install_root, snapshot_root = install_root.resolve(), snapshot_root.resolve()
    backups = []
    # Complete all backups before replacing the first destination. Manifests
    # commit last so an interrupted apply retains the previous guard hashes.
    changes = sorted(changes, key=lambda item: (item[0].name == 'package-manifest.json', str(item[0])))
    for target, data in changes:
        if target.exists():
            area = 'installed' if target.is_relative_to(install_root) else 'snapshot'
            base = install_root if area == 'installed' else snapshot_root
            backup = backup_base / area / target.relative_to(base)
            backup.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(target, backup)
            backups.append(str(backup))
    for target, data in changes:
        target.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.NamedTemporaryFile(dir=target.parent, delete=False) as f:
            f.write(data)
            temp = Path(f.name)
        temp.replace(target)
    return backups


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--zcode-root', type=Path, default=Path.home() / '.zcode')
    parser.add_argument('--snapshot-root', type=Path, default=ROOT / '移植zcode')
    parser.add_argument('--apply', action='store_true',
                        help='Write install and snapshot after backup; default is a read-only check')
    args = parser.parse_args()
    if args.zcode_root.is_symlink() or args.snapshot_root.is_symlink():
        return _fail('Refuse symlink destination root')
    install_root = args.zcode_root.resolve()
    snapshot_root = args.snapshot_root.resolve()
    if install_root.is_relative_to(ROOT):
        return _fail('Refuse to install into the repository tree')
    try:
        artifacts = render_installed(install_root)
    except (OSError, ValueError) as exc:
        return _fail('render: %s' % exc)
    errors, changes = plan(install_root, snapshot_root, artifacts)
    result = {'ok': not errors, 'applied': False, 'team': SLUG,
              'planned_changes': len(changes), 'changed_files': [], 'errors': errors,
              'runtime_verified': False}
    if errors or not args.apply:
        print(json.dumps(result, ensure_ascii=False, indent=2))
        return 1 if errors else 0
    stamp = datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ-zcode-sync')
    backup_base = ROOT / 'docs' / 'history' / stamp
    try:
        backups = apply_writes(install_root, snapshot_root, backup_base, changes)
        verify_errors, remaining = plan(install_root, snapshot_root, artifacts)
    except (OSError, ValueError) as exc:
        print(json.dumps({'ok': False, 'applied': True, 'errors': ['sync: %s' % exc],
                          'note': 'interrupted apply; backups retained', 'runtime_verified': False},
                         ensure_ascii=False, indent=2))
        return 1
    result.update({'applied': True,
                   'changed_files': [str(t) for t, _ in changes],
                   'backups_dir': str(backup_base), 'backups': backups})
    result['errors'] = verify_errors + ['still out of sync: %s' % t for t, _ in remaining]
    result['ok'] = not result['errors']
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0 if result['ok'] else 1


def _fail(message):
    print(json.dumps({'ok': False, 'applied': False, 'errors': [message],
                      'runtime_verified': False}, ensure_ascii=False, indent=2))
    return 2


if __name__ == '__main__':
    sys.exit(main())
