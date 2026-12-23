#!/usr/bin/env python3
"""Build only the new team. Default: read-only check; no user-level installer."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import sys
import tomllib

ROOT = Path(__file__).resolve().parents[1]
LINK = re.compile(r'(?<!!)\[([^\]\n]*)\]\((<[^>]+>|[^)\n]+)\)')
TARGETS = ('portable', 'codex', 'zcode', 'claude')
PHASES = ('req', 'dev', 'test')
MEMBER_TOOLS = {'Read', 'Write', 'Edit', 'Bash', 'Glob', 'Grep', 'WebSearch', 'WebFetch'}
# 席位级 zcode frontmatter 白名单(与 fused-mp-tooling/fused-android-team 生成器一致;
# 经 fused-team-console 协议变更,注入仅限 zcode 宿主)
ZCODE_FM_FIELDS = {'model', 'thoughtLevel', 'color', 'injectAgentsMd'}

# Keep inherited professional details, but route execution through this team's
# current slice policy. Links are relative to the generated phase reference.
PHASE_GUIDANCE = {
    'dev/references/orchestration.md': ('delivery-loop.md', '本团按交付闭环确定首个可运行点、失败对象和增量复核；保留本页风险矩阵及原修复升级上限。'),
    'dev/references/testing.md': ('business-quality.md', '本团将本批关键例子、目标分支和实际消费者前移至首轮，按风险选用业务质量规范；本页保留具体测试方法。'),
    'dev/references/baseline.md': ('task-slicing.md', '本团按工作包复用输入闭包与证据差量；既有冻结材料不改写，本页继续约束可复现基线。'),
    'test/references/execution.md': ('delivery-loop.md', '本团遇阻先核失败对象与实际输入到消费者；沿用已有授权、STOP、修复计数及本页独立执行要求。'),
}


def member_extras(member):
    extras = member.get('zcode_frontmatter') or {}
    if not isinstance(extras, dict):
        raise ValueError(f"Invalid member zcode_frontmatter: {member['id']}")
    for key, value in extras.items():
        if key not in ZCODE_FM_FIELDS:
            raise ValueError(f"Unsupported member zcode_frontmatter field: {member['id']}: {key}")
        if not isinstance(value, bool if key == 'injectAgentsMd' else str):
            raise ValueError(f"Invalid member zcode_frontmatter value: {member['id']}: {key}")
    return extras


def member_source(root, member):
    if 'local_source' in member:
        rel = Path(member['local_source'])
        if (rel.is_absolute() or '..' in rel.parts or len(rel.parts) < 2
                or rel.parts[0] != '提示词设计稿' or rel.suffix != '.md'):
            raise ValueError(f"Unsafe local member source: {member['id']}: {rel}")
        source = (root / rel).resolve()
        if not source.is_relative_to((root / '提示词设计稿').resolve()) or not source.is_relative_to(root.resolve()):
            raise ValueError(f'Local member source escapes team directory: {source}')
        return source
    return (root.parent / f"fused-mp-{member['phase']}-team/提示词设计稿/{member['source_id']}.md").resolve()


def validate_tools(value, member_id):
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f'Missing member tools: {member_id}')
    names = [name.strip() for name in value.split(',')]
    if len(names) != len(set(names)) or not set(names).issubset(MEMBER_TOOLS):
        raise ValueError(f'Unsupported or delegating member tools: {member_id}: {value}')
    return value


def validate_config(root, config):
    if config.get('slug') != 'fused-wx-miniprogram-team':
        raise ValueError('Unexpected team identity')
    concurrency = config.get('concurrency', {})
    if not isinstance(concurrency, dict):
        raise ValueError('Invalid concurrency configuration')
    if (set(concurrency) != {'source', 'ask_if_unspecified', 'includes_root'}
            or concurrency['source'] != 'user_per_execution'
            or concurrency['ask_if_unspecified'] is not True
            or concurrency['includes_root'] is not True):
        raise ValueError('Invalid concurrency policy: require user value per execution, ask when missing, include root; no package-level default or cap')
    members = config.get('members')
    if not isinstance(members, list) or not members:
        raise ValueError('Expected a nonempty members list')
    ids, sources = set(), set()
    for member in members:
        phase, member_id = member.get('phase'), member.get('id')
        if phase not in PHASES:
            raise ValueError(f'Invalid member phase: {phase}')
        if not isinstance(member_id, str) or not re.fullmatch(r'fused-wx-miniprogram-' + phase + r'-[a-z0-9]+(?:-[a-z0-9]+)*', member_id):
            raise ValueError(f'Invalid member identity: {member_id}')
        if member_id in ids:
            raise ValueError(f'Duplicate member identity: {member_id}')
        ids.add(member_id)
        if ('local_source' in member) == ('source_id' in member):
            raise ValueError(f'Expected exactly one member source: {member_id}')
        if 'source_id' in member and (not isinstance(member['source_id'], str)
                or not re.fullmatch(r'mp-' + phase + r'-[a-z0-9]+(?:-[a-z0-9]+)*', member['source_id'])):
            raise ValueError(f'Invalid upstream member source: {member_id}')
        if 'local_source' in member and not isinstance(member['local_source'], str):
            raise ValueError(f'Invalid local member source: {member_id}')
        source = member_source(root, member)
        if source in sources:
            raise ValueError(f'Duplicate member source: {source}')
        sources.add(source)
        if not isinstance(member.get('label'), str) or not member['label'].strip():
            raise ValueError(f'Missing member label: {member_id}')
        if 'local_source' in member or 'tools' in member:
            validate_tools(member.get('tools'), member_id)
        if 'responsibility_scope' in member and not isinstance(member['responsibility_scope'], str):
            raise ValueError(f'Invalid responsibility_scope: {member_id}')
        member_extras(member)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def json_bytes(value):
    return (json.dumps(value, ensure_ascii=False, indent=2) + '\n').encode()


def split_prompt(text):
    match = re.fullmatch(r'---\n(.*?)\n---\n(.*)', text, re.S)
    if not match:
        raise ValueError('Missing prompt frontmatter')
    return match.groups()


def local_link(raw, source):
    raw = raw.strip().removeprefix('<').removesuffix('>')
    if re.match(r'^[\w+.-]+:', raw) or raw.startswith('#'):
        return None
    path, _, anchor = raw.partition('#')
    return (source.parent / path).resolve(), ('#' + anchor if anchor else '')


def rewrite_links(text, source, dest, mapping):
    def replace(match):
        parsed = local_link(match[2], source)
        if parsed is None:
            return match[0]
        path, anchor = parsed
        if path not in mapping:
            raise ValueError(f'Unmapped runtime dependency: {source}: {path}')
        relative = os.path.relpath(mapping[path], dest.parent) + anchor
        if ' ' in relative:
            relative = '<' + relative + '>'
        return f'[{match[1]}]({relative})'
    return LINK.sub(replace, text)


def replace_once(text, old, new, source):
    if text.count(old) != 1:
        raise ValueError(f'Review upstream semantic change before build: {source}: {old[:80]}')
    return text.replace(old, new, 1)


def adapt_source(text, key, members):
    """Explicit semantic patches first; identity substitutions apply to prose only."""
    patches = {
        'dev/references/orchestration.md': [(
            '小需求可裁剪 WF1（沿用架构，仅补任务依据）；代码交付必须有相应审查和 QA。',
            '已明确、可逆且不改变行为/契约/权限的文案微调由一个实现责任人处理，检查差异及必要显示即可，不强制独立QA/审查或新增测试；不得用于豁免已存在缺陷和高风险验证。其他小需求可裁剪 WF1（沿用架构，仅补任务依据），代码交付保留适用审查和QA。'), (
            '轻量：已证明低风险、影响局部、行为边界清楚的变更或修复，如纯文案/局部样式',
            '轻量：除上述文案微调外，已证明低风险、影响局部、行为边界清楚的变更或修复，如影响显示行为的局部样式'), (
            '集成负责人默认后端，无后端任务则主理人另指定；',
            '复杂跨模块接合由主理人指定集成专席；简单单域集成由该实现责任人承担；')],
        'dev/references/testing.md': [(
            '开发交付后的默认下一站是③ fused-mp-test-team 独立验收，由用户发起，不自动启动；用户/项目已明确选择 fullstack-e2e 等其他独立验收流程时沿用其选择。',
            '开发交付后的默认下一站是本团③独立验收；总主理人按 control 的 G4 核实当前范围的用户确认后内部启动，已有适用授权不重复询问。用户明确选用其他独立验收流程时按该决定交接，同周期只保留一个验收状态。')],
        'dev/templates/dev-handoff.md': [(
            '默认交付下一站：③ fused-mp-test-team 独立验收（用户发起）；用户已有明确其他验收入口时沿用并注明依据。',
            '默认交付下一站：本团③独立验收，由总主理人核 G4 的有效确认后内部启动；用户已有明确其他验收入口时沿用并注明依据。')],
        'dev/members/mp-dev-qa.md': [(
            '交付后按 testing 规范交给项目选定的独立验收入口（fused-mp-test-team 或 fullstack-e2e，由用户发起并核实际可用性）',
            '交付后按 testing 规范交本团独立验收阶段，由总主理人按 G4 核适用确认与实际能力；已有明确其他验收入口时按该决定交接')],
        'test/references/discussion.md': [(
            '由用户转交涉及①②的变更/缺陷报告，③不自行发起其他团队会话；归属与交接指针记state。',
            '总主理人按 G5/G6 核用户决定后内部转交涉及①②的变更/缺陷，③成员不自行派发或启动其他会话；归属、决定来源与交接指针记 state。'), (
            '并发未获有效确认仍按并发预算处理，不因问题框关闭自动取推荐值。',
            '本次执行未指定并发时主动询问，未答不派发，不因问题框关闭或沉默取默认值；真实待决业务事项也不能据此批准。')],
        'test/templates/defect-report.md': [(
            'A/B充分即可由用户转交，不因C区待定位阻塞受理。③不代②发起流程或修业务代码，不按错误实现放宽预期。',
            'A/B充分即可交总主理人核 G5 决定并内部转②，不因C区待定位阻塞受理。③成员不自行派发或修业务代码，不按错误实现放宽预期。')],
        'test/references/orchestration.md': [(
            '缺陷由用户转交②，③不自行发起②流程；③读②档案做回归核对，不代②确认其内部审查闭环。',
            '缺陷由总主理人按 G5 核适用修复/回归授权后内部转②，③成员不自行发起②流程；③读②交接做回归核对，不代②确认其内部审查闭环。'), (
            '到达用户停止边界，或本轮剩余项均只有外部解除条件时，完成恢复、对账和独立裁决；未完项保留BLOCKED/NOT-RUN及具体原因。',
            '到达用户停止边界，或本轮剩余项均只有外部解除条件时，完成恢复和对账，报告本次限定范围事实；完整周期裁决仅在本次范围包含它时派发，未请求时 verdict=pending。未完项保留BLOCKED/NOT-RUN及具体原因。'), (
            '对账完成表示条目去向清楚，不表示验证完成。到达用户停止边界时保留未完成事实与后续责任，不为填平缺口擅自续测；仍可将如实登记的缺口交裁决官判不通过或报告限定范围事实。team-check快照仍为可选。',
            '对账完成表示条目去向清楚，不表示验证完成。到达用户停止边界时保留未完成事实与后续责任，不为填平缺口擅自续测。仅设计/冒烟/一轮/指定回归只报告限定范围事实，未要求完整周期裁决时 verdict=pending，task_status 可 completed。仅在用户本次范围确实包含完整周期裁决时，才将如实登记的缺口交裁决官按证据规范给完整结论；未验证与已证实失败仍分列。team-check快照仍为可选。')],
        'test/references/defects.md': [(
            'A/B充分即可用户转交，C区不作为受理前置。',
            'A/B充分即可提交总主理人，核 G5 的适用用户决定后内部转交；C区不作为受理前置。'), (
            '## 用户转交与修复接入', '## 总主理人内部转交与修复接入')],
        'test/references/documents.md': [(
            '③缺陷主键；用户转交后记录②BUG-ID；无另设临时号',
            '③缺陷主键；总主理人核决定并内部转交后记录②BUG-ID；不另设临时号'), (
            '本团队档案根 WORKING-CONTEXT.md 仅记录团队设计过程',
            '本团队档案 docs/WORKING-CONTEXT.md 仅记录团队设计过程')],
        'shared/handoff-contract.md': [(
            '用户转交机制不变。',
            '本团由总主理人按 G5/G6 核适用用户决定后内部交接，用户无需手动搬运材料。')],
        'dev/references/runtime.md': [(
            '业务派发仍限本团已配置九个专业席的宿主映射，不借 general-purpose 等角色绕配额/容量/职责限制，不为重置累计用量换新席。',
            '业务派发仍限本团对应专业席及新命名空间的宿主映射；新角色尚未注册时只可按总运行规则使用通用代理显式加载该席正文，不得借此绕过配额、容量、职责或重置用量。'), (
            '没有有效确认时只推进主理人职责内的准备，落盘待答项、就绪队列和恢复位置；不能模拟专业席。',
            '本次执行未指定并发时主动询问；未获明确答复先做主理人职责内的只读准备，不派发、不模拟专业席，也不采用旧执行值作默认。'), (
            '总并发由本任务启动询问确定，不预设固定值；整棵任务树按统一并发预算计数。',
            '总并发由用户每次执行前指定；未指定主动询问，不设默认值或固定子席上限，整棵任务树最多同时活动N−1个子代理并受真实宿主容量约束。'), (
            '十席为角色编制，不要求十个同时运行。',
            '成员表为可轮换的角色编制，不要求全部调用或同时运行。')],
        'test/references/visual.md': [(
            '/absolute/package/scripts/visual_index.py',
            '/absolute/package/phases/test/scripts/visual_index.py')],
        'req/references/runtime.md': [(
            '本包包含设计档案和 ZCode 安装适配',
            '本包包含三阶段专业规范与宿主适配'), (
            '读取本任务已确认的 N、活动/预留名额及资源所有权',
            '读取本次执行用户已指定的N（未指定主动询问，不能按旧执行值默认）、活动/预留名额及资源所有权')],
    }
    for old, new in patches.get(key, []):
        text = replace_once(text, old, new, key)
    if key in {'req/templates/working-context.md', 'test/templates/state.md'}:
        text = replace_once(text, '续跑沿用 N 并核实际状态',
                            '本次执行前取用户指定N，未指定主动询问；旧N仅作历史，恢复仍核实际活动状态', key)
    if key in {f'{phase}/references/runtime.md' for phase in PHASES}:
        text = replace_once(text,
            '先取得用户总并发 N（含主会话），整棵任务树的子代理上限为 N - 1，并受真实宿主容量和资源约束。新建、恢复、唤醒、再委派统一核名额；未答不派发，满额排队，同任务续跑沿用已确认值。',
            '每次执行前采用用户本次明确指定的总并发N（含主会话）；未指定主动询问，未答不派发，不设默认值或固定子席上限。全树子代理上限N−1，并受真实宿主容量和资源约束。新建、恢复、唤醒统一核名额，成员不再委派；同一次已确认执行内批次/换席不重问，新的执行或跨会话续跑未给并发仍须问。', key)
    if key == 'dev/references/baseline.md':
        old = '/实际包根/scripts/baseline_manifest.py'
        if text.count(old) != 2:
            raise ValueError('Review changed baseline script command examples')
        text = text.replace(old, '/实际包根/phases/dev/scripts/baseline_manifest.py')

    # Replace host-specific legacy entry sections, retaining capability policies.
    if key == 'req/references/runtime.md':
        begin, end = text.index('## 团队适配'), text.index('## 视觉能力与可选技能')
        text = text[:begin] + ('## 团队适配\n\n由同一总主理人按包根 references/runtime.md 的实际宿主映射派发本阶段专业席，具体见成员表。'
                              '包内规范随技能部署；角色注册、原生图像与浏览器能力分别核验。可选外部技能未注册时执行包内方法，'
                              '不复制维护档案的个人偏好到业务项目。\n\n') + text[end:]
    if key == 'dev/references/runtime.md':
        text = replace_once(text,
            'WorkBuddy 使用实际 TeamCreate/Agent/SendMessage；由主理人建团，name=subagent_type 使用 Agent ID。ZCode 安装时主理人映射入口 skill、成员映射 agents，统一 fused- 前缀和所有引用。其他宿主建立“角色→实际调度标识/参数”映射，不虚构不存在的工具。',
            '宿主适配与新角色映射以包根 references/runtime.md 和 references/members.md 为准，使用实际工具，不创建阶段主理人子代理。', key)
    if key == 'test/references/runtime.md':
        begin, end = text.index('## 宿主与入口适配'), text.index('六席按需调度')
        text = text[:begin] + ('## 宿主与入口适配\n\n唯一总入口为 /fused-wx-miniprogram-team。'
                              '由总主理人直接派发本阶段专业席，具体见成员表；不再另起验收主理人。宿主和角色以包根运行规则及成员表为准。\n\n') + text[end:]
        text = text.replace('六席按需调度', '本阶段专业席按需调度').replace('六席实际派发', '本阶段专业席实际派发')
    if key == 'test/references/orchestration.md':
        text = text.replace('## 六席调度与参数卡', '## 专业席调度与参数卡')
        text = text.replace('六席是职责配置，不是每任务强制同时占用六个会话', '专业席是职责配置，不是每任务强制全部调用')

    # Cross-phase responsibility substitutions occur only in readable prose.
    def prose(part):
        part = part.replace('用户转交', '总主理人核适用用户决定后内部转交')
        part = part.replace('主理人「办得成」', '总主理人「统得好」')
        part = part.replace('需要再委派先报主理人核预算并预留名额，既有权限仍须满足；不得自行新建或唤醒后代绕过限制，',
                            '本席不再委派；需要其他专业席时只向总主理人请求调度，')
        part = part.replace('再委派先报主理人预留', '成员不得再委派，跨席需求由总主理人直接调度')
        part = part.replace('新建、恢复、唤醒、再委派统一核名额', '新建、恢复、唤醒统一核名额；本团成员不再委派')
        part = re.sub(r'(?<![\w-])req-team(?![\w-])', '需求阶段', part)
        part = part.replace('三团共用本规则。', '本团各阶段共用本规则。')
        part = part.replace('三团最小交接约定', '三阶段最小交接约定')
        for member in sorted((m for m in members if 'source_id' in m), key=lambda m: len(m['source_id']), reverse=True):
            for old in ('fused-' + member['source_id'], member['source_id']):
                part = re.sub(r'(?<![\w-])' + re.escape(old) + r'(?![\w-])', member['id'], part)
        for phase, label in (('req', '需求阶段'), ('dev', '开发阶段'), ('test', '独立验收阶段')):
            part = part.replace('fused-mp-' + phase + '-team', 'fused-wx-miniprogram-team（' + label + '）')
        return part
    pieces, offset = [], 0
    for match in LINK.finditer(text):
        pieces += [prose(text[offset:match.start()]), '[' + prose(match[1]) + '](' + match[2] + ')']
        offset = match.end()
    pieces.append(prose(text[offset:]))
    text = ''.join(pieces)
    if key == 'shared/concurrency.md':
        start = text.index('4. 成员需要再委派')
        end = text.index('5. 续跑先核', start)
        text = text[:start] + '4. 本团所有成员禁止再委派。需要其他专业席时回传总主理人，由其在释放前席并核全树预算后直接派发；不得借嵌套任务增加名额。\n' + text[end:]
    return text


def source_inventory(root, config):
    """Map upstream and team-owned member sources to portable output paths."""
    root = root.resolve()
    upstream = root.parent
    mapping, kinds = {}, {}
    for phase in PHASES:
        team = upstream / f'fused-mp-{phase}-team'
        for folder, pattern in (('references', '*.md'), ('templates', '*.md'), ('scripts', '*.py')):
            for source in sorted((team / folder).glob(pattern)):
                if source.name == 'sources.md':
                    continue  # Provenance is recorded separately, not a runtime dependency.
                mapping[source.resolve()] = Path('phases') / phase / folder / source.name
                kinds[source.resolve()] = f'{phase}/{folder}/{source.name}'
    for member in config['members']:
        source = member_source(root, member)
        mapping[source] = Path('members') / (member['id'] + '.md')
        kinds[source] = ('owned/member' if 'local_source' in member
                         else f"{member['phase']}/members/{member['source_id']}.md")
    for name in config['shared_sources']:
        source = upstream / 'fused-mp-tooling' / name
        mapping[source.resolve()] = Path('references') / name
        kinds[source.resolve()] = 'shared/' + name
    source = upstream / 'fused-mp-tooling/check_handoff.py'
    mapping[source.resolve()] = Path('scripts/check_handoff.py')
    kinds[source.resolve()] = 'shared/check_handoff.py'
    return mapping, kinds


def current_lock(root, config):
    root = root.resolve()
    sources, _ = source_inventory(root, config)
    sources = {source for source in sources if not source.is_relative_to(root)}
    sources.add((root / config['upstream_config']).resolve())
    sources.update((root.parent / f'fused-mp-{k}-team/提示词设计稿/mp-{k}-lead.md').resolve()
                   for k in ('req', 'dev', 'test'))
    return {'schema': 1, 'files': {os.path.relpath(p, root): sha(p.read_bytes()) for p in sorted(sources)}}


def verify_lock(root, config):
    path = root / 'sources.lock.json'
    if not path.exists():
        raise ValueError('Missing sources.lock.json; initialize after reviewing sources with --refresh-source-lock')
    if json.loads(path.read_text()) != current_lock(root, config):
        raise ValueError('Upstream sources changed. Review differences before --refresh-source-lock; no outputs written.')


def portable_artifacts(root, config):
    sources, kinds = source_inventory(root, config)
    lead = root / '提示词设计稿/wx-lead.md'
    mapping = {source: root / rel for source, rel in sources.items()}
    mapping[lead] = root / 'SKILL.md'
    for rel in config['owned_runtime']:
        mapping[root / rel] = root / rel
    # This upstream README is referenced only as an optional checker guide.
    mapping[root.parent / 'fused-mp-tooling/README.md'] = root / 'references/record-check.md'
    # Upstream prompts keep their read-only links; this team owns the replacement policy.
    mapping[root.parent / 'fused-mp-tooling/concurrency.md'] = root / 'references/concurrency.md'
    for rel in ('references/concurrency.md', 'references/handoff-contract.md', 'references/runtime-evidence.md',
                'references/members.md', 'scripts/check_handoff.py'):
        mapping[root / rel] = root / rel
    for rel in sources.values():
        mapping[root / rel] = root / rel
    members_by_source = {member_source(root, m): m for m in config['members']}
    result = {}
    for source, rel in sources.items():
        if source.suffix == '.py':
            result[rel] = source.read_bytes()
            continue
        raw = source.read_text()
        if rel.parts[0] == 'members':
            _, raw = split_prompt(raw)
            member = members_by_source[source]
            header = ('---\nname: ' + member['id'] + '\ndescription: '
                      + json.dumps(member['label'] + '，仅由 fused-wx-miniprogram-team 总主理人派发，执行本席职责。', ensure_ascii=False)
                      + '\n---\n\n')
            if 'local_source' not in member:
                raw = adapt_source(raw, kinds[source], config['members'])
            raw = header + raw
            raw = rewrite_links(raw, source, root / rel, mapping)
            if member.get('responsibility_scope'):
                raw += '\n## 本团职责细化\n\n' + rewrite_links(member['responsibility_scope'], root / rel, root / rel, mapping) + '\n'
            raw += ('\n## 新团运行约束\n\n本席由总主理人统得好直接派发；不自行再委派，不直连其他成员，'
                    '不扩大简报授权。遵守 [阶段确认](../references/control.md) 与 [运行规则](../references/runtime.md)。'
                    '①②③是本团内部阶段；测试角色不修业务代码。'
                    '按 [任务拆分](../references/task-slicing.md) 接收单一责任的任务包，'
                    '按 [证据边界](../references/evidence-boundaries.md) 回传事实与缺口。\n')
            result[rel] = raw.encode()
            continue
        raw = adapt_source(raw, kinds[source], config['members'])
        raw = rewrite_links(raw, source, root / rel, mapping)
        if kinds[source] in PHASE_GUIDANCE:
            reference, guidance = PHASE_GUIDANCE[kinds[source]]
            heading, separator, remainder = raw.partition('\n')
            raw = heading + '\n\n> [本团执行规则](../../../references/' + reference + ')：' + guidance + '\n' + separator + remainder
        result[rel] = raw.encode()
    _, body = split_prompt(lead.read_text())
    result[Path('SKILL.md')] = ('---\nname: ' + config['slug'] + '\ndescription: '
        + json.dumps(config['description'], ensure_ascii=False) + '\n---\n\n'
        + rewrite_links(body, lead, root / 'SKILL.md', mapping)).encode()
    for rel in config['owned_runtime']:
        path = root / rel
        raw = path.read_text()
        if path.suffix == '.md':
            raw = rewrite_links(raw, path, path, mapping)
        result[Path(rel)] = raw.encode()
    rows = ['# 专业成员与真实调度\n',
            f"总主理人直接派发以下{len(config['members'])}席，按需串行或在有效预算内调度；无需全部调用。标识统一使用新命名空间。"
            '角色配置尚未注册时仅按 [运行规则](runtime.md) 显式加载对应正文，不调用旧团角色。\n',
            '| 阶段 | 专业席 | 角色 ID | 本包正文 |\n|---|---|---|---|']
    for m in config['members']:
        rows.append(f"| {m['phase']} | {m['label']} | `{m['id']}` | [正文](../members/{m['id']}.md) |")
    result[Path('references/members.md')] = ('\n'.join(rows) + '\n').encode()
    return result


def toml_agent(name, description, body):
    # JSON string escapes are a compatible subset of TOML basic-string escapes.
    return ('name = ' + json.dumps(name, ensure_ascii=False)
            + '\ndescription = ' + json.dumps(description, ensure_ascii=False)
            + '\ndeveloper_instructions = ' + json.dumps(body, ensure_ascii=False) + '\n').encode()


def host_artifacts(root, config, portable, host):
    base = root / '适配包' / host
    skill = Path('skills') / config['slug']
    mapping = {root / rel: base / skill / rel for rel in portable}
    output = {}
    for rel, data in portable.items():
        if rel.suffix == '.md':
            data = rewrite_links(data.decode(), root / rel, base / skill / rel, mapping).encode()
        output[skill / rel] = data
    upstream = json.loads((root / config['upstream_config']).read_text())
    for m in config['members']:
        member_rel = Path('members') / (m['id'] + '.md')
        _, body = split_prompt(portable[member_rel].decode())
        suffix = '.toml' if host == 'codex' else '.md'
        agent_rel = (skill / 'agents' if host == 'claude' else Path('agents')) / (m['id'] + suffix)
        body = rewrite_links(body, root / member_rel, base / agent_rel, mapping)
        description = m['label'] + '，仅由 ' + config['slug'] + ' 总主理人派发。'
        if host == 'codex':
            data = toml_agent(m['id'], description, body)
            tomllib.loads(data.decode())
        else:
            tools = m['tools'] if 'tools' in m else upstream['teams'][m['phase']]['agents'][m['source_id']]['tools']
            validate_tools(tools, m['id'])
            lines = ['---', 'name: ' + m['id'],
                     'description: ' + json.dumps(description, ensure_ascii=False),
                     'tools: ' + tools]
            if host == 'zcode':
                # 排序注入 + json 引号字符串,字节风格对齐 mp/android 生成器
                extras = member_extras(m)
                lines += [key + ': ' + json.dumps(extras[key], ensure_ascii=False)
                          for key in sorted(extras)]
            data = ('\n'.join(lines) + '\n---\n\n' + body).encode()
        output[agent_rel] = data
    if host == 'claude':
        output[skill / '.claude-plugin/plugin.json'] = json_bytes({
            'name': config['slug'], 'version': '1.0.0',
            'description': config['description'], 'agents': './agents/'})
    lines = [f'\n## 本适配包目标：{host}\n',
             '角色正文与包内规范均使用相对链接，按包含该链接的文件所在目录解析。'
             '此副本是待安装适配包；先核宿主实际注册，不能仅因文件存在宣称可调用。\n',
             '| 专业席 | 安装后需核验的角色标识 |\n|---|---|']
    for m in config['members']:
        identifier = (config['slug'] + ':' if host == 'claude' else '') + m['id']
        lines.append(f"| {m['label']} | `{identifier}` |")
    output[skill / 'SKILL.md'] += ('\n'.join(lines) + '\n').encode()
    return output


def validate_output(files, base, config):
    absolute = {base / rel: data for rel, data in files.items()}
    errors, links, agents = [], 0, 0
    for path, data in absolute.items():
        if path.suffix not in {'.md', '.toml'}:
            continue
        text = data.decode()
        if path.suffix == '.toml':
            parsed = tomllib.loads(text)
            if set(parsed) != {'name', 'description', 'developer_instructions'}:
                errors.append(f'Unexpected TOML schema: {path}')
            text = parsed['developer_instructions']
            agents += 1
        for match in LINK.finditer(text):
            parsed = local_link(match[2], path)
            if parsed:
                links += 1
                if parsed[0] not in absolute:
                    errors.append(f'Reference outside generated runtime: {path}: {match[2]}')
        if re.search(r'fused-mp-(?:req|dev|test)-(?:team|analyst|designer|platform|prototyper|reviewer|architect|backend|qa|adjudicator|executor|visual|mini|admin)', text):
            errors.append(f'Old team role/entry remains in runtime: {path}')
        if '用户转交' in text or '由用户发起' in text:
            errors.append(f'Old manual handoff remains: {path}')
    if errors:
        raise ValueError('\n'.join(errors))
    return {'file_count': len(files), 'local_links': links, 'codex_agents': agents, 'runtime_closed': True}


def render_all(root, config):
    root = root.resolve()
    validate_config(root, config)
    verify_lock(root, config)
    portable = portable_artifacts(root, config)
    packages = {'portable': portable}
    for host in TARGETS[1:]:
        packages[host] = host_artifacts(root, config, portable, host)
    source_files = dict(json.loads((root / 'sources.lock.json').read_text())['files'])
    for rel in ['package-config.json', 'sources.lock.json', '提示词设计稿/wx-lead.md',
                'tooling/build_package.py', *config['owned_runtime'],
                *(m['local_source'] for m in config['members'] if 'local_source' in m)]:
        source_files[rel] = sha((root / rel).read_bytes())
    stats = {}
    for host, files in packages.items():
        base = root if host == 'portable' else root / '适配包' / host
        stats[host] = validate_output(files, base, config)
        manifest = {'schema': 1, 'team': config['slug'], 'version': config['version'],
                    'target': host, 'installed': False, 'runtime_verified': False,
                    'source_files': source_files,
                    'files': {str(rel): sha(data) for rel, data in sorted(files.items())}}
        files[Path('package-manifest.json')] = json_bytes(manifest)
    return packages, stats


def safe_path(base, rel):
    if rel.is_absolute() or '..' in rel.parts:
        raise ValueError(f'Unsafe output path: {rel}')
    dest = base / rel
    if not dest.resolve().is_relative_to(base.resolve()):
        raise ValueError(f'Output escapes root via symlink: {dest}')
    return dest


def write_or_check(root, packages, write=False, owned=()):
    root = root.resolve()
    changes = []
    # Check every destination and drift before the first mutation.
    for host, files in packages.items():
        if host not in TARGETS:
            raise ValueError(f'Unknown output target: {host}')
        base = root if host == 'portable' else root / '适配包' / host
        if not base.resolve().is_relative_to(root):
            raise ValueError(f'Output base escapes team directory: {base}')
        old_manifest = base / 'package-manifest.json'
        old = json.loads(old_manifest.read_text()).get('files', {}) if old_manifest.exists() else {}
        for rel, expected in old.items():
            if host == 'portable' and rel in owned:
                continue  # Intentionally edited source-owned runtime documents.
            dest = safe_path(base, Path(rel))
            if write and (not dest.is_file() or sha(dest.read_bytes()) != expected):
                raise ValueError(f'Generated file changed or missing; reconcile before writing: {dest}')
        retired = set(old) - {str(r) for r in files}
        if retired:
            raise ValueError(f'Retired generated paths require explicit reconciliation: {sorted(retired)}')
        for rel, data in files.items():
            dest = safe_path(base, rel)
            if dest.is_file() and dest.read_bytes() == data:
                continue
            if write and dest.exists() and str(rel) not in old and rel.name != 'package-manifest.json':
                if not (host == 'portable' and str(rel) in owned):
                    raise ValueError(f'Refusing to overwrite untracked output: {dest}')
            changes.append((dest, data))
            if write and dest.with_name(dest.name + '.build-tmp').exists():
                raise ValueError(f'Unfinished temporary output requires reconciliation: {dest}')
    if write:
        for dest, data in changes:
            dest.parent.mkdir(parents=True, exist_ok=True)
            temp = dest.with_name(dest.name + '.build-tmp')
            temp.write_bytes(data)
            temp.replace(dest)
    return [str(p.relative_to(root)) for p, _ in changes]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    action = parser.add_mutually_exclusive_group()
    action.add_argument('--write', action='store_true', help='Generate only inside this team directory')
    action.add_argument('--refresh-source-lock', action='store_true', help='After review, record current upstream hashes; no build')
    args = parser.parse_args()
    config = json.loads((ROOT / 'package-config.json').read_text())
    try:
        validate_config(ROOT, config)
        if args.refresh_source_lock:
            value = current_lock(ROOT, config)
            path = ROOT / 'sources.lock.json'
            if path.exists() and path.read_bytes() != json_bytes(value):
                backup = ROOT / 'docs/source-lock-history' / (sha(path.read_bytes()) + '.json')
                backup.parent.mkdir(parents=True, exist_ok=True)
                backup.write_bytes(path.read_bytes())
            path.write_bytes(json_bytes(value))
            print(json.dumps({'source_files_locked': len(value['files'])}))
            return 0
        packages, stats = render_all(ROOT, config)
        changes = write_or_check(ROOT, packages, args.write, config['owned_runtime'])
        print(json.dumps({'mode': 'write' if args.write else 'check', 'packages': stats,
                          'changed_or_different_count': len(changes), 'paths': changes[:12],
                          'user_installation_written': False, 'runtime_verified': False}, ensure_ascii=False, indent=2))
        return 0 if args.write or not changes else 1
    except (ValueError, OSError, KeyError) as exc:
        print(str(exc), file=sys.stderr)
        return 2


if __name__ == '__main__':
    sys.exit(main())
