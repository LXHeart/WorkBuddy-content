import json, subprocess, threading, queue, sys, time
from pathlib import Path
out=Path('/Users/LXH/claude/WorkBuddy-content/融合/fused-android-team/docs/environment/evidence/2026-11-21')
err=(out/'mcp-server.stderr.log').open('a')
p=subprocess.Popen(['/Users/LXH/.local/bin/fused-android-mcp'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=err,text=True,bufsize=1)
q=queue.Queue()
def reader():
 for line in p.stdout:
  try:q.put(json.loads(line))
  except ValueError:print('non-json',line[:200],flush=True)
threading.Thread(target=reader,daemon=True).start()
seq=0
def request(method,params):
 global seq
 seq+=1
 data={'jsonrpc':'2.0','id':seq,'method':method,'params':params}
 p.stdin.write(json.dumps(data)+'\n');p.stdin.flush()
 end=time.monotonic()+120
 while time.monotonic()<end:
  msg=q.get(timeout=max(.1,end-time.monotonic()))
  if msg.get('id')==seq:
   with (out/'mcp-transcript.jsonl').open('a') as f:f.write(json.dumps({'time':time.strftime('%Y-%m-%dT%H:%M:%S%z'),'request':data,'response':msg},ensure_ascii=False)+'\n')
   return msg
 raise TimeoutError(method)
try:
 print(json.dumps(request('initialize',{'protocolVersion':'2025-03-26','capabilities':{},'clientInfo':{'name':'fused-android-install-verification','version':'1.0'}})),flush=True)
 p.stdin.write(json.dumps({'jsonrpc':'2.0','method':'notifications/initialized'})+'\n');p.stdin.flush()
 result=request('tools/list',{})
 (out/'mcp-tools.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n')
 print('READY tools='+str(len(result.get('result',{}).get('tools',[]))),flush=True)
 for line in sys.stdin:
  if line.strip()=='quit':break
  try:
   data=json.loads(line);res=request(data['method'],data.get('params',{}));print(json.dumps(res,ensure_ascii=False),flush=True)
  except Exception as e:print('ERROR',str(e),flush=True)
finally:
 p.terminate()
 try:p.wait(timeout=5)
 except subprocess.TimeoutExpired:p.kill();p.wait()
 err.close()
