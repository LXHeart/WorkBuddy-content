import fs from 'node:fs';
import path from 'node:path';

const ignored=new Set(['.git','.dsh','.dart_tool','node_modules','build','.gradle']);
export function searchWorkspace({root,target,query,mode='text',offset=0,limit=30,allowed,traverse=allowed}) {
  if(typeof query!=='string'||(!query&&mode!=='files')||query.length>500)throw new Error('Text query must be 1..500 characters; use mode=files with empty query to list authorized files');
  if(!['text','files'].includes(mode)||!Number.isInteger(offset)||offset<0||!Number.isInteger(limit)||limit<1||limit>50)throw new Error('Invalid search options');
  let scanned=0,bytes=0,incomplete=false,skipped=0;const matches=[];
  function visit(file){
    if(scanned>=5000||bytes>=16*1024*1024||matches.length>=5000){incomplete=true;return;}
    if(!traverse(file))return;
    const stat=fs.lstatSync(file);if(stat.isSymbolicLink())return;
    if(stat.isDirectory()){
      for(const entry of fs.readdirSync(file).sort())if(!ignored.has(entry))visit(path.join(file,entry));
      return;
    }
    if(!stat.isFile()||!allowed(file))return;scanned++;
    const name=path.relative(root,file).split(path.sep).join('/');
    if(mode==='files'){if(name.includes(query))matches.push({path:name});return;}
    if(stat.size>1024*1024){skipped++;return;}
    bytes+=stat.size;const text=fs.readFileSync(file,'utf8');if(text.includes('\0'))return;
    const lines=text.split(/\r?\n/);
    for(let i=0;i<lines.length;i++){
      if(matches.length>=5000){incomplete=true;break;}
      if(lines[i].includes(query))matches.push({path:name,line:i+1,text:lines[i].slice(0,350)});
    }
  }
  visit(target);
  return {matches:matches.slice(offset,offset+limit),total:matches.length,nextOffset:offset+limit<matches.length?offset+limit:null,scanned,skipped,incomplete,next:incomplete?'Narrow the directory to complete the search.':null};
}
