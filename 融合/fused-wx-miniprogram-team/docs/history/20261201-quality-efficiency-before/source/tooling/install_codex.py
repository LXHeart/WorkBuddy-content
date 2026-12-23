#!/usr/bin/env python3
"""Guarded Codex sync. Read-only by default; --apply writes this team's files only."""
import argparse
from datetime import datetime, timezone
import importlib.util
import json
from pathlib import Path
import re
import shutil
import sys
import tempfile

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
SLUG = 'fused-wx-miniprogram-team'
RECORD = ROOT / 'docs/validation/codex-installation.json'
spec = importlib.util.spec_from_file_location('codex_builder', HERE / 'build_package.py')
b = importlib.util.module_from_spec(spec)
spec.loader.exec_module(b)


def managed_path(base, rel):
    """Only this team's skill subtree and prefixed TOML agents are installable."""
    path = Path(rel)
    in_skill = len(path.parts) >= 3 and path.parts[:2] == ('skills', SLUG)
    agent = (len(path.parts) == 2 and path.parts[0] == 'agents'
             and re.fullmatch(r'fused-wx-miniprogram-(req|dev|test)-[a-z0-9-]+\.toml', path.name))
    if not (in_skill or agent):
        raise ValueError(f'Unmanaged Codex path: {rel}')
    destination = b.safe_path(base, path)
    for parent in (destination, *destination.parents):
        if parent == base:
            break
        if parent.is_symlink():
            raise ValueError(f'Symlink in Codex destination: {parent}')
    return destination


def verified_bundle(root):
    """Accept only a fully rebuilt bundle matching all current source hashes."""
    config = json.loads((root / 'package-config.json').read_text())
    packages, stats = b.render_all(root, config)
    base = root / '适配包/codex'
    expected = packages['codex']
    for rel, data in expected.items():
        path = b.safe_path(base, rel)
        if not path.is_file() or path.read_bytes() != data:
            raise ValueError(f'Codex bundle stale, missing or edited; rebuild before installing: {path}')
    manifest_bytes = expected[Path('package-manifest.json')]
    manifest = json.loads(manifest_bytes)
    artifacts = {str(rel): data for rel, data in expected.items() if rel != Path('package-manifest.json')}
    if {rel: b.sha(data) for rel, data in artifacts.items()} != manifest['files']:
        raise ValueError('Codex bundle manifest hashes do not match its files')
    for rel in artifacts:
        managed_path(base, rel)
    return artifacts, manifest, b.sha(manifest_bytes), stats['codex']


def read_record(path, install_root):
    if path.is_symlink():
        raise ValueError(f'Symlink installation record: {path}')
    if not path.exists():
        return None
    record = json.loads(path.read_text())
    if (not isinstance(record, dict) or record.get('team') != SLUG
            or record.get('target') != 'codex' or record.get('install_root') != str(install_root)
            or record.get('installed') is not True or not isinstance(record.get('files'), dict)):
        raise ValueError(f'Invalid or mismatched Codex installation record: {path}')
    for rel, digest in record['files'].items():
        managed_path(install_root, rel)
        if not isinstance(digest, str) or not re.fullmatch(r'[0-9a-f]{64}', digest):
            raise ValueError(f'Invalid installation hash: {rel}')
    return record


def plan(install_root, artifacts, previous):
    """Check the entire old baseline and every new destination before any write."""
    errors, changes = [], []
    old = previous['files'] if previous else {}
    obsolete = sorted(set(old) - set(artifacts))
    if obsolete:
        errors.append('Obsolete installed paths require explicit reconciliation: ' + ', '.join(obsolete))
    for rel, digest in sorted(old.items()):
        path = managed_path(install_root, rel)
        if not path.is_file():
            errors.append(f'Managed installation file missing: {path}')
        elif b.sha(path.read_bytes()) != digest:
            errors.append(f'Local installation edited; reconcile before sync: {path}')
    for rel, data in sorted(artifacts.items()):
        path = managed_path(install_root, rel)
        if rel not in old and path.exists():
            errors.append(f'Unmanaged destination exists: {path}')
        if not path.is_file() or path.read_bytes() != data:
            changes.append((path, data))
    return errors, changes


