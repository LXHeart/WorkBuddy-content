#!/usr/bin/env python3
"""Read-only by default. Derive existing req/dev/test ZCode and Claude Code packages from source."""
from pathlib import Path
from datetime import datetime, timezone
import argparse
import hashlib
import json
import os
import re
import shutil

HERE = Path(__file__).resolve().parent
REPO = HERE.parent.parent
LINK = re.compile(r'(?<!!)\[([^\]\n]*)\]\((<[^>]+>|[^)\n]+)\)')


def digest(data):
    return hashlib.sha256(data).hexdigest()


def split_prompt(text):
    match = re.match(r'\A---\n(.*?)\n---\n(.*)\Z', text, re.S)
    if not match:
        raise ValueError('Missing frontmatter')
    return match.groups()


def check_prompt(text, name):
    """Validate the source fields this renderer uses without a YAML dependency."""
    front, _ = split_prompt(text)
    errors = []
    if not re.search(r'^name: ' + re.escape(name) + r'$', front, re.M):
        errors.append('frontmatter/file name mismatch')
    match = re.search(r'^description: (.+)$', front, re.M)
    if not match:
        errors.append('missing single-line description')
    else:
        value = match[1].strip()
        if value.startswith('"'):
            try:
                if not isinstance(json.loads(value), str): errors.append('description must be text')
            except ValueError:
                errors.append('invalid quoted description')
        elif not value.startswith("'") and ': ' in value:
            errors.append('quote description containing colon-space for valid YAML')
    return errors


def local_target(raw, source):
    raw = raw.strip().removeprefix('<').removesuffix('>')
    if re.match(r'^[a-zA-Z][\w+.-]*:', raw) or raw.startswith('#'):
        return None
    target, _, fragment = raw.partition('#')
    if not target:
        return None
    return (source.parent / target).resolve(), ('#' + fragment if fragment else '')


def rewrite_links(text, source, mapping):
    def repl(match):
        parsed = local_target(match[2], source)
        if parsed is None:
            return match[0]
        path, fragment = parsed
        dest = str(mapping.get(path, path)) + fragment
        if ' ' in dest:
            dest = '<' + dest + '>'
        return '[' + match[1] + '](' + dest + ')'
    return LINK.sub(repl, text)


def current_sources(team):
    return [p for p in team.rglob('*.md')
            if not {'history', '移植zcode', '移植claude'}.intersection(p.relative_to(team).parts)]


def check_links(files):
    errors = []
    count = 0
    for path in files:
        for match in LINK.finditer(path.read_text()):
            parsed = local_target(match[2], path)
            if parsed is not None:
                count += 1
                if not parsed[0].exists():
                    errors.append(f'broken link: {path}: {match[2]}')
    return errors, count


def check_runtime_closure(rendered, zcode, slug, entries=None):
    """Check the lead/member runtime reference graph without reading external files.

    Provenance pages that are not reachable from runtime entrypoints stay outside
    this graph. This proves packaging closure, not agent/tool availability.
    """
    zcode = zcode.resolve()
    files = {zcode / rel: data.decode() for rel, data in rendered.items()
             if rel.suffix == '.md'}
    if entries is None:
        pending = [zcode / 'skills' / slug / 'SKILL.md']
        pending.extend(p for p in files if p.parent == zcode / 'agents')
    else:
        pending = [zcode / entry for entry in entries]
    seen, errors = set(), []
    while pending:
        source = pending.pop()
        if source in seen:
            continue
        seen.add(source)
        if source not in files:
            errors.append(f'Runtime reference outside generated team: {source}')
            continue
        for match in LINK.finditer(files[source]):
            parsed = local_target(match[2], source)
            if parsed is not None:
                pending.append(parsed[0])
    return errors, seen


