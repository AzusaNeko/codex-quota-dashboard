'use strict';
// Private stdio channel to the native host. No TCP server or arbitrary shell commands.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {fork,spawn}=require('node:child_process');
const {createInterface}=require('node:readline');
const {createUpdater,allowed,releases}=require('./updates.cjs');
const {signalCell,resetObserved}=require('./signals.cjs');
const {monitor}=require('./signal-monitor.cjs');
const source=process.env.CODEX_HOME||path.join(os.homedir(),'.codex');
const userData=process.env.QUOTA_DATA;
if(!userData||!path.isAbsolute(userData))throw Error('Missing data folder');
fs.mkdirSync(userData,{recursive:true});
const settings=path.join(userData,'window.json'),mac=process.platform==='darwin';
const send=(event,data,id)=>process.stdout.write(JSON.stringify({event,data,id})+'\n');
const offline=process.env.QUOTA_OFFLINE==='1';
let prefs={},leaving=false,worker,selected='',state={busy:false},news,projectTab=false,pinned=true,startup=false;
try{prefs=JSON.parse(fs.readFileSync(settings,'utf8'))||{}}catch{}
function appearance(raw){
 const mode=['system','light','dark','clear','solid'].includes(raw?.mode)?raw.mode:'system';
 const opacity=Number.isFinite(raw?.opacity)?Math.min(100,Math.max(0,Math.round(raw.opacity))):75;
 return {mode,opacity,text:raw?.text==='light'?'light':'dark',blur:raw?.blur===true};
}
const validMotion=mode=>['standard','reduced','off'].includes(mode);
const motionMode=()=>validMotion(prefs.motion)?prefs.motion:'standard';
let stripStyle=appearance(prefs.appearance);
function persist(){try{fs.writeFileSync(settings,JSON.stringify(prefs),{mode:0o600})}catch{}}
const {reader,history}=require('./official.cjs');
const {alertFor}=require('./analytics.cjs');
let feed={status:'waiting',at:0},ledger,client,requeue=false,pollTimer;
function updateApp(){
 if(worker){requeue=true;return}
 scan();
}
function startFeed(){
 const file=path.join(userData,'official-usage-v1.jsonl');
 try{ledger=history(file)}catch{feed.status='storage';ledger={rows:[],save(e){this.rows.push(e);throw Error('cannot persist')}}}
 feed.at=ledger.rows.at(-1)?.[0]||0;
 const cwd=path.join(userData,'codex-reader');
 fs.mkdirSync(cwd,{recursive:true});
 client=reader(cwd,e=>{
    const before=ledger.rows.findLast(row=>row[1]===e[1]);
    if(resetObserved(before,e)){
      signalNotice('官方接口已读到新额度周期，当前剩余 '+(100-e[5])+'%。原因以账号记录为准。','calendar');
    }
    let status='ok';
    try{ledger.save(e)}catch{status='storage'}
    feed={status,at:e[0]};updateApp();
 },status=>{feed.status=status;updateApp()});
 if(prefs.live===false||process.env.QUOTA_OFFLINE==='1')feed.status='off';else client.read();
 pollTimer=setInterval(()=>{if(prefs.live!==false&&process.env.QUOTA_OFFLINE!=='1')client.read()},60000);pollTimer.unref();
}
function refresh(){news?.sync(true);if(prefs.live!==false&&process.env.QUOTA_OFFLINE!=='1')client?.read(true);updateApp()}
let splitTeams=false;
function selectedPeriod(){
 const accounts=state.data?.accounts||[];
 if(splitTeams){
   const match=state.data?.originalTeams?.find(a=>a[0].owner===selected);
   if(match)return match[0];
 }
 return accounts.find(a=>a[0].owner===selected)?.[0]||accounts.find(a=>a[0].category!=='unknown')?.[0]||accounts[0]?.[0];
}