def installation_record(root, install_root, artifacts, manifest, manifest_sha, checks, previous):
    files = {rel: b.sha(data) for rel, data in sorted(artifacts.items())}
    changed = previous is None or any(previous.get(key) != value for key, value in (
        ('version', manifest['version']), ('review_manifest_sha256', manifest_sha), ('files', files)))
    now = datetime.now().astimezone().isoformat()
    updated_at = now if changed else previous.get('updated_at', previous.get('installed_at', now))
    return {
        'installed_at': previous['installed_at'] if previous and 'installed_at' in previous
                        else now,
        'updated_at': updated_at,
        'team': SLUG, 'version': manifest['version'], 'target': 'codex',
        'source': str(root / '适配包/codex'), 'install_root': str(install_root),
        'installed': True, 'runtime_verified': False,
        'review_manifest_sha256': manifest_sha,
        'checks': {**checks, 'installed_hashes_match': True},
        'files': files,
        'note': 'Static installation verified. Fresh-session role discovery, dispatch, and business workflow remain unverified.',
    }


def apply_writes(install_root, record_path, backup_root, changes, record_bytes):
    """Back up every existing changed file, then replace each file atomically."""
    writes = list(changes)
    if not record_path.is_file() or record_path.read_bytes() != record_bytes:
        writes.append((record_path, record_bytes))
    backups = []
    # Complete all backup copies before replacing the first installed file.
    for path, _ in writes:
        if path.exists():
            rel = Path('record/codex-installation.json') if path == record_path else Path('installed') / path.relative_to(install_root)
            backup = b.safe_path(backup_root, rel)
            if backup.exists():
                raise ValueError(f'Backup destination already exists: {backup}')
            backup.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(path, backup)
            backups.append(str(backup))
    for path, data in writes:
        path.parent.mkdir(parents=True, exist_ok=True)
        temporary = None
        try:
            with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as output:
                output.write(data)
                temporary = Path(output.name)
            temporary.replace(path)
        finally:
            if temporary is not None and temporary.exists():
                temporary.unlink()
    return backups


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--codex-root', type=Path, default=Path.home() / '.codex')
    parser.add_argument('--record', type=Path, default=RECORD)
    parser.add_argument('--apply', action='store_true')
    args = parser.parse_args()
    install_root = args.codex_root.resolve()
    record_path = args.record.absolute()
    result = {'team': SLUG, 'target': 'codex', 'ok': False, 'applied': False, 'runtime_verified': False}
    try:
        if install_root.is_relative_to(ROOT) or record_path.resolve().is_relative_to(install_root):
            raise ValueError('Install root must be outside this team; installation record must be outside the Codex root')
        artifacts, manifest, manifest_sha, checks = verified_bundle(ROOT)
        previous = read_record(record_path, install_root)
        errors, changes = plan(install_root, artifacts, previous)
        record = installation_record(ROOT, install_root, artifacts, manifest, manifest_sha, checks, previous)
        record_bytes = b.json_bytes(record)
        record_changed = not record_path.is_file() or record_path.read_bytes() != record_bytes
        result.update(ok=not errors, planned_changes=len(changes), record_changed=record_changed,
                      version=manifest['version'], review_manifest_sha256=manifest_sha, errors=errors)
        if errors or not args.apply:
            print(json.dumps(result, ensure_ascii=False, indent=2))
            return 1 if errors else 0
        # Recheck the whole baseline immediately before the first backup/write.
        if read_record(record_path, install_root) != previous:
            raise ValueError('Installation record changed during preflight')
        errors, fresh_changes = plan(install_root, artifacts, previous)
        if errors or fresh_changes != changes:
            raise ValueError('Installation changed during preflight: ' + '; '.join(errors))
        stamp = datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ-codex-sync')
        backup_root = ROOT / 'docs/history' / stamp
        result['applied'] = True
        backups = apply_writes(install_root, record_path, backup_root, changes, record_bytes)
        verify_errors, remaining = plan(install_root, artifacts, record)
        result.update(ok=not verify_errors and not remaining,
                      errors=verify_errors + [f'Still out of sync: {path}' for path, _ in remaining],
                      changed_files=[str(path) for path, _ in changes], backups=backups,
                      backups_dir=str(backup_root) if backups else None)
        print(json.dumps(result, ensure_ascii=False, indent=2))
        return 0 if result['ok'] else 1
    except (OSError, ValueError, KeyError) as exc:
        result.update(ok=False, errors=[str(exc)])
        print(json.dumps(result, ensure_ascii=False, indent=2))
        return 2


if __name__ == '__main__':
    sys.exit(main())