def build_artifacts(repo, zcode, config):
    """Pure rendering; all mapping roots explicit for migration tests."""
    repo, zcode = repo.resolve(), zcode.resolve()
    output = {}
    manifests = {}
    for kind, settings in config['teams'].items():
        if kind not in {'req', 'dev', 'test'}:
            raise ValueError('Only req/dev/test installations are managed')
        slug = f'fused-mp-{kind}-team'
        team = repo / '融合' / slug
        skill = zcode / 'skills' / slug
        lead = team / '提示词设计稿' / f'mp-{kind}-lead.md'
        mapping = {lead: skill / 'SKILL.md'}
        extra_sources = []
        adapter = settings.get('lead_adapter')
        if adapter:
            adapter_source = repo / '融合/fused-mp-tooling' / adapter
            extra_sources.append(adapter_source)
        for filename in config.get('shared_references', []):
            mapping[repo / '融合/fused-mp-tooling' / filename] = skill / 'references' / filename
        for folder in ['references', 'templates']:
            for p in sorted((team / folder).glob('*.md')):
                mapping[p] = skill / folder / p.name
        for agent in settings['agents']:
            mapping[team / '提示词设计稿' / f'{agent}.md'] = zcode / 'agents' / f'fused-{agent}.md'
        rendered = {}
        for source, dest in mapping.items():
            raw = source.read_text()
            if source == lead:
                _, body = split_prompt(raw)
                # WorkBuddy orchestration is mapped once, preserving professional ownership.
                body = body.replace('包根目录是本提示词上一级；安装后由入口提供实际包根。', '包根见下方 ZCode 适配。')
                body = re.sub(r'在支持 WorkBuddy 团队机制的环境[^\n]+',
                              'ZCode 中主会话承担主理人，使用现场真实 Agent 接口派发下表成员；不创建虚构 TeamCreate，不模拟成员发言。', body)
                body = body.replace('WorkBuddy环境仅由我TeamCreate，name=subagent_type使用对应Agent ID；其他宿主按runtime映射真实接口。',
                                    'ZCode中由主会话主理人使用真实Agent接口派发成员，subagent_type取下表标识；不虚构TeamCreate。')
                header = '---\nname: ' + slug + '\ndescription: ' + json.dumps(settings['description'], ensure_ascii=False) + '\n---\n'
                table = '\n'.join(f"| {v['label']} | `fused-{k}` |" for k, v in settings['agents'].items())
                adaptation = f'''\n## ZCode 适配与真实能力\n\n包根：`{skill}`。本入口由源主理人稿生成；专业成员如下，`subagent_type` 使用精确标识，其他参数按现场接口。\n\n| 席位 | Agent ID |\n|---|---|\n{table}\n\n- 专业产物由对应成员完成，成员消息经主理人中转；不派发主理人自己。工具、路径权限、并发、图片读取和浏览器均须按 runtime 核验；名单不是可用性证明。\n- grill 按包内规范执行；只有外部技能真实注册且适用时才可调用，不假定其他宿主的技能在本机可见。\n- 项目恢复入口沿用已有唯一 WORKING-CONTEXT，不复制融合档案的个人偏好或业务授权。\n- 新建派发不等于干净上下文。独立评审先核父会话继承、代理复用及作者/他审历史，未知或污染不能宣称已验证隔离；详见 runtime。\n- 更新后在新会话核实际加载版本；本次包检查不证明角色运行、浏览器/微信操作、升级或恢复已经实测。\n'''
                if adapter:
                    adaptation = '\n' + rewrite_links(adapter_source.read_text(), adapter_source, mapping).replace('{{skill_root}}', str(skill))
                raw = header + body + adaptation
            elif source.parent.name == '提示词设计稿':
                _, body = split_prompt(raw)
                settings_agent = settings['agents'][source.stem]
                extras = settings_agent.get('zcode_frontmatter', {})
                if not isinstance(extras, dict):
                    raise ValueError('zcode_frontmatter must be an object')
                for key, value in extras.items():
                    if key not in {'model', 'thoughtLevel', 'color', 'injectAgentsMd'}:
                        raise ValueError(f'Unsupported ZCode frontmatter field: {key}')
                    expected = bool if key == 'injectAgentsMd' else str
                    if not isinstance(value, expected):
                        raise ValueError(f'Invalid ZCode frontmatter value: {key}')
                header = ('---\nname: fused-' + source.stem + '\ndescription: '
                          + json.dumps(settings_agent['description'], ensure_ascii=False)
                          + '\ntools: ' + settings_agent['tools'] + '\n'
                          + ''.join(key + ': ' + json.dumps(value, ensure_ascii=False) + '\n'
                                    for key, value in sorted(extras.items()))
                          + '---\n')
                raw = header + f'\n本席由主会话主理人（入口 `{slug}`）通过真实 Agent 工具派发。\n' + body
            data = rewrite_links(raw, source, mapping).encode()
            rendered[dest.relative_to(zcode)] = data
        if settings.get('self_contained_runtime'):
            closure_errors, _ = check_runtime_closure(rendered, zcode, slug)
            if closure_errors:
                raise ValueError('\n'.join(closure_errors))
        entries = [{'path': str(rel), 'sha256': digest(data)} for rel, data in sorted(rendered.items())]
        manifests[kind] = {
            'version': settings.get('version', config['version']), 'team': slug,
            'source_root': str(team), 'install_root': str(zcode),
            'config_sha256': digest(json.dumps(settings, ensure_ascii=False, sort_keys=True).encode()),
            'generator_sha256': digest(Path(__file__).read_bytes()),
            'source_files': [{'path': os.path.relpath(p, team), 'sha256': digest(p.read_bytes())} for p in sorted([*mapping, *extra_sources])],
            'files': entries,
            'runtime_verified': False,
        }
        rendered[Path('skills') / slug / 'package-manifest.json'] = (json.dumps(manifests[kind], ensure_ascii=False, indent=2) + '\n').encode()
        output[kind] = rendered
    return output, manifests