function notice(title,body,cmd){send('notify',{title,body,cmd})}
function signalNotice(body,cmd='signals'){
 if(!leaving&&prefs.tibo&&prefs.tiboAlerts!==false)notice(cmd==='signals'?'Codex 公开重置消息':'Codex 账号重置',body,cmd);
}
function alerts(){
 if(prefs.alerts===false||leaving||state.data?.meta.preview)return;
 const r=selectedPeriod();if(!r)return;
 prefs.warned??={};
 const a=alertFor(r,prefs.warned,Date.now());if(!a)return;
 persist();send('warning',a);notice('Codex 额度提醒','本轮剩余 '+a.left+'%，已达到 '+a.threshold+'% 提醒线。点击查看用量。','show');
}
function scan(){
 if(worker||leaving)return;
 state={busy:true,data:state.data};
 const proc=worker=fork(path.join(__dirname,'index-job.cjs'),[],{windowsHide:true,stdio:['ignore','ignore','ignore','ipc'],serialization:'advanced'});
 const fail=()=>{state={busy:false,data:state.data,error:'本机统计读取失败，请稍后刷新。'};barData()};
 proc.on('error',fail);
 proc.on('message',msg=>{
   if(leaving||worker!==proc)return;
   if(msg.progress)state.progress=msg.progress;
   if(msg.data){state={busy:false,data:msg.data};barData();alerts()}
 });
 proc.on('exit',()=>{if(state.busy&&!leaving)fail();worker=null;if(requeue&&!leaving){requeue=false;scan()}});
 proc.send({root:source,feed,official:ledger?.rows||[]});
}
const number=n=>n>=1e8?(n/1e8).toFixed(2)+' 亿':n>=1e4?(n/1e4).toFixed(1)+' 万':String(n);
const stamp=t=>new Date(t+28800000).toISOString().slice(5,16).replace('-','/').replace('T',' ');
function barData(){
 const r=selectedPeriod(),n=news?.state();
 const fx=prefs.fx||6.7017;
 const plan=({pro:'Pro 200',prolite:'Pro 100',team:'Team',business:'Business',plus:'Plus',pro_max:'Pro 500'})[r?.plan]||'Codex';
 const signal=n&&n.status!=='disabled'?{status:n.status,active:n.active?{target:n.active.target,when:n.active.when}:null}:null;
 const notice=signalCell(n);
 const preview=state.data?.meta.preview===true;
 const expired=r&&r.end<=Date.now(),stale=r&&(preview||Date.now()-r.last>3600000);
 const cells=[
 [plan+(r?(r.source==='official'&&!stale?' · 官方':' · 本机'):''),r?(expired||stale?'上次 ':'剩余 ')+(100-r.pc)+'%':state.error?'读取失败':state.busy?'正在读取':'暂无记录'],
 ['已用 Token',r?number(r.tally.n):'—'],
 [r?.est&&(r.missed>r.span*.25||r.span<5)?'满周估算 · '+(r.missed>r.span*.25?'缺口多':'低'):'满周估算',r?.est?number(r.est.n):'待积累'],
 ['API 等值',!r||r.tally.unknown===r.tally.n?'—':'¥'+Math.round(r.tally.usd*fx).toLocaleString('zh-CN')],
 [expired?'原定重置':'预计重置',r?.rollingZero?.pending?'待确定':r?stamp(r.end):'—']];
 if(notice)cells.push(notice);
 const estimateTip=r?.est?'满周估算 · 可信度'+r.est.level+' · 有效 '+r.span+' 点 · 跳过 '+r.missed+' 点':'等待完整的 1% 样本';
 send('bar',{cells,plan,fx,signal,motion:motionMode(),appearance:stripStyle,estimateTip,compact:!!prefs.compact,r:r?{id:r.id,pc:r.pc,tally:r.tally,est:r.est,span:r.span,missed:r.missed,source:r.source,pace:preview?null:r.pace,last:r.last,end:r.end,preview}:null,
   tip:preview?'上次数据 · 正在重新读取':(r?plan+' 剩余 '+(100-r.pc)+'% · '+(r.pace?'消耗 '+r.pace.rate.toFixed(1)+' 点/时 · ':'')+'最后记录 '+stamp(r.last):'Codex 额度看板'),
   warn:!!(r&&(expired||stale||r.pc>=90||state.error)),error:!!state.error});
}
async function safeFetch(input,options){
 let url=new URL(input);
 for(let i=0;i<8;i++){
   if(!allowed(url.href))throw Error('host');
   const res=await fetch(url,{...options,redirect:'manual'});
   if(![301,302,303,307,308].includes(res.status))return res;
   await res.body?.cancel();url=new URL(res.headers.get('location'),url);
 }
 throw Error('redirects');
}
const updates=createUpdater({version:require('./package.json').version,dir:path.join(userData,'updates'),fetcher:safeFetch,changed:()=>announce(),
 launch:mac?file=>new Promise((ok,no)=>{const child=spawn('/usr/bin/open',[file],{stdio:'ignore'});child.on('error',no);child.on('exit',c=>c?no():ok())}):undefined});
