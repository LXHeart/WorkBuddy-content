"""Read-only supplementary history and source inventory for this audit."""
import collections
import datetime as dt
import hashlib
import json
import re
import sqlite3
from pathlib import Path

OUT = Path(__file__).resolve().parent
TZ = dt.timezone(dt.timedelta(hours=8))
FUSION = OUT.parents[2]
def stamp(n):
    return dt.datetime.fromtimestamp(n / 1000, TZ).isoformat(timespec='seconds') if n else None
def clean(s):
    s = re.sub(r'(/platform 登录（)[^）\n]*', r'\1[凭据已省略；见原项目安全引用]', s)
    s = re.sub(r'(?i)(Bearer\s+)[A-Za-z0-9._~-]{20,}', r'\1[REDACTED]', s)
    s = re.sub(r'\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+', '[REDACTED_JWT]', s)
    return re.sub(r'\bsk-[A-Za-z0-9_-]{12,}', '[REDACTED_KEY]', s)
def sha(b): return hashlib.sha256(b).hexdigest()

c = sqlite3.connect('file:/Users/LXH/.zcode/cli/db/db.sqlite?mode=ro', uri=True)
c.row_factory = sqlite3.Row
roots = json.loads((OUT / 'session-metrics.json').read_text())
(OUT/'loaded-prompts').mkdir(exist_ok=True)
loads=[]
for root in roots:
    for row in c.execute("SELECT id,time_created,data FROM part WHERE session_id=? AND json_extract(data,'$.tool')='Skill' ORDER BY time_created",(root['id'],)):
        p=json.loads(row['data']);state=p.get('state',{});skill=state.get('input',{}).get('skill','')
        if not skill.startswith('fused-mp-'):continue
        output=state.get('output','')
        installed=Path('/Users/LXH/.zcode/skills')/skill/'SKILL.md'
        body=re.sub(r'^---\n.*?\n---\n','',installed.read_text(),flags=re.S).strip() if installed.exists() else ''
        file=OUT/'loaded-prompts'/f"{root['id']}--{row['id']}.md"
        file.write_text(clean(output))
        loads.append({'session':root['id'],'project':root['directory'],'part_id':row['id'],'time':stamp(row['time_created']),'skill':skill,'output_sha256':sha(output.encode()),'current_installed_body_contained':bool(body and body in output),'current_installed_body_sha256':sha(body.encode()),'file':str(file.relative_to(OUT))})
(OUT/'loaded-prompts-index.json').write_text(json.dumps(loads,ensure_ascii=False,indent=2))

selected=[
 'sess_subagent_agent_057264b2-d65c-45ec-b0a5-f27d705ffb3b',
 'sess_subagent_agent_a03328e7-647a-470d-a139-f797fc6d2f5d',
 'sess_subagent_agent_f13c6d00-f816-4c80-be31-bd347158a0c4',
 'sess_subagent_agent_5a08b69d-b5ae-42a9-8f58-5081a20aa804',
 'sess_subagent_agent_015c8e65-6bb9-4344-b33d-7d19c83d90c0',
 'sess_subagent_agent_0ac93b54-0d98-43c8-8d88-46df110079bb',
 'sess_subagent_agent_1d99571c-9d6b-4cdd-b790-30219b7e477f',
]
(OUT/'child-session-text').mkdir(exist_ok=True)
children=[]
for sid in selected:
    session=dict(c.execute('SELECT id,parent_id,directory,title,time_created FROM session WHERE id=?',(sid,)).fetchone())
    lines=[f"# {session['title']}",f'session: {sid}',f"parent: {session['parent_id']}",f"created: {stamp(session['time_created'])}"]
    text_count=0;calls=collections.Counter()
    for row in c.execute('SELECT p.id,p.time_created,p.data,m.data AS message_data FROM part p JOIN message m ON p.message_id=m.id WHERE p.session_id=? ORDER BY p.time_created,p.sequence',(sid,)):
        p=json.loads(row['data']);m=json.loads(row['message_data'])
        if p.get('type')=='tool':calls[p.get('tool','')]+=1
        if p.get('type')!='text' or p.get('synthetic') or m.get('synthetic') or m.get('semantics',{}).get('uiVisibility')=='hidden':continue
        value=p.get('text','')
        if value.strip():
            lines.extend([f"\n## {m.get('role')} | {stamp(row['time_created'])} | {row['id']}",clean(value)]);text_count+=1
    (OUT/'child-session-text'/f'{sid}.md').write_text('\n'.join(lines))
    children.append({**session,'text_parts':text_count,'tools':dict(calls)})
(OUT/'child-session-index.json').write_text(json.dumps(children,ensure_ascii=False,indent=2))

inventory=[]
for project,subdirs in [('/Users/LXH/claude/CC Helper',['miniprogram','prototype','tools']),('/Users/LXH/claude/y-2',['dining-saas/src/main','dining-saas/src/test','dining-admin/src','dining-platform/src','dining-miniapp/src'])]:
    for sub in subdirs:
        base=Path(project)/sub;files=[]
        for p in sorted(base.rglob('*')):
            if not p.is_file() or any(x in p.relative_to(base).parts for x in ['node_modules','miniprogram_npm','.git','dist','target','history','snapshots']):continue
            if p.suffix.lower() not in ['.js','.cjs','.mjs','.ts','.vue','.java','.wxml','.wxss','.json','.html','.css','.scss','.xml','.yml','.yaml','.properties']:continue
            b=p.read_bytes();files.append({'path':str(p.relative_to(Path(project))),'bytes':len(b),'lines':b.count(b'\n')+bool(b and not b.endswith(b'\n')),'sha256':sha(b)})
        inventory.append({'project':project,'subtree':sub,'file_count':len(files),'total_lines':sum(f['lines'] for f in files),'sha256_of_entries':sha(json.dumps(files,sort_keys=True,ensure_ascii=False).encode()),'files':files})
(OUT/'source-inventory.json').write_text(json.dumps(inventory,ensure_ascii=False,indent=2))

docs=[]
for project in ['/Users/LXH/claude/CC Helper','/Users/LXH/claude/y-2']:
    for sub in ['docs/requirements','docs/development','docs/testing']:
        files=list((Path(project)/sub).rglob('*.md'));active=[p for p in files if not any(s in ['history','snapshots'] for s in p.relative_to(Path(project)/sub).parts)]
        docs.append({'project':project,'subtree':sub,'markdown_files_including_history':len(files),'bytes_including_history':sum(p.stat().st_size for p in files),'markdown_files_excluding_history_snapshots':len(active),'bytes_excluding_history_snapshots':sum(p.stat().st_size for p in active)})
(OUT/'document-inventory.json').write_text(json.dumps(docs,ensure_ascii=False,indent=2))
print(json.dumps({'loaded_prompts':len(loads),'exact_current_body_matches':sum(x['current_installed_body_contained'] for x in loads),'selected_child_sessions':len(children),'source_inventory':[{k:v for k,v in x.items() if k!='files'} for x in inventory],'document_inventory':docs},ensure_ascii=False,indent=2))
