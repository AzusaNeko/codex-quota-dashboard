'use strict';
// Official app-server JSON-RPC only. No auth file, shell command or chat request.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createHash}=require('node:crypto');
const {spawn}=require('node:child_process');
const {createInterface}=require('node:readline');
function executable(env=process.env){
 const home=os.homedir(),win=process.platform==='win32',name=win?'codex.exe':'codex';
 const paths=[env.CODEX_QUOTA_CLI];
 if(!win)paths.push('/opt/homebrew/bin/codex','/usr/local/bin/codex','/Applications/Codex.app/Contents/Resources/codex',
   '/Applications/ChatGPT.app/Contents/Resources/codex',path.join(home,'Applications/Codex.app/Contents/Resources/codex'));
 const dirs=[path.join(home,'.local','bin'),path.join(home,'.codex','bin'),path.join(home,'.npm-global','bin')];
 if(win){
   if(env.APPDATA)dirs.push(path.join(env.APPDATA,'npm'));
   if(env.LOCALAPPDATA){
     dirs.push(path.join(env.LOCALAPPDATA,'Microsoft','WinGet','Links'));
     const base=path.join(env.LOCALAPPDATA,'Microsoft','WinGet','Packages');
     try{for(const pack of fs.readdirSync(base).filter(x=>x.startsWith('OpenJS.NodeJS.'))){
       for(const d of fs.readdirSync(path.join(base,pack)).filter(x=>x.startsWith('node-v')))dirs.push(path.join(base,pack,d));
     }}catch{}
   }
 }else{
   const base=path.join(home,'.nvm','versions','node');
   try{for(const d of fs.readdirSync(base).sort().reverse())dirs.push(path.join(base,d,'bin'))}catch{}
 }
 dirs.push(...(env.PATH||'').split(path.delimiter).map(x=>x.replace(/^"|"$/g,'')));
 for(const d of new Set(dirs)){
   if(!path.isAbsolute(d)||d.startsWith('\\\\'))continue;
   paths.push(path.join(d,name));
   if(!win)continue;
   const triple=(process.arch==='arm64'?'aarch64':'x86_64')+'-pc-windows-msvc';
   for(const root of [path.join(d,'node_modules','@openai'),path.resolve(d,'../@openai')]){
     const pkg='codex-win32-'+process.arch;
     for(const dir of [path.join(root,'codex','node_modules','@openai',pkg),path.join(root,pkg),path.join(root,'codex')]){
       for(const sub of ['bin','codex'])paths.push(path.join(dir,'vendor',triple,sub,name));
     }
   }
 }
 return paths.find(p=>{
   if(!p||!path.isAbsolute(p)||p.startsWith('\\\\')||(win&&!p.toLowerCase().endsWith('.exe')))return false;
   try{fs.accessSync(p,fs.constants.X_OK);return fs.statSync(p).isFile()}catch{return false}
 });
}
function parseLimits(r,now=Date.now()){
 const bucket=r?.rateLimitsByLimitId?.codex??r?.rateLimits;
 if(!bucket||bucket.limitId&&bucket.limitId!=='codex'||typeof r.accountId!=='string'||!r.accountId)return null;
 const w=[bucket.primary,bucket.secondary].find(q=>q?.windowDurationMins===10080);
 if(!w||!Number.isFinite(w.usedPercent)||w.usedPercent<0||w.usedPercent>100||
    !Number.isSafeInteger(w.resetsAt)||w.resetsAt*1000<=now||w.resetsAt*1000>now+605100000)return null;
 const account=createHash('sha256').update(r.accountId).digest('hex').slice(0,20);
 const plan=/^[a-z0-9_-]{1,32}$/i.test(bucket.planType||'')?bucket.planType:'';
 return [now,account,'@official',plan,w.resetsAt,w.usedPercent,null];
}
function reader(cwd,onSample,onStatus){
 let server=null,ready=false,request=0,deadline,scheduled,previous=0,delay=0;
 function close(){
   clearTimeout(deadline);clearTimeout(scheduled);previous=0;
   const child=server;server=null;ready=false;request=0;
   if(child){
     child.stdin.end();
     setTimeout(()=>{if(child.exitCode===null&&!child.killed)child.kill()},2000).unref();
   }
 }
 function fail(reason){
   close();previous=Date.now();delay=Math.min(300000,Math.max(60000,delay*2));onStatus(reason);
 }
 function read(force=false){
   if(request||server&&!ready)return;
   const since=Date.now()-previous;
   if(since<(force?8000:Math.max(55000,delay)))return;
   previous=Date.now();
   if(ready){sendRead();return}
   const exe=executable();if(!exe){fail('missing');return}
   const child=server=spawn(exe,['app-server','--listen','stdio://'],{cwd,windowsHide:true,stdio:['pipe','pipe','ignore']});
   const lost=()=>{if(server===child)fail('offline')};
   child.on('error',lost);child.on('exit',lost);child.stdin.on('error',lost);
   const lines=createInterface({input:child.stdout});
   lines.on('line',line=>{
     if(child!==server)return;
     let msg;try{msg=JSON.parse(line)}catch{return}
     if(msg.id===1&&!ready){
       if(!msg.result){fail('unsupported');return}
       ready=true;send({method:'initialized'});sendRead();return;
     }
     if(msg.method==='account/rateLimits/updated'&&ready&&!request){
       const q=msg.params?.rateLimits;
       const w=[q?.primary,q?.secondary].find(w=>w?.windowDurationMins===10080);
       if(!w||latest&&latest[5]===w.usedPercent&&Math.abs(w.resetsAt-latest[4])<120)return;
       // Confirm the account by reading it again; a notification can lack accountId.
       clearTimeout(scheduled);
       scheduled=setTimeout(()=>read(true),Math.max(300,8500-(Date.now()-previous)));return;
     }
     if(!request||msg.id!==request)return;
     request=0;clearTimeout(deadline);
     if(msg.error){fail(msg.error.code===-32601?'unsupported':'offline');return}
     const sample=parseLimits(msg.result);
     if(!sample){fail('unavailable');return}
     delay=0;latest=sample;onSample(sample);
   });
   send({id:1,method:'initialize',params:{clientInfo:{name:'codex_quota_dashboard',title:'Codex Quota Dashboard',version:require('./package.json').version}}});
   deadline=setTimeout(lost,25000);
 }
 let id=1,latest=null;
 function send(obj){server.stdin.write(JSON.stringify(obj)+'\n')}
 function sendRead(){
   clearTimeout(deadline);request=++id;
   deadline=setTimeout(()=>fail('offline'),25000);
   send({id:request,method:'account/rateLimits/read'});
 }
 return {read,close};
}
function history(file){
 const rows=[];
 if(fs.existsSync(file)){
   const lines=fs.readFileSync(file,'utf8').split('\n');
   for(const line of lines){
     if(!line)continue;
     let e;try{e=JSON.parse(line)}catch{continue}
     if(Array.isArray(e)&&Number.isSafeInteger(e[0])&&/^[a-f0-9]{20}$/.test(e[1])&&e[2]==='@official'&&
       typeof e[3]==='string'&&/^[a-z0-9_-]{0,32}$/i.test(e[3])&&Number.isSafeInteger(e[4])&&
       Number.isFinite(e[5])&&e[5]>=0&&e[5]<=100&&e[6]===null)rows.push(e);
   }
 }
 function save(e){
   // Retain both edges of flat stretches. A distant read must never bridge an offline gap.
   const a=rows.at(-1),b=rows.at(-2);
   const same=x=>x&&x[1]===e[1]&&x[3]===e[3]&&Math.abs(x[4]-e[4])<=120&&x[5]===e[5];
   if(same(a)&&same(b)&&e[0]-a[0]<=120000&&a[0]-b[0]<=120000&&e[0]-b[0]<300000)rows.pop();
   rows.push(e);
   const tmp=file+'.tmp';
   fs.writeFileSync(tmp,rows.map(x=>JSON.stringify(x)).join('\n')+'\n',{mode:0o600});
   fs.renameSync(tmp,file);
 }
 return {rows,save};
}
module.exports={reader,parseLimits,executable,history};