function info(){
 return {mac,pinned,motion:motionMode(),appearance:stripStyle,compact:!!prefs.compact,tibo:prefs.tibo===true,tiboAlerts:prefs.tiboAlerts!==false,live:prefs.live!==false,alerts:prefs.alerts!==false,...updates.status(),auto:prefs.auto!==false,startup};
}
function announce(){send('info',info())}
function stop(){if(leaving)return;leaving=true;clearInterval(pollTimer);client?.close();news?.close();worker?.kill();process.exit(0)}
async function handle(op,args){
 const [name,value,split]=args;
 if(op==='read'){
   if(name===true)refresh();else if(!state.error&&Date.now()-(state.data?.meta.updated||0)>60000)scan();
   if(value&&value===state.data?.meta.updated)return {busy:state.busy,error:state.error,progress:state.progress};
   return {...state,resumeOwner:selected,projectTab};
 }
 if(op==='select'){
   if(typeof name==='string'&&name.length<40){selected=name;splitTeams=split===true}
   if(Number.isFinite(value)&&value>=.01&&value<=1000&&prefs.fx!==value){prefs.fx=value;persist()}
   barData();
 }else if(op==='tab')projectTab=name===true;
 else if(op==='signals'){
   if(name==='sync')await news.sync(true);
   if(name==='site')send('url','https://tibo.watch/');
   if(name==='post'&&typeof value==='string'&&/^x:\d{8,23}$/.test(value)&&news.state().events.some(x=>x.id===value))send('url','https://x.com/thsottiaux/status/'+value.slice(2));
   return news.state();
 }else if(op==='refresh')refresh();
 else if(op==='exit'){
   if(!mac&&prefs.auto!==false&&updates.status().stage==='ready')await updates.install(false);
   send('quit',true);
 }else if(op==='opts'){
   if(name==='appearance'||name==='motion'){
     if(name==='motion'&&!validMotion(value))throw Error('无效的动效偏好');
     const next=name==='motion'?value:appearance(value);
     // Commit only this preference. Do not lose other settings on an I/O error.
     const out={...prefs,[name]:next};
     fs.writeFileSync(settings+'.tmp',JSON.stringify(out),{mode:0o600});
     fs.renameSync(settings+'.tmp',settings);
     prefs=out;if(name==='appearance')stripStyle=next;
   }
   if(name==='pinned')pinned=!!value;
   if(name==='startup')startup=!!value;
   if(['compact','tibo','tiboAlerts','alerts','auto','live'].includes(name)&&typeof value==='boolean'){
     prefs[name]=value;persist();
     if(name==='live'){
       if(!value){client.close();feed.status='off'}else if(!offline){feed.status='waiting';client.read(true)}
       updateApp();
     }
     if(name==='tibo'||name==='tiboAlerts')news.set(!!prefs.tibo,prefs.tiboAlerts!==false);
     if(name==='alerts'&&value)alerts();
     if(name==='auto'&&value&&!offline)updates.check();
   }
   if(name==='repo')send('url',releases.split('/releases/')[0]);
   if(name==='check'&&!offline)updates.check();
   if(name==='install'&&await updates.install(true))send('quit',true);
   if(name!=='read'){announce();barData()}
   return info();
 }
 return true;
}
const input=createInterface({input:process.stdin});
input.on('line',async line=>{
 let msg;try{msg=JSON.parse(line);const result=await handle(msg.op,msg.args);if(msg.id)send('reply',result,msg.id)}
 catch{if(msg?.id)send('error','无法处理此操作',msg.id)}
});
input.on('close',stop);process.on('SIGTERM',stop);process.stdout.on('error',stop);
state.data=require('./scan.cjs').dashboardCache(source,userData,'desktop').read();
startFeed();
news=monitor({file:path.join(userData,'public-signals-v1.json'),offline,enabled:prefs.tibo===true,alerts:prefs.tiboAlerts!==false,
 fetcher:(...args)=>fetch(...args),notify:signalNotice,publish:s=>{send('signals',s);barData()}});
announce();scan();barData();
setInterval(()=>{if(!state.busy&&Date.now()-(state.data?.meta.updated||0)>=60000)scan();barData()},15000).unref();
const check=()=>{if(prefs.auto!==false&&!offline)updates.check()};
setTimeout(check,12000).unref();setInterval(check,6*3600000).unref();