LICENSE_TEXT = ('This package is an internal prompt package. No rights granted '
                    'for redistribution.\n')


def readme_text(slug, settings):
    return f'''# {slug}

{settings['description']}

## 用途

Claude Code skills-dir 插件。入口技能为根目录 `SKILL.md`，用户以 `/{slug}`
进入；专业成员为 `agents/` 下的插件 agents，由主理人在会话中通过真实 Agent
工具派发，`subagent_type` 使用 `{slug}:<成员名>` 完整命名空间标识。

## 安装位置

- 生效文件：`~/.claude/skills/{slug}/`
- 仓库快照：`融合/{slug}/移植claude/skills/{slug}/`

两者由 `融合/fused-mp-tooling/team_package.py` 生成并保持一致。

## 使用

新开会话后输入 `/{slug}`，或直接描述需求由模型按 description 自动触发。
技能与 agents 在会话启动时加载；更新后须新开会话核对实际加载版本。
'''


def build_cc_artifacts(repo, cc_root, config):
    """Render Claude Code skills-dir plugins: one plugin dir per team under cc_root.

    Plugin agents are namespaced `<slug>:fused-mp-<kind>-<role>`; the adaptation
    section and all links point into the plugin directory itself.
    """
    repo, cc_root = repo.resolve(), cc_root.resolve()
    output = {}
    manifests = {}
    for kind, settings in config['teams'].items():
        if kind not in {'req', 'dev', 'test'}:
            raise ValueError('Only req/dev/test installations are managed')
        slug = f'fused-mp-{kind}-team'
        team = repo / '融合' / slug
        skill = cc_root / 'skills' / slug
        lead = team / '提示词设计稿' / f'mp-{kind}-lead.md'
        mapping = {lead: skill / 'SKILL.md'}
        extra_sources = []
        cc_adapter = settings.get('cc_adapter')
        if cc_adapter:
            adapter_source = repo / '融合/fused-mp-tooling' / cc_adapter
            extra_sources.append(adapter_source)
        for filename in config.get('shared_references', []):
            mapping[repo / '融合/fused-mp-tooling' / filename] = skill / 'references' / filename
        for folder in ['references', 'templates']:
            for p in sorted((team / folder).glob('*.md')):
                mapping[p] = skill / folder / p.name
        for agent in settings['agents']:
            mapping[team / '提示词设计稿' / f'{agent}.md'] = skill / 'agents' / f'fused-{agent}.md'
        appendix_source = None
        appendix_name = settings.get('cc_runtime_appendix')
        if appendix_name:
            appendix_source = repo / '融合/fused-mp-tooling' / appendix_name
            extra_sources.append(appendix_source)
        rendered = {}
        for source, dest in mapping.items():
            raw = source.read_text()
            if appendix_source and source.name == 'runtime.md' and source.parent.name == 'references':
                raw = raw.rstrip() + '\n\n' + rewrite_links(
                    appendix_source.read_text(), appendix_source, mapping)
            if source == lead:
                _, body = split_prompt(raw)
                body = body.replace('包根目录是本提示词上一级；安装后由入口提供实际包根。', '包根见下方 Claude Code 适配。')
                body = re.sub(r'在支持 WorkBuddy 团队机制的环境[^\n]+',
                              'Claude Code 中主会话承担主理人，使用真实 Agent 工具派发下表成员（subagent_type 取完整标识）；不模拟成员发言。', body)
                body = body.replace('WorkBuddy环境仅由我TeamCreate，name=subagent_type使用对应Agent ID；其他宿主按runtime映射真实接口。',
                                    'Claude Code中由主会话主理人使用真实Agent工具派发成员，subagent_type取下表完整标识；不虚构TeamCreate。')
                header = ('---\nname: ' + slug + '\ndescription: '
                          + json.dumps(settings['description'], ensure_ascii=False) + '\n---\n')
                ns = slug
                table = '\n'.join(f"| {v['label']} | `{ns}:fused-{k}` |" for k, v in settings['agents'].items())
                base_adaptation = f'''\n## Claude Code 适配与真实能力

包根：`{skill}`（skills-dir 插件，`~/.claude/skills/{slug}/.claude-plugin/plugin.json`）。本入口由源主理人稿生成；专业成员为 skills-dir 插件 agents，`subagent_type` 使用下表完整命名空间标识，其他参数按现场接口。

| 席位 | Agent 标识 |
|---|---|
{table}

- 专业产物由对应成员完成，成员消息经主理人中转；不派发主理人自己。成员 tools 白名单显式声明（省略即继承全部工具并含派发权）；图片读取、浏览器与检索能力须按 runtime 现场核验，名单不是可用性证明。
- 子代理每次派发为全新上下文；跨成员共享依据由派发简报显式传入。独立评审先核继承与作者历史，未知或污染不能宣称已验证隔离；详见 runtime。
- grill 按包内规范执行；grill-me / grilling 等技能仅在真实注册且适用时调用，不假定其他宿主的技能在本机可见。
- 更新后在新会话核实际加载版本；本次包检查不证明角色运行、浏览器/微信操作、升级或恢复已经实测。
'''
                if cc_adapter:
                    base_adaptation = '\n' + rewrite_links(
                        adapter_source.read_text(), adapter_source, mapping
                    ).replace('{{skill_root}}', str(skill)).replace('{{plugin_ns}}', slug)
                raw = header + body + base_adaptation
            elif source.parent.name == '提示词设计稿':
                _, body = split_prompt(raw)
                settings_agent = settings['agents'][source.stem]
                header = ('---\nname: fused-' + source.stem + '\ndescription: '
                          + json.dumps(settings_agent['description'], ensure_ascii=False)
                          + '\ntools: ' + settings_agent['tools'] + '\n---\n')
                raw = header + f'\n本席由主会话主理人（入口 `{slug}`）通过真实 Agent 工具派发。\n' + body
            data = rewrite_links(raw, source, mapping).encode()
            rendered[dest.relative_to(cc_root)] = data
        rendered[(skill / '.claude-plugin' / 'plugin.json').relative_to(cc_root)] = (json.dumps(
            {'name': slug, 'description': settings['description'],
             'version': settings.get('version', config['version']), 'license': 'UNLICENSED'},
            ensure_ascii=False, indent=2) + '\n').encode()
        rendered[(skill / 'README.md').relative_to(cc_root)] = readme_text(
            slug, settings).encode()
        rendered[(skill / 'LICENSE').relative_to(cc_root)] = LICENSE_TEXT.encode()
        if settings.get('self_contained_runtime'):
            entries = [Path('skills') / slug / 'SKILL.md'] + [
                Path('skills') / slug / 'agents' / f'fused-{a}.md' for a in settings['agents']]
            closure_errors, _ = check_runtime_closure(rendered, cc_root, slug, entries)
            if closure_errors:
                raise ValueError('\n'.join(closure_errors))
        entries = [{'path': str(rel), 'sha256': digest(data)} for rel, data in sorted(rendered.items())]
        manifests[kind] = {
            'version': settings.get('version', config['version']), 'team': slug,
            'source_root': str(team), 'install_root': str(cc_root),
            'target': 'claude-code-skills-dir',
            'config_sha256': digest(json.dumps(settings, ensure_ascii=False, sort_keys=True).encode()),
            'generator_sha256': digest(Path(__file__).read_bytes()),
            'source_files': [{'path': os.path.relpath(p, team), 'sha256': digest(p.read_bytes())} for p in sorted([*mapping, *extra_sources])],
            'files': entries,
            'runtime_verified': False,
        }
        rendered[(skill / 'package-manifest.json').relative_to(cc_root)] = (
            json.dumps(manifests[kind], ensure_ascii=False, indent=2) + '\n').encode()
        output[kind] = rendered
    return output, manifests


