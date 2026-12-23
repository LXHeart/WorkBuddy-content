#!/usr/bin/env python3
"""PostToolUse hook: retro-optimize callback for the fused-android-team skill.

ZCode has no "skill finished" event, so this hook fires when the Skill tool
loads fused-android-team and injects an additionalContext instruction telling
the session to run a retrospective optimization pass after the whole workflow
wraps up. It also appends one JSON line per use to docs/validation/skill-usage.log
as a durable fallback record. The hook is fully defensive: any mismatch or
error exits 0 silently so skill loading is never blocked.
"""
import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path

SLUG = 'fused-android-team'
HERE = Path(__file__).resolve().parent
USAGE_LOG = HERE.parent / 'docs' / 'validation' / 'skill-usage.log'
LOG_HEADER = (
    '# fused-android-team skill usage log (one JSON line per Skill load, UTC).\n'
    '# Written by tooling/skill_usage_callback.py; retro records live beside this file.\n'
)

RETRO_INSTRUCTION = (
    '【fused-android-team 使用后复盘回调（钩子注入）】\n'
    '已加载 fused-android-team 安卓应用专家团。本条指令在本次技能工作全部收尾后'
    '（本期交付完成或用户明确结束使用）执行；中间阶段照常推进工作流，不打断、不提前复盘。\n'
    '收尾时执行复盘优化回调：\n'
    '1. 复盘本次运行：对照业务项目 docs/ 中的证据，梳理顺利环节与暴露的问题'
    '（流程、规范、模板、协作或环境）。\n'
    '2. 提出对技能包源文件（SKILL.md、references/、templates/）的修订建议，'
    '逐条附本次运行证据；确实无问题则一句话留痕。\n'
    '3. 用户明确要求整体复核/优化时，按本次明确范围直接落地，不重复索要同一授权；普通业务使用本身不等于授权修改全局技能。只修改 ' + str(HERE.parent) + '/ '
    '下的允许源文件，运行 tooling/build_package.py --build；需同步 ZCode 或 pi 时分别先只读检查，再通过 tooling/install_zcode.py --apply 或 tooling/install_pi.py --apply 守卫式同步；Codex/Claude 仅生成评审包。禁止手工覆盖安装目录或删除其他文件。\n'
    '4. 复盘记录以日期命名写入该档案 docs/validation/（如 2026-11-22-retro.md）；'
    '日志可写时本次加载会在 skill-usage.log 留痕；日志失败不阻塞复盘。'
)


def is_android_team_load(payload):
    """True when this PostToolUse event is a Skill call loading fused-android-team."""
    if not isinstance(payload, dict) or payload.get('tool_name') != 'Skill':
        return False
    tool_input = payload.get('tool_input')
    if not isinstance(tool_input, dict):
        return False
    skill = tool_input.get('skill') or tool_input.get('name') or ''
    return isinstance(skill, str) and skill.split(':')[-1] == SLUG


def append_usage_log():
    entry = {
        'ts': datetime.now(timezone.utc).isoformat(timespec='seconds'),
        'skill': SLUG,
        'project_dir': os.environ.get('ZCODE_PROJECT_DIR')
        or os.environ.get('CLAUDE_PROJECT_DIR') or '',
        'session_id': os.environ.get('CLAUDE_SESSION_ID') or '',
    }
    USAGE_LOG.parent.mkdir(parents=True, exist_ok=True)
    if not USAGE_LOG.exists():
        USAGE_LOG.write_text(LOG_HEADER, encoding='utf-8')
    with USAGE_LOG.open('a', encoding='utf-8') as fh:
        fh.write(json.dumps(entry, ensure_ascii=False) + '\n')


def main():
    try:
        raw = sys.stdin.read()
        payload = json.loads(raw) if raw.strip() else None
        if not is_android_team_load(payload):
            return 0
        try:
            append_usage_log()
        except OSError:
            pass  # log is a fallback nicety, never a blocker
        sys.stdout.write(
            json.dumps(
                {
                    'hookSpecificOutput': {
                        'hookEventName': 'PostToolUse',
                        'additionalContext': RETRO_INSTRUCTION,
                    }
                },
                ensure_ascii=False,
            )
            + '\n'
        )
    except Exception:
        pass  # silent pass: a broken hook must not block skill loading
    return 0


if __name__ == '__main__':
    sys.exit(main())
