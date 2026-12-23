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
HOSTS = ('codex', 'zcode', 'claude', 'pi')
LINK = re.compile(r'\[[^\]\n]*\]\(([^)\n]+)\)')


def sha(data):
    return hashlib.sha256(data).hexdigest()


def unique_object(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError('Duplicate JSON key: %s' % key)
        result[key] = value
    return result


def read_json(path):
    return json.loads(path.read_text(encoding='utf-8'), object_pairs_hook=unique_object)


def validate_review_manifest(manifest, name, host):
    if (not isinstance(manifest, dict) or manifest.get('schema') != 1
            or manifest.get('name') != name or manifest.get('host') != host
            or manifest.get('status') != 'review-bundle-not-installed'
            or not isinstance(manifest.get('sources'), dict)
            or not isinstance(manifest.get('files'), dict)):
        raise ValueError('Invalid generated bundle manifest identity or structure')
    for rel, digest in manifest['files'].items():
        path = Path(rel) if isinstance(rel, str) else Path('.')
        if (not isinstance(rel, str) or not rel or path.is_absolute()
                or '..' in path.parts or path.as_posix() != rel
                or rel == 'package-manifest.json' or not isinstance(digest, str)
                or not re.fullmatch(r'[0-9a-f]{64}', digest)):
            raise ValueError('Invalid generated manifest entry: %s' % rel)
    for source, digest in manifest['sources'].items():
        if (not isinstance(source, str) or not source or not isinstance(digest, str)
                or not re.fullmatch(r'[0-9a-f]{64}', digest)):
            raise ValueError('Invalid generated source hash: %s' % source)
    return manifest['files']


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
    config = json.loads((root / 'package-config.json').read_text(encoding='utf-8'))
    if config['name'] != 'fused-android-team':
        raise ValueError('Unexpected package name')
    front, _ = split_prompt((root / 'SKILL.md').read_text(encoding='utf-8'))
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
        front, _ = split_prompt((root / '提示词设计稿' / (role['id'] + '.md')).read_text(encoding='utf-8'))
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
        for raw in LINK.findall(p.read_text(encoding='utf-8')):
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
        text = source.read_text(encoding='utf-8')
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
            elif host in ('claude', 'pi'):
                # pi 与 claude 同构:成员 .md frontmatter 仅 name/description。pi 按用户决定不写
                # model/thinking 等模型字段(模型交 pi 宿主默认,后续可经 pi-subagents 的
                # subagents.agentOverrides 配置),也不得携带 zcode 的 tools/zcode_frontmatter 字段
                text = (f'---\nname: {name}\n'
                        f'description: {json.dumps(role["description"], ensure_ascii=False)}\n'
                        f'---\n\n{body}')
            else:
                header = f'---\nname: {name}\ndescription: {json.dumps(role["description"], ensure_ascii=False)}\n'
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
        'zcode': '本包采用 ~/.zcode/skills 与 ~/.zcode/agents 布局，通过实际Agent工具派发下表ID。工具白名单只声明已知基础工具，不猜MCP工具前缀；MCP对子席的实际可见性在任务启动时核实。仅主理人能访问时按runtime移交操作并署明，不改用ADB界面输入。模型与thoughtLevel由本包 package-config.json 逐席配置并随安装写入（经可用的 fused-team-console 协议变更）；账户别名仅用于本机承载选择，不包含密钥，不从参考团复制配置。席位可另配降级链（fused-team-console 第七节）：额度耗尽时链内自动切换并开新会话按工作共识续跑；主理人自身模型不降级。席位降级链唯一真源是档案 package-config.json 的 roles[].fallbackChain（席位键为 id），链按设计不渲染进安装件 frontmatter，不得以安装件 frontmatter 判链。',
        'pi': '本包采用用户级 ~/.pi/agent/skills/fused-android-team 与 ~/.pi/agent/agents 布局:技能为整目录(SKILL.md、references、templates 同部署),成员为 agents/fused-android-*.md 共12个。pi 与 pi-subagents 在新进程启动时自动发现,无需注册或 /reload;改动这些文件后新开会话即生效。主会话承担主理人:先按 pi-subagents 流程授权委派(新会话先出现 subagents_enable,授权后换全量 subagent 工具),再把下表宿主角色ID(fused-android-*)填入 agent 参数按名派发;成员 frontmatter 仅 name/description、未 advertise,不进父提示目录,按名派发不受影响(advertise 只是目录展示),首次真实派发仍须新会话实测。成员不写 model/thinking 等模型字段:模型走 pi 宿主默认(settings.json 的 defaultModel)或 subagents.defaultModel / subagents.agentOverrides.<成员名>.model;pi-model-tiers 扩展只管理 task-implementer 一个文件,不接管本团成员,后续调模型经 agentOverrides 或直接编辑成员文件,不指望 /tiers 顺带同步。工具沿宿主默认集,不猜 MCP 工具:pi 前台子代理不加载环境扩展、吃不到 MCP 工具(pi-usage §8,设计如此),获授权的真实 Android 设备 GUI 操作仅由主理人通过 MCP 代为执行并在结果中署明，禁止使用本机模拟器/AVD和远程云设备,或实测确认可用通道后另行约定,不照搬 ZCode 的 MCP 假设。权限按 pi-permission-system 门禁:bash 与外部目录默认 ask,弹窗由用户应答;确需放行时在 config.json 增白名单,新增条目须同时写原命令与 rtk 改写前缀两份。同一角色可同名并行多实例(默认并发4、maxTasks 8),不复制成员文件、不改宿主并发配置;不新建与内置角色或 task-implementer 同名的成员;项目 .pi/agents 同名会遮蔽用户级定义,项目信任被拒时项目级 agents/技能/设置全部失效,派发前确认运行目录无同名遮蔽。'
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
    current_manifest = json.loads(artifacts['package-manifest.json'].decode(), object_pairs_hook=unique_object)
    bundle_name, host = current_manifest.get('name'), current_manifest.get('host')
    old = {}
    manifest_path = dest / 'package-manifest.json'
    if dest.exists() and any(dest.iterdir()):
        if not manifest_path.is_file():
            raise ValueError(f'Existing nonempty output has no manifest: {dest}')
        old = validate_review_manifest(read_json(manifest_path), bundle_name, host)
        for name, expected in old.items():
            path = Path(name)
            if path.is_absolute() or '..' in path.parts:
                raise ValueError('Unsafe manifest path')
            p = dest / path
            if any(x.is_symlink() for x in [p, *p.parents] if x.is_relative_to(dest)):
                raise ValueError(f'Refuse symlink output: {p}')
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


def check_bundle(dest, artifacts):
    """Check a generated bundle without writing or deleting any files."""
    if dest.is_symlink():
        raise ValueError(f'Refuse symlink bundle: {dest}')
    dest = dest.resolve()
    if not dest.is_dir():
        raise ValueError(f'Missing generated bundle: {dest}')
    expected_manifest = json.loads(
        artifacts['package-manifest.json'].decode(), object_pairs_hook=unique_object)
    name, host = expected_manifest.get('name'), expected_manifest.get('host')
    expected_files = validate_review_manifest(expected_manifest, name, host)
    manifest_path = dest / 'package-manifest.json'
    if not manifest_path.is_file() or manifest_path.is_symlink():
        raise ValueError(f'Missing or invalid generated manifest: {manifest_path}')
    actual_manifest = read_json(manifest_path)
    actual_files = validate_review_manifest(actual_manifest, name, host)
    if actual_manifest != expected_manifest:
        raise ValueError(f'Stale generated manifest: {manifest_path}')
    if actual_files != expected_files:
        raise ValueError(f'Stale manifest file hashes: {manifest_path}')

    expected_paths = set(artifacts)
    actual_paths = set()
    for path in dest.rglob('*'):
        if path.is_symlink():
            raise ValueError(f'Refuse symlink in generated bundle: {path}')
        if path.is_file():
            actual_paths.add(path.relative_to(dest).as_posix())
    extra = sorted(actual_paths - expected_paths)
    missing = sorted(expected_paths - actual_paths)
    if extra or missing:
        raise ValueError('Generated bundle file set differs; extra=%s missing=%s' % (extra, missing))
    for rel, expected in artifacts.items():
        path = dest / rel
        if path.read_bytes() != expected:
            raise ValueError(f'Stale generated file: {path}')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--host', choices=(*HOSTS, 'all'), default='all')
    parser.add_argument('--build', action='store_true', help='Write review bundles, never live installs')
    parser.add_argument('--check', action='store_true', help='Read-only compare existing review bundles with current sources')
    parser.add_argument('--output', type=Path, default=ROOT / '适配包')
    args = parser.parse_args()
    if args.build and args.check:
        parser.error('--build and --check are mutually exclusive')
    hosts = HOSTS if args.host == 'all' else (args.host,)
    rendered = {host: render(ROOT, host) for host in hosts}
    failures = []
    for host, artifacts in rendered.items():
        dest = args.output.absolute() / host
        if args.check:
            try:
                check_bundle(dest, artifacts)
            except (OSError, ValueError) as exc:
                failures.append(host)
                print(f'{host}: DRIFT: {exc}')
            else:
                print(f'{host}: checked {len(artifacts)} files; bundle matches current sources')
        elif args.build:
            if args.output.is_symlink():
                raise ValueError('Refuse symlink output directory')
            # Prevent accidentally using an actual host install root as output.
            for home in [Path.home()/'.codex', Path.home()/'.zcode', Path.home()/'.claude', Path.home()/'.pi']:
                if dest.resolve().is_relative_to(home.resolve()):
                    raise ValueError('This builder only writes review bundles, not host installations')
            write_bundle(dest, artifacts)
            print(f'{host}: validated {len(artifacts)} files; review bundle written')
        else:
            print(f'{host}: validated {len(artifacts)} files; no files changed')
    return 1 if failures else 0


if __name__ == '__main__':
    raise SystemExit(main())