def synchronize(repo, install_root, artifacts, apply=False, snapshot_dirname='移植zcode',
                require_existing=True):
    errors, changed = [], []
    for kind, rendered in artifacts.items():
        team = repo / '融合' / f'fused-mp-{kind}-team'
        old_manifest = install_root / 'skills' / team.name / 'package-manifest.json'
        if apply and require_existing and not (old_manifest.parent / 'SKILL.md').is_file():
            errors.append(f'Existing installation required: {old_manifest.parent}')
            continue
        # First adoption of the manually installed test team must preserve local edits.
        if apply and kind == 'test' and not old_manifest.exists():
            for rel in rendered:
                installed, snapshot = install_root / rel, team / snapshot_dirname / rel
                if installed.exists() or snapshot.exists():
                    if not (installed.is_file() and snapshot.is_file()
                            and installed.read_bytes() == snapshot.read_bytes()):
                        errors.append(f'Unmanaged test installation differs from snapshot; reconcile before sync: {installed}')
        if apply and old_manifest.exists():
            old = json.loads(old_manifest.read_text())
            for item in old['files']:
                p = install_root / item['path']
                desired = rendered.get(Path(item['path']))
                if p.exists() and digest(p.read_bytes()) != item['sha256'] and p.read_bytes() != desired:
                    errors.append(f'Local installation edited; reconcile before sync: {p}')
        for rel, data in rendered.items():
            for target in [install_root / rel, team / snapshot_dirname / rel]:
                if not target.exists() or target.read_bytes() != data:
                    changed.append((target, data, team))
    if errors or not apply:
        return errors, [str(p) for p, _, _ in changed]
    stamp = datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ-package-sync')
    for target, data, team in changed:
        if target.exists():
            area = 'installed' if target.is_relative_to(install_root) else 'snapshot'
            root = install_root if area == 'installed' else team / snapshot_dirname
            backup = team / 'history/snapshots' / stamp / area / target.relative_to(root)
            backup.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(target, backup)
        target.parent.mkdir(parents=True, exist_ok=True)
        temp = target.with_name(target.name + '.team-sync-tmp')
        temp.write_bytes(data)
        temp.replace(target)
    return [], [str(p) for p, _, _ in changed]


