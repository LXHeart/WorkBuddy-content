"""Read-only ZCode history extraction; all derived files stay in this audit folder."""
import collections
import datetime as dt
import hashlib
import json
import re
import sqlite3
from pathlib import Path

OUT = Path(__file__).resolve().parent
ROOTS = ['/Users/LXH/claude/CC Helper', '/Users/LXH/claude/y-2']
TZ = dt.timezone(dt.timedelta(hours=8))
SINCE = int(dt.datetime(2026, 11, 1, tzinfo=TZ).timestamp()*1000)

def stamp(n):
    return dt.datetime.fromtimestamp(n/1000, TZ).isoformat(timespec='seconds') if n else None

def clean(s):
    s = re.sub(r'(?i)(Bearer\s+)[A-Za-z0-9._~-]{20,}', r'\1[REDACTED]', s)
    s = re.sub(r'\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+', '[REDACTED_JWT]', s)
    s = re.sub(r'\bsk-[A-Za-z0-9_-]{12,}', '[REDACTED_KEY]', s)
    return s

con = sqlite3.connect('file:/Users/LXH/.zcode/cli/db/db.sqlite?mode=ro', uri=True)
con.row_factory = sqlite3.Row
sessions = [dict(r) for r in con.execute('SELECT id,parent_id,directory,title,time_created,time_updated FROM session WHERE directory IN (?,?) ORDER BY time_created', ROOTS)]
roots = [r for r in sessions if not r['parent_id'] and r['time_created'] >= SINCE]
summary = []
(OUT/'session-text').mkdir(exist_ok=True)
for root in roots:
    sid = root['id']
    rows = con.execute('SELECT p.id,p.time_created,p.data,m.data AS message_data FROM part p JOIN message m ON p.message_id=m.id WHERE p.session_id=? ORDER BY p.time_created,p.sequence', (sid,))
    lines = [f"# {root['title']}", f"session: {sid}", f"project: {root['directory']}", f"created: {stamp(root['time_created'])}"]
    tools = collections.Counter()
    errors = collections.Counter()
    skills = []
    user_count = 0
    for row in rows:
        p = json.loads(row['data']); m = json.loads(row['message_data'])
        typ = p.get('type'); role = m.get('role')
        ref = f"{stamp(row['time_created'])} | {row['id']}"
        if typ == 'text' and not p.get('synthetic') and not m.get('synthetic') and m.get('semantics',{}).get('uiVisibility') != 'hidden':
            val = p.get('text','')
            if not val.strip(): continue
            if role == 'user': user_count += 1
            lines += [f'\n## {role} | {ref}', clean(val)]
        elif typ == 'tool':
            name = p.get('tool',''); state = p.get('state',{}); inp=state.get('input',{})
            tools[name]+=1
            if state.get('status')=='error': errors[name]+=1
            if name.lower()=='skill':
                skill=inp.get('skill',''); out=state.get('output','')
                skills.append({'skill':skill,'part_id':row['id'],'time':stamp(row['time_created']),'output_sha256':hashlib.sha256(out.encode()).hexdigest()})
                lines += [f'\n## skill | {ref}', json.dumps(skills[-1],ensure_ascii=False)]
            if name in ['AskUserQuestion','Agent','workflow']:
                picked = {k:v for k,v in inp.items() if k in ['questions','subagent_type','description','name','resume','agent_id']}
                if picked: lines += [f'\n## dispatch/question | {name} | {ref}', clean(json.dumps(picked,ensure_ascii=False))]
    (OUT/'session-text'/f'{sid}.md').write_text('\n'.join(lines))
    summary.append({**root,'created':stamp(root['time_created']),'updated':stamp(root['time_updated']),'direct_children':sum(s['parent_id']==sid for s in sessions),'user_text_parts':user_count,'tools':dict(tools),'tool_error_statuses':dict(errors),'skills':skills})
(OUT/'session-metrics.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2))
print('root sessions since Nov 1:',len(roots),'indexed sessions including older/children:',len(sessions))
for r in summary:
    print(r['directory'].split('/')[-1],r['id'],r['created'][:16],r['direct_children'],sum(r['tools'].values()),','.join(x['skill'] for x in r['skills']),r['title'][:42])
