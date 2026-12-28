'use strict';
const fs=require('node:fs'), path=require('node:path'), zlib=require('node:zlib');
const {createHash}=require('node:crypto');
const hash=s=>createHash('sha256').update(s).digest('hex').slice(0,20);
const {isMainThread,parentPort,workerData}=require('node:worker_threads');
const os=require('node:os');
const {loadCatalog}=require('./projects.cjs');
const cacheDir=()=>process.env.QUOTA_CACHE||path.join(process.platform==='darwin'?path.join(os.homedir(),'Library','Caches'):process.env.LOCALAPPDATA||os.tmpdir(),'QuotaLocal','v2');
function indexFile(file){
  let buf=fs.readFileSync(file);
  if(file.endsWith('.zst'))buf=zlib.zstdDecompressSync(buf);
  let account='unknown',user='',initialKind='',model='unknown',previous=null,start=0,errors=0;
  const events=[];
  for(let i=0,j;i<buf.length;i=j+1){
    j=buf.indexOf(10,i); if(j<0)j=buf.length;
    if(!/"(token_count|session_meta|turn_context)"/.test(buf.toString('utf8',i,Math.min(i+185,j))))continue;
    let line;
    try{line=JSON.parse(buf.toString('utf8',i,j))}catch{errors++;continue}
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
      const current=[limits.account_id,limits.accountId,a.account_id,a.accountId].find(v=>typeof v==='string'&&v.trim());
      const kind=valid&&plan?(['team','business','enterprise'].includes(plan)?'team':'personal'):'';
      if(!initialKind&&kind)initialKind=kind;
      const switched=!!kind&&initialKind!==kind;
      events.push([t,current?hash(current):account,model,valid?plan:'',valid?w.resets_at:0,valid?w.used_percent:null,tokens,
        {user,switched,explicit:!!current}]);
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
      if(obj?.key!==key||obj.errors||!Array.isArray(obj.events)){
        obj={key,...indexFile(file)};reads++;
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
module.exports={scan,indexFile,cacheDir};
if(!isMainThread&&workerData?.quota){
  const {summarize}=require('./periods.cjs');
  const result=scan(workerData.root,cacheDir(),progress=>parentPort.postMessage({progress}));
  result.meta.feed=workerData.feed;
  for(const row of workerData.official||[])result.rows.push(row);
  parentPort.postMessage({data:summarize(result)});
}
if(require.main===module&&isMainThread){
  const result=scan(process.env.CODEX_HOME||path.join(os.homedir(),'.codex'),cacheDir());
  const grouped=Object.groupBy(result.rows.filter(e=>e[4]),e=>[e[3],e[2],Math.round(e[4]/300)].join(' '));
  console.log(result.meta,result.rows.length);
  for(const [k,A] of Object.entries(grouped))if(A.length>10)console.log(k,A.length);
}