def process_target(repo, install_root, config, target, apply=False):
    """Run one host independently; report only completed writes as changed files."""
    is_cc = target == 'cc'
    prefix = 'cc ' if is_cc else ''
    error_prefix = 'cc: ' if is_cc else ''
    builder = build_cc_artifacts if is_cc else build_artifacts
    options = {'snapshot_dirname': '移植claude', 'require_existing': False} if is_cc else {}
    try:
        artifacts, _ = builder(repo, install_root, config)
    except (OSError, ValueError) as exc:
        return [f'{target} build: {exc}'], [], 0

    errors, changed, installed_count = [], [], 0
    try:
        sync_errors, differences = synchronize(repo, install_root, artifacts, apply, **options)
        errors.extend(error_prefix + e for e in sync_errors)
        if apply and not sync_errors:
            changed = differences
            verify_errors, remaining = synchronize(repo, install_root, artifacts, **options)
            errors.extend(error_prefix + e for e in verify_errors)
            errors.extend(prefix + 'still out of sync: ' + p for p in remaining)
        elif not apply:
            errors.extend(prefix + 'out of sync: ' + p for p in differences)
        installed = [install_root / rel for values in artifacts.values()
                     for rel in values if rel.suffix == '.md']
        if not errors and all(p.exists() for p in installed):
            more, installed_count = check_links(installed)
            errors.extend(error_prefix + e for e in more)
    except (OSError, ValueError) as exc:
        # An interrupted apply can leave partial writes; backups are retained.
        note = '; inspect backups and rerun checks for possible partial writes' if apply else ''
        errors.append(f'{target} sync/check: {exc}{note}')
    return errors, changed, installed_count


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--repo', type=Path, default=REPO)
    parser.add_argument('--zcode-root', type=Path, default=Path.home() / '.zcode')
    parser.add_argument('--cc-root', type=Path, default=Path.home() / '.claude',
                        help='Claude Code home; packages install under <root>/skills/<team>')
    parser.add_argument('--apply', action='store_true', help='Sync selected installs and snapshots after backup; ZCode must already exist')
    parser.add_argument('--target', choices=['all', 'zcode', 'cc'], default='zcode',
                        help='Default: zcode. Host failures are independent; shared source errors block all selected targets')
    parser.add_argument('--team', choices=['all', 'req', 'dev', 'test'], default='all',
                        help='Limit validation and synchronization to one team; default: all')
    args = parser.parse_args()
    repo, zcode = args.repo.resolve(), args.zcode_root.resolve()
    config = json.loads((repo / '融合/fused-mp-tooling/package-config.json').read_text())
    if args.team != 'all':
        config['teams'] = {args.team: config['teams'][args.team]}
    files = []
    for kind in config['teams']:
        team = repo / '融合' / f'fused-mp-{kind}-team'
        files.extend(current_sources(team))
        install_doc = team / '移植zcode/安装说明.md'
        if install_doc.exists(): files.append(install_doc)
    files.extend((repo / '融合/fused-mp-tooling').glob('*.md'))
    errors, count = check_links(files)
    for p in files:
        if p.parent.name == '提示词设计稿':
            try:
                errors.extend(f'{p}: {error}' for error in check_prompt(p.read_text(), p.stem))
            except ValueError as exc:
                errors.append(f'{p}: {exc}')
    target_errors = []
    changed, installed_count = [], 0
    cc_changed, cc_installed_count = [], 0
    # Only shared source errors block both hosts. Keep host errors separate until
    # every selected target has run, including in read-only mode.
    if not errors:
        if args.target in {'all', 'zcode'}:
            host_errors, changed, installed_count = process_target(
                repo, zcode, config, 'zcode', args.apply)
            target_errors.extend(host_errors)
        if args.target in {'all', 'cc'}:
            host_errors, cc_changed, cc_installed_count = process_target(
                repo, args.cc_root.resolve(), config, 'cc', args.apply)
            target_errors.extend(host_errors)
    errors.extend(target_errors)
    print(json.dumps({'ok': not errors, 'target': args.target, 'team': args.team,
                      'source_markdown': len(files), 'source_local_links': count,
                      'installed_local_links': installed_count,
                      'cc_installed_local_links': cc_installed_count,
                      'changed_files': changed if args.apply else [],
                      'cc_changed_files': cc_changed if args.apply else [],
                      'errors': errors, 'runtime_verified': False}, ensure_ascii=False, indent=2))
    return 1 if errors else 0

if __name__ == '__main__':
    raise SystemExit(main())
