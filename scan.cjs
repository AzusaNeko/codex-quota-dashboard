'use strict';
const fs=require('node:fs'), path=require('node:path'), zlib=require('node:zlib');
const {createHash}=require('node:crypto');
const hash=s=>createHash('sha256').update(s).digest('hex').slice(0,20);
const {isMainThread,parentPort,workerData}=require('node:worker_threads');
const os=require('node:os');
const {loadCatalog}=require('./projects.cjs');
const cacheDir=()=>process.env.QUOTA_CACHE||path.join(process.platform==='darwin'?path.join(os.homedir(),'Library','Caches'):process.env.LOCALAPPDATA||os.tmpdir(),'QuotaLocal','v2');
const meterLine=/"(token_count|session_meta|turn_context)"/;
function* chunks(file){
  if(file.endsWith('.zst')){
    yield zlib.zstdDecompressSync(fs.readFileSync(file));
    return;
  }
  const fd=fs.openSync(file,'r');
  try{
    const scratch=Buffer.allocUnsafe(256*1024);
    let n;
    while((n=fs.readSync(fd,scratch,0,scratch.length,null))>0)yield scratch.subarray(0,n);
  }finally{fs.closeSync(fd)}
}
// Only buffer a split record when its prefix could still be a usage event.
function* meterLines(file){
  let parts=[],skipping=false;
  const match=b=>meterLine.test(b.toString('utf8',0,185));
  for(const block of chunks(file)){
    for(let at=0;at<block.length;){
      const end=block.indexOf(10,at);
      if(end<0){
        if(!skipping){
          const tail=block.subarray(at);
          const head=parts.length===1&&parts[0].length<185
            ?Buffer.concat([parts[0],tail.subarray(0,185)]):parts[0]||tail;
          if(head.length>=185&&!match(head)){skipping=true;parts=[]}
          else parts.push(Buffer.from(tail));
        }
        break;
      }
      if(!skipping){
        const last=block.subarray(at,end);
        const line=parts.length?Buffer.concat([...parts,last]):last;
        if(match(line))yield line;
      }
      parts=[];skipping=false;at=end+1;
    }
  }
  if(parts.length&&!skipping){
    const line=Buffer.concat(parts);
    if(match(line))yield line;
  }
}
function indexFile(file){
  let account='unknown',user='',initialKind='',model='unknown',previous=null,start=0,errors=0;
  const events=[];
  for(const buf of meterLines(file)){
    let line;
    try{line=JSON.parse(buf.toString('utf8'))}catch{errors++;continue}
    const a=line.payload,t=Date.parse(line.timestamp);
    if(!a||!Number.isFinite(t))continue;
    if(line.type==='session_meta'){
      account=a.creator_account_id?hash(String(a.creator_account_id)):'unknown';
      user=a.creator_user_id?hash('user:'+a.creator_user_id):'';
      initialKind='';
      start=Date.parse(a.timestamp)||0; continue;
    }
    if(line.type==='turn_context'){
      model=/^[a-z0-9._-]{1,60}$/i.test(a.model||'')?a.model:'unknown';continue;
    }
    if(line.type!=='event_msg'||a.type!=='token_count'||t<start-2000)continue;
    const limits=a.rate_limits||{},w=[limits.primary,limits.secondary].find(x=>x?.window_minutes===10080);
    const u=a.info?.last_token_usage, total=a.info?.total_token_usage?.total_tokens;
    const valid=w&&Number.isFinite(w.resets_at)&&Number.isFinite(w.used_percent)&&w.used_percent>=0&&w.used_percent<=100&&(!limits.limit_id||limits.limit_id==='codex');
    const plan=/^[a-z0-9_-]{1,32}$/i.test(limits.plan_type||'')?limits.plan_type:'';
    let tokens=null;
    if(u&&Number.isSafeInteger(total)&&total!==previous){
      previous=total;
      const {input_tokens:i,cached_input_tokens:c=0,output_tokens:o}=u;
      if([i,c,o].every(x=>Number.isSafeInteger(x)&&x>=0)&&i>=c&&i+o===u.total_tokens){
        tokens=[total,i,c,o,u.reasoning_output_tokens||0];
      }else errors++;
    }
    if(valid||tokens){
      // Preserve the existing five-component token fingerprint. Optional
      // counters are metadata, never part of deduplication or total_tokens.
      const extra={};
      if(tokens){
        if(Number.isSafeInteger(u.cache_write_input_tokens)&&u.cache_write_input_tokens>=0)
          extra.cacheWrite=u.cache_write_input_tokens;
        if(u.cached_input_tokens==null)extra.cacheReadMissing=true;
      }
      const current=[limits.account_id,limits.accountId,a.account_id,a.accountId].find(v=>typeof v==='string'&&v.trim());
      const kind=valid&&plan?(['team','business','enterprise'].includes(plan)?'team':'personal'):'';
      if(!initialKind&&kind)initialKind=kind;
      const switched=!!kind&&initialKind!==kind;
      events.push([t,current?hash(current):account,model,valid?plan:'',valid?w.resets_at:0,valid?w.used_percent:null,tokens,
        {user,switched,explicit:!!current,...extra}]);
    }
  }
  return {events,errors};
}
function scan(root,cache,report=()=>{}){
  const projectIndex=loadCatalog(root);
  fs.mkdirSync(cache,{recursive:true});
  let input=[],rows=[],errors=0,files=0,reads=0,skipped=0;
  for(const area of ['sessions','archived_sessions']){
    const dir=path.join(root,area);
    if(!fs.existsSync(dir))continue;
    for(const name of fs.readdirSync(dir,{recursive:true})){
      if(!/\.jsonl(?:\.zst)?$/.test(name))continue;
      const file=path.join(dir,name);
      try{const s=fs.statSync(file);input.push({file,key:s.size+'-'+s.mtimeMs,mtime:s.mtimeMs})}catch{skipped++}
    }
  }
  input.sort((a,b)=>b.mtime-a.mtime);
  for(const {file,key} of input){
    const target=path.join(cache,hash(file)+'.json');
    try{
      let obj;
      try{obj=JSON.parse(fs.readFileSync(target,'utf8'))}catch{}
      if(obj?.key!==key||obj.usageSchema!==2||obj.errors||!Array.isArray(obj.events)){
        obj={key,usageSchema:2,...indexFile(file)};reads++;
        const tmp=target+'.'+process.pid+'.tmp';
        fs.writeFileSync(tmp,JSON.stringify(obj));fs.renameSync(tmp,target);
      }
      const link=projectIndex.lookup(file,true);
      for(const ev of obj.events){
        if(link&&ev[6])ev[8]=link;
        rows.push(ev);
      }
      errors+=obj.errors||0;
    }catch{skipped++}
    files++;
    if(files%40===0||files===input.length)report({files,count:input.length});
  }
  return {rows,projectIndex:{status:projectIndex.status,items:projectIndex.items},meta:{files,reads,errors,skipped,updated:Date.now()}};
}
// Startup fallback only. Save a single bounded, same-day aggregate, never source
// rows. A different CODEX_HOME, profile, UI source or cache revision cannot reuse it.
function dashboardCache(root,dir,scope){
 const file=path.join(dir,'dashboard-'+scope+'-'+hash('v1:'+path.resolve(root))+'.json.gz');
 const max=24*1024*1024;
 function read(now=Date.now()){
   try{
     if(fs.statSync(file).size>max)return;
     const snapshot=JSON.parse(zlib.gunzipSync(fs.readFileSync(file),{maxOutputLength:max}));
     const updated=snapshot?.meta?.updated;
     const day=t=>Math.floor((t+28800000)/86400000);
     if(!Number.isSafeInteger(updated)||updated>now||day(updated)!==day(now)||
         !Array.isArray(snapshot.accounts)||!snapshot.accounts.every(a=>a?.length&&a[0]?.tally)||
         !Array.isArray(snapshot.projects?.items)||snapshot.projects.status!=='ok')return;
     snapshot.meta.preview=true;
     return snapshot;
   }catch{return}
 }
 function write(data){
   if(data.meta.preview||data.meta.errors||data.meta.skipped||data.projects?.status!=='ok')return false;
   const temp=file+'.'+process.pid+'.tmp';
   try{
     const bytes=Buffer.from(JSON.stringify(data));
     if(bytes.length>max)return false;
     fs.writeFileSync(temp,zlib.gzipSync(bytes,{level:1}),{mode:0o600});
     fs.renameSync(temp,file);
     return true;
   }catch{
     try{fs.unlinkSync(temp)}catch{}
     return false;
   }
 }
 return {read,write};
}
module.exports={scan,indexFile,cacheDir,dashboardCache};
function runScan(input,port){
  const {summarize}=require('./periods.cjs');
  const result=scan(input.root,cacheDir(),progress=>port.postMessage({progress}));
  result.meta.feed=input.feed;
  for(const row of input.official||[])result.rows.push(row);
  const data=summarize(result);
  if(input.cacheWeb)dashboardCache(input.root,cacheDir(),'web').write(data);
  port.postMessage({data});
}
if(!isMainThread&&workerData?.quota)runScan(workerData,parentPort);
else if(require.main===module&&isMainThread){
  const result=scan(process.env.CODEX_HOME||path.join(os.homedir(),'.codex'),cacheDir());
  const grouped=Object.groupBy(result.rows.filter(e=>e[4]),e=>[e[3],e[2],Math.round(e[4]/300)].join(' '));
  console.log(result.meta,result.rows.length);
  for(const [k,A] of Object.entries(grouped))if(A.length>10)console.log(k,A.length);
}
