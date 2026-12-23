#!/usr/bin/env python3
"""Guarded ZCode installer for fused-wx-miniprogram-team.

build_package.py only writes review bundles inside this team directory; this
script is the compliant installation entry (fused-android-team parity):
render via build_package, compare against the installed manifest, refuse local
edits and unmanaged collisions, back up changed bytes to
docs/history/<UTC stamp>-zcode-sync/, then atomically write ~/.zcode/{agents,skills}
and the 移植zcode snapshot. Read-only by default; --apply performs the writes.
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
SLUG = 'fused-wx-miniprogram-team'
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
    config = json.loads((ROOT / 'package-config.json').read_text())
    packages, _stats = b.render_all(ROOT, config)
    # render_all 的键是 Path:归一为 str,与 manifest files 的 JSON 键同域(守卫比对才成立)
    artifacts = {str(rel): data for rel, data in packages['zcode'].items()}
    review_bytes = artifacts.pop('package-manifest.json')
    manifest = json.loads(review_bytes)
    manifest['installed'] = True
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


def plan(install_root, snapshot_root, artifacts):
    """Diff the render against install+snapshot; refuse hand-edited installs.

    Guard parity with team_package / fused-android-team: an installed file whose
    bytes differ from the manifest record AND from the new render is a local
    edit; missing files are recreated, obsolete keys and unmanaged collisions
    are hard errors."""
    errors, changes = [], []
    manifest_path = install_root / INSTALL_MANIFEST_KEY
    old_files = {}
    if manifest_path.exists():
        try:
            old = json.loads(manifest_path.read_text())
        except (OSError, ValueError) as exc:
            return ['Unreadable installation manifest: %s (%s)' % (manifest_path, exc)], []
        files = old.get('files') if isinstance(old, dict) else None
        if not isinstance(files, dict):
            return ['Invalid installation manifest files map: %s' % manifest_path], []
        old_files = files
    for rel, expected in sorted(old_files.items()):
        p = install_root / rel
        if p.is_file() and b.sha(p.read_bytes()) != expected and p.read_bytes() != artifacts.get(rel):
            errors.append('Local installation edited; reconcile before sync: %s' % p)
    obsolete = sorted(set(old_files) - set(artifacts))
    if obsolete:
        errors.append('Obsolete manifest entries; resolve explicitly: %s' % ', '.join(obsolete))
    for rel in sorted(set(artifacts) - set(old_files)):
        if rel == INSTALL_MANIFEST_KEY:
            continue  # the installer's own output; guards live on the manifest itself
        for target in (install_root / rel, snapshot_root / rel):
            if target.exists() and target.read_bytes() != artifacts[rel]:
                errors.append('Unmanaged destination exists: %s' % target)
    for rel, data in sorted(artifacts.items()):
        for target in (install_root / rel, snapshot_root / rel):
            if not target.exists() or target.read_bytes() != data:
                changes.append((target, data))
    return errors, changes


def apply_writes(install_root, snapshot_root, backup_base, changes):
    """Back up every changed existing byte, then atomically write new bytes."""
    backups = []
    for target, data in changes:
        if target.exists():
            area = 'installed' if target.is_relative_to(install_root) else 'snapshot'
            base = install_root if area == 'installed' else snapshot_root
            backup = backup_base / area / target.relative_to(base)
            backup.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(target, backup)
            backups.append(str(backup))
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
