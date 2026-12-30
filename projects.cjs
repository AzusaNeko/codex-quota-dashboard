'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const idFor=id=>crypto.createHash('sha256').update('project:'+id).digest('hex').slice(0,24);
const isoDay=t=>new Date(t+28800000).toISOString().slice(0,10);
function normalize(value){
 if(typeof value!=='string'||!value)return '';
 const s=value.replace(/^\\\\\?\\/,'').replaceAll('\\','/');
 if(!/^(?:[a-z]:\/|\/(?!\/))/i.test(s))return '';
 const clean=path.posix.normalize(s).replace(/\/+$/,'');
 if(!clean||/^[a-z]:$/i.test(clean))return '';
 return /^[a-z]:/i.test(clean)?clean.toLowerCase():clean;
}
function rootIndex(entries){
 const sorted=entries.map(([name,id])=>[normalize(name),id]).filter(([k])=>k)
   .sort((a,b)=>b[0].length-a[0].length);
 return input=>{
   const s=normalize(input);
   if(!s)return null;
   let depth=-1,chosen=null;
   for(const [root,id] of sorted){
     if(root.length<depth)break;
     if(s!==root&&!s.startsWith(root+'/'))continue;
     if(chosen&&chosen!==id)return null;
     chosen=id;depth=root.length;
   }
   return chosen;
 };
}
// Old rollouts can outlive their metadata row. Extract only the cwd scalar
// from the header. No history entries are deserialized by the project index.
function headerDirectory(file){
 const fd=fs.openSync(file,'r');
 let b;
 try{
   const compressed=file.endsWith('.zst');
   const size=fs.fstatSync(fd).size;
   for(let limit=compressed?16384:4096;;limit*=2){
     const chunk=Buffer.allocUnsafe(Math.min(limit,size));
     const prefix=chunk.subarray(0,fs.readSync(fd,chunk,0,chunk.length,0));
     if(!compressed){b=prefix;break}
     // Decode just the prefix needed for the cwd instead of the entire archive.
     const z=require('node:zlib');
     b=z.zstdDecompressSync(prefix,{finishFlush:z.constants.ZSTD_e_continue});
     if(b.length>=4096||b.includes(10)||limit>=size)break;
   }
 }finally{fs.closeSync(fd)}
 const cut=b.indexOf(10);
 const head=b.toString('utf8',0,Math.min(cut<0?b.length:cut,4096));
 if(!/^\{"timestamp":"[^"]+",(?:"ordinal":\d+,)?"type":"session_meta","payload":\{/.test(head))return '';
 const m=head.match(/"cwd":("(?:[^"\\]|\\.)*")/);
 if(!m)return '';
 try{return JSON.parse(m[1])}catch{return ''}
}
function catalog(root,projects,links,trees,edges){
 const roots=[],names=new Map();
 for(const row of projects){
   const dir=normalize(row.path);
   if(!dir||!row.id)continue;
   roots.push([dir,row.id]);
   if(!names.has(row.id))names.set(row.id,{key:idFor(row.id),name:String(row.name||dir.split('/').at(-1)).slice(0,180)});
 }
 const explicit=id=>names.has(id)?id:null,match=rootIndex(roots);
 const owners=new Map(),parents=new Map(),worktrees=new Map();
 const record=(p,id)=>{
   if(!p||!id)return;
   if(!worktrees.has(p))worktrees.set(p,new Set());
   worktrees.get(p).add(id);
 };
 for(const x of links){
   if(x.parent)parents.set(x.id,x.parent);
   const id=explicit(x.project_id)||match(x.cwd);
   if(id)owners.set(x.id,id);
 }
 for(const x of edges)if(!parents.has(x.child))parents.set(x.child,x.parent);
 for(const x of trees){
   if(x.host&&x.host!=='local')continue;
   const id=match(x.repo)||match(x.source)||owners.get(x.id);
   record(normalize(x.root),id);record(normalize(x.workspace),id);
 }
 const bySource=rootIndex([...worktrees].map(([dir,set])=>[dir,set.size===1?[...set][0]:null]));
 const shortNames=new Map();
 for(const [r,id] of roots){
   const leaf=r.split('/').at(-1);
   if(!shortNames.has(leaf))shortNames.set(leaf,new Set());
   shortNames.get(leaf).add(id);
 }
 const prefix=normalize(path.join(root,'worktrees'))+'/';
 function managed(cwd){
   if(!cwd.startsWith(prefix))return null;
   const parts=cwd.slice(prefix.length).split('/');
   if(parts.length<2)return null;
   const wt=prefix+parts.slice(0,2).join('/');
   if(worktrees.has(wt))return null;
   const group=shortNames.get(parts[1]);
   return group?.size===1?[...group][0]:null;
 }
 const inferred=new Set();
 for(const x of links){
   if(owners.has(x.id))continue;
   const k=bySource(x.cwd);
   if(k)owners.set(x.id,k);
 }
 // Preserve a unique historical project link for deleted managed worktrees.
 // Never guess based on similarly named arbitrary folders.
 const folders=new Map();
 for(const x of links)folders.set(x.id,normalize(x.cwd));
 function resolve(id){
   const seen=new Set(),chain=[];
   let key=id;
   while(key&&!owners.has(key)&&!seen.has(key)){
     seen.add(key);chain.push(key);key=parents.get(key);
   }
   let linked=owners.get(key)||null,guess=inferred.has(key);
   for(const child of chain.reverse()){
     if(!linked){linked=managed(folders.get(child)||'');guess=!!linked}
     if(linked){owners.set(child,linked);if(guess)inferred.add(child)}
   }
   return owners.get(id);
 }
 const byId=new Map();
 for(const x of links){
   const project=names.get(resolve(x.id));
   if(project)byId.set(x.id.toLowerCase(),[project.key,inferred.has(x.id)]);
 }
 return {status:'ok',items:[...names.values()],lookup(file,allowHeader=false){
   const m=path.basename(file).match(/([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})\.jsonl(?:\.zst)?$/i);
   if(!m)return;
   const id=m[1].toLowerCase();
   if(byId.has(id)||folders.has(id)||!allowHeader)return byId.get(id);
   try{
     const folder=normalize(headerDirectory(file)),sure=match(folder)||bySource(folder);
     const proj=names.get(sure||managed(folder));
     if(proj)return [proj.key,!sure];
   }catch{/* Unavailable metadata must not invalidate a cached token count. */}
   return undefined;
 }};
}
function loadCatalog(root){
 const empty=status=>({status,items:[],lookup:()=>undefined});
 let db;
 try{
   const file=fs.readdirSync(root).filter(x=>/^state_\d+\.sqlite$/.test(x))
     .sort((a,b)=>Number(b.slice(6,-7))-Number(a.slice(6,-7)))[0];
   if(!file)return empty('missing');
   const {DatabaseSync}=require('node:sqlite');
   db=new DatabaseSync(path.join(root,file),{readOnly:true,timeout:1500});
   db.exec('PRAGMA query_only=ON; PRAGMA busy_timeout=1500; BEGIN');
   const all=sql=>db.prepare(sql).all();
   const cols=name=>new Set(all('PRAGMA table_info('+name+')').map(x=>x.name));
   const p=cols('projects'),t=cols('threads');
   if(!p.has('id')||!t.has('cwd')||!cols('project_roots').has('path'))return empty('unsupported');
   const projects=all('SELECT p.id,p.name,r.path FROM projects p JOIN project_roots r ON p.id=r.project_id ORDER BY '+(p.has('position')?'p.position,':'')+'p.id');
   // Read only association columns. No titles, user messages, previews or search indexes.
   const links=all('SELECT id,cwd,'+(t.has('project_id')?'project_id':'NULL AS project_id')+','+
     (t.has('attached_thread_parent_id')?'attached_thread_parent_id':'NULL')+' AS parent FROM threads');
   const edges=cols('thread_spawn_edges').has('parent_thread_id')?
       all('SELECT parent_thread_id AS parent,child_thread_id AS child FROM thread_spawn_edges'):[];
   let trees=[];
   if(cols('thread_attachments').has('payload')){
     trees=all("SELECT thread_id AS id, json_extract(w,'$.hostId') AS host, json_extract(w,'$.root') AS root, "+
       "json_extract(w,'$.workspaceRoot') AS workspace,json_extract(w,'$.sourceCwd') AS source, "+
       "json_extract(w,'$.recovery.repository') AS repo FROM ("+
       "SELECT thread_id,CASE WHEN attachment_type='archived_worktree' THEN json_extract(payload,'$.worktree') ELSE payload END AS w "+
       "FROM thread_attachments WHERE attachment_type IN ('worktree','archived_worktree') AND json_valid(payload)) WHERE json_valid(w)");
   }
   db.exec('COMMIT');
   return catalog(root,projects,links,trees,edges);
 }catch{return empty('unavailable')}
 finally{if(db)db.close()}
}
function accumulator(index,updated){
 // Time buckets use the same attributed, deduplicated calls as the daily totals.
 // Bound extra storage to the last day. No session identifiers or event log enter the UI.
 const hour=3600000,midnight=Math.floor((updated+8*hour)/(24*hour))*24*hour-8*hour;
 const since=updated-24*hour;
 const slots=new Map();
 const projects=new Map(index.items.map(p=>[p.key,{key:p.key,name:p.name,days:{},inferred:0,guessDays:{},pricing:new Map()}]));
 let attributed=0,excluded=0;
 function addCache(group,meta){
   // A partial count is not a complete measurement, even when the known sum is zero.
   const value=meta?.cacheWrite;
   if(group.cacheWrite!==null)group.cacheWrite=Number.isSafeInteger(value)&&value>=0?(group.cacheWrite||0)+value:null;
   if(meta?.cacheReadMissing)group.cacheReadMissing=true;
 }
 function record(time,key,guess,model,{n,usd,unknown,i,c,o},meta){
   const row=projects.get(key);
   if(!row){excluded+=n;return}
   const day=isoDay(time);
   if(time>=since&&time<=updated){
     const addSlot=(scope,offset)=>{
       const slot=Math.min(23,Math.floor(offset/hour));
       // A rolling hour can straddle Beijing midnight. Keep both calendar
       // dates while preserving the existing hourly grouping for model analysis.
       const id=[key,model,+!!guess,scope,slot,day].join('|');
       let part=slots.get(id);
       if(!part){
         part={key,day,model,inferred:!!guess,scope,slot,n:0,usd:0,unknown:0,i:0,c:0,o:0,requests:0};
         slots.set(id,part);
       }
       addCache(part,meta);
       part.i+=i;part.c+=c;part.o+=o;part.requests++;
       part.n+=n;part.usd+=usd;part.unknown+=unknown;
     };
     addSlot('24h',time-since);
     if(time>=midnight)addSlot('today',time-midnight);
   }
   row.days[day]=(row.days[day]||0)+n;attributed+=n;
   const id=day+'|'+Number(!!guess)+'|'+model;
   let group=row.pricing.get(id);
   if(!group){
     group={day,model,inferred:!!guess,n:0,usd:0,unknown:0,i:0,c:0,o:0,requests:0};
     row.pricing.set(id,group);
   }
   addCache(group,meta);
   group.i+=i;group.c+=c;group.o+=o;group.requests++;
   group.n+=n;group.usd+=usd;group.unknown+=unknown;
   if(guess){row.inferred+=n;row.guessDays[day]=(row.guessDays[day]||0)+n}
 }
 function finish(){
   const items=[...projects.values()];
   for(const row of items)row.pricing=[...row.pricing.values()];
   const data={status:index.status,items,attributed,excluded};
   if(Number.isFinite(updated))data.recent={updated,slots:[...slots.values()]};
   return data;
 }
 return {record,finish};
}
function aggregate(index,usage){
 const result=accumulator(index);
 for(const entry of usage)result.record(...entry);
 return result.finish();
}
module.exports={normalize,rootIndex,catalog,loadCatalog,accumulator,aggregate,isoDay};
