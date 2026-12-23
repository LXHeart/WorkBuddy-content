#!/usr/bin/env python3
"""Validate source and build portable review bundles; never writes host installs."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import tempfile
import tomllib

ROOT = Path(__file__).resolve().parents[1]
HOSTS = ('codex', 'zcode', 'claude')
LINK = re.compile(r'\[[^\]\n]*\]\(([^)\n]+)\)')


def sha(data):
    return hashlib.sha256(data).hexdigest()


def split_prompt(text):
    parts = text.split('---', 2)
    if len(parts) != 3 or parts[0].strip():
        raise ValueError('Missing prompt frontmatter')
    return parts[1], parts[2].lstrip()


def destination(raw, source):
    raw = raw.strip().strip('<>')
    if re.match(r'^[a-zA-Z][a-zA-Z0-9+.-]*:', raw) or raw.startswith('#'):
        return None
    return (source.parent / raw.split('#', 1)[0]).resolve()


def check_source(root):
    config = json.loads((root / 'package-config.json').read_text())
    if config['name'] != 'fused-android-team':
        raise ValueError('Unexpected package name')
    front, _ = split_prompt((root / 'SKILL.md').read_text())
    if not re.search(r'^name: fused-android-team$', front, re.M):
        raise ValueError('Wrong skill name')
    if not re.search(r'^description: .+', front, re.M):
        raise ValueError('Missing skill description')
    ids = [r['id'] for r in config['roles']]
    if len(set(ids)) != len(ids) or any(not re.fullmatch(r'android-[a-z-]+', x) for x in ids):
        raise ValueError('Duplicate or unsafe role IDs')
    prompts = {p.stem for p in (root / '提示词设计稿').glob('*.md')}
    if prompts != set(ids) | {'android-lead'}:
        raise ValueError('Role manifest does not match prompts')
    for role in config['roles']:
        front, _ = split_prompt((root / '提示词设计稿' / (role['id'] + '.md')).read_text())
        if f"name: {role['id']}\n" not in front:
            raise ValueError(f"Role identity mismatch: {role['id']}")
        extras = role.get('zcode_frontmatter', {})
        if not isinstance(extras, dict):
            raise ValueError(f"Invalid zcode_frontmatter: {role['id']}")
        for key, value in extras.items():
            if key not in {'model', 'thoughtLevel', 'color', 'injectAgentsMd'}:
                raise ValueError(f"Unsupported ZCode frontmatter field: {key}")
            if not isinstance(value, bool if key == 'injectAgentsMd' else str):
                raise ValueError(f"Invalid ZCode frontmatter value: {key}")
    files = [root / 'SKILL.md']
    for folder in ['references', 'templates', '提示词设计稿']:
        files.extend((root / folder).glob('*.md'))
    for p in files:
        for raw in LINK.findall(p.read_text()):
            target = destination(raw, p)
            if target is not None and not target.exists():
                raise ValueError(f'Broken source link: {p.relative_to(root)} -> {raw}')
    return config


def render(root, host):
    config = check_source(root)
    slug = config['name']
    skill = Path('skills') / slug
    mapping = {(root / 'SKILL.md').resolve(): skill / 'SKILL.md'}
    for folder in ['references', 'templates']:
        for p in sorted((root / folder).glob('*.md')):
            if p.name != 'sources.md':
                mapping[p.resolve()] = skill / folder / p.name
    for role in config['roles']:
        ext = '.toml' if host == 'codex' else '.md'
        mapping[(root / '提示词设计稿' / (role['id'] + '.md')).resolve()] = Path('agents') / ('fused-' + role['id'] + ext)

    def rewrite(text, source, dest):
        def replace(match):
            raw = match.group(1)
            target = destination(raw, source)
            if target is None:
                return match.group()
            if target not in mapping:
                raise ValueError(f'Runtime reference outside package: {source} -> {raw}')
            rel = Path(os.path.relpath(mapping[target], dest.parent)).as_posix()
            if '#' in raw:
                rel += '#' + raw.split('#', 1)[1]
            return match.group().replace('(' + raw + ')', '(' + rel + ')')
        return LINK.sub(replace, text)

    out = {}
    for source, dest in mapping.items():
        text = source.read_text()
        if source.parent.name == '提示词设计稿':
            role = next(r for r in config['roles'] if r['id'] == source.stem)
            _, body = split_prompt(text)
            body = rewrite(body, source, dest)
            name = 'fused-' + role['id']
            if host == 'codex':
                text = '\n'.join(f'{k} = {json.dumps(v, ensure_ascii=False)}' for k, v in {
                    'name': name, 'description': role['description'], 'developer_instructions': body
                }.items()) + '\n'
                tomllib.loads(text)
            else:
                header = f'---\nname: {name}\ndescription: {json.dumps(role["description"], ensure_ascii=False)}\n'
                if host == 'zcode':
                    # Sorted json.dumps extras keep byte parity with the mp-team
                    # generator, so fused-team-console format-drift checks work.
                    header += 'tools: Read, Write, Edit, Bash, Glob, Grep, WebSearch, WebFetch\n'
                    header += ''.join(key + ': ' + json.dumps(value, ensure_ascii=False) + '\n'
                                      for key, value in sorted(role.get('zcode_frontmatter', {}).items()))
                text = header + f'---\n\n{body}'
        else:
            text = rewrite(text, source, dest)
            if source.name == 'SKILL.md':
                text += '\n首次派发先读本包生成的 [宿主适配](references/host-runtime.md)。\n'
        out[dest.as_posix()] = text.encode()
    host_docs = {
        'codex': '成员配置为用户级 agents/*.toml。使用本会话真实派发工具；若提供 agent_type 则传下表ID，task_name用于任务名。独立发现需要新上下文；若接口支持 fork_turns="none" 则显式使用，并提供完整最小简报。工具/schema变化以现场为准。模型和工具沿宿主配置，不写入ZCode字段。',
        'claude': '本包采用用户级 ~/.claude/skills 与 ~/.claude/agents 布局，不是插件命名空间。按实际 Agent 工具把下表ID传给角色参数；不得擅自加插件前缀。成员未限制tools字段以继承宿主可用工具，但仍受角色职责与授权约束。是否能访问MCP及上下文独立性必须实测。',
        'zcode': '本包采用 ~/.zcode/skills 与 ~/.zcode/agents 布局，通过实际Agent工具派发下表ID。工具白名单只声明已知基础工具，不猜MCP工具前缀；MCP对子席的实际可见性在任务启动时核实。仅主理人能访问时按runtime移交操作并署明，不改用ADB界面输入。模型与thoughtLevel由本包 package-config.json 逐席配置并随安装写入（经 fused-team-console 协议变更），账号不写入、不从参考团复制。席位可另配降级链（fused-team-console 第七节）：额度耗尽时链内自动切换并开新会话按工作共识续跑；主理人自身模型不降级。'
    }
    text = f'# {host} 适配说明\n\n包版本：{config["version"]}。主会话承担主理人。\n\n{host_docs[host]}\n\n'
    text += '同一角色可重复创建多个真实实例，角色ID不变，任务名与宿主agent-id分别唯一；按并发规范分工和整合。仅发多条消息不等于多个并行实例，不通过复制角色配置增加并发。\n\n'
    text += '| 专业角色 | 宿主角色ID |\n|---|---|\n'
    text += ''.join(f'| {r["title"]} | fused-{r["id"]} |\n' for r in config['roles'])
    text += '\n生成适配包不等于安装或注册成功；安装状态以目标目录的安装清单为准。安装必须同时复制skills和agents，保留相对目录结构；只复制SKILL会缺规范和模板。安装后在新会话验证入口、角色、MCP及独立性。不得宣称文件检查已证明完整业务运行。\n'
    out[(skill / 'references/host-runtime.md').as_posix()] = text.encode()
    # Check the rendered reference closure (TOML body must be decoded first).
    virtual = Path('/__android_bundle__')
    for name, data in out.items():
        text = data.decode()
        if name.endswith('.toml'):
            text = tomllib.loads(text)['developer_instructions']
        for raw in LINK.findall(text):
            target = destination(raw, virtual / name)
            if target is not None:
                try:
                    target_name = target.relative_to(virtual).as_posix()
                except ValueError:
                    raise ValueError(f'Escaping rendered link: {name} -> {raw}')
                if target_name not in out:
                    raise ValueError(f'Broken rendered link: {name} -> {raw}')
    inputs = list(mapping) + [root / 'package-config.json', Path(__file__).resolve()]
    manifest = {
        'schema': 1, 'name': slug, 'version': config['version'], 'host': host,
        'status': 'review-bundle-not-installed', 'runtime_verified': False,
        'sources': {str(p.relative_to(root)): sha(p.read_bytes()) for p in sorted(inputs)},
        'files': {p: sha(data) for p, data in sorted(out.items())}
    }
    out['package-manifest.json'] = (json.dumps(manifest, ensure_ascii=False, indent=2) + '\n').encode()
    return out


def write_bundle(dest, artifacts):
    # Only a prior generated manifest authorizes replacing existing generated files.
    if dest.is_symlink():
        raise ValueError(f'Refuse symlink destination: {dest}')
    # macOS /var and /tmp may legitimately be symlinked ancestors.
    # Resolve the requested root, then protect all generated descendants.
    dest = dest.resolve()
    for name, data in artifacts.items():
        p = dest / name
        if any(x.is_symlink() for x in [p, *p.parents] if x.is_relative_to(dest)):
            raise ValueError(f'Refuse symlink output: {p}')
    old = {}
    manifest_path = dest / 'package-manifest.json'
    if dest.exists() and any(dest.iterdir()):
        if not manifest_path.exists():
            raise ValueError(f'Existing nonempty output has no manifest: {dest}')
        old = json.loads(manifest_path.read_text())['files']
        for name, expected in old.items():
            path = Path(name)
            if path.is_absolute() or '..' in path.parts:
                raise ValueError('Unsafe manifest path')
            p = dest / path
            if not p.is_file() or sha(p.read_bytes()) != expected:
                raise ValueError(f'Edited or missing generated file; preserve it: {p}')
    for name, data in artifacts.items():
        p = dest / name
        if name != 'package-manifest.json' and name not in old and p.exists() and p.read_bytes() != data:
            raise ValueError(f'Unmanaged output collision: {p}')
    # No deletions. Removed outputs must be resolved explicitly instead of left active.
    if set(old) - set(artifacts):
        raise ValueError('Obsolete generated files; use a new empty output directory')
    for name, data in artifacts.items():
        p = dest / name
        p.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.NamedTemporaryFile(dir=p.parent, delete=False) as f:
            f.write(data)
            temp = Path(f.name)
        temp.replace(p)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--host', choices=(*HOSTS, 'all'), default='all')
    parser.add_argument('--build', action='store_true', help='Write review bundles, never live installs')
    parser.add_argument('--output', type=Path, default=ROOT / '适配包')
    args = parser.parse_args()
    hosts = HOSTS if args.host == 'all' else (args.host,)
    rendered = {host: render(ROOT, host) for host in hosts}
    for host, artifacts in rendered.items():
        if args.build:
            if args.output.is_symlink():
                raise ValueError('Refuse symlink output directory')
            dest = args.output.absolute() / host
            # Prevent accidentally using an actual host install root as output.
            for home in [Path.home()/'.codex', Path.home()/'.zcode', Path.home()/'.claude']:
                if dest.resolve().is_relative_to(home.resolve()):
                    raise ValueError('This builder only writes review bundles, not host installations')
            write_bundle(dest, artifacts)
        print(f'{host}: validated {len(artifacts)} files; ' + ('review bundle written' if args.build else 'no files changed'))


if __name__ == '__main__':
    main()
