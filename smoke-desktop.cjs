'use strict';
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict'),os=require('node:os');
const {spawn}=require('node:child_process');
const dir=path.join(fs.mkdtempSync(path.join(process.env.QUOTA_TEST_PARENT||os.tmpdir(),'quota-native-')),'quota-test');
const root=path.join(dir,'fixtures');
fs.mkdirSync(path.join(root,'sessions'),{recursive:true});
if(process.argv.includes('--work-area')){
 // The native builder clamps the requested dimensions to the monitor work area.
 fs.writeFileSync(path.join(dir,'layout-v2.json'),JSON.stringify({width:9999,height:9999,max:false}));
}else if(process.argv.includes('--narrow')){
 fs.writeFileSync(path.join(dir,'layout-v2.json'),JSON.stringify({width:890,height:638,max:false}));
}
const data=[{type:'session_meta',payload:{creator_account_id:'demo'}},{type:'turn_context',payload:{model:'gpt-6.3-astra'}}];
for(let i=0;i<6;i++)data.push({type:'event_msg',timestamp:new Date(Date.now()-(6-i)*60000).toISOString(),payload:{type:'token_count',info:{last_token_usage:{input_tokens:100,cached_input_tokens:50,output_tokens:20,total_tokens:120},total_token_usage:{total_tokens:120*(i+1)}},rate_limits:{plan_type:'pro',primary:{window_minutes:10080,resets_at:Math.floor(Date.now()/1000)+604000,used_percent:i}}}});
const old=data.slice(2).map(entry=>{
 const item=JSON.parse(JSON.stringify(entry));
 item.timestamp=new Date(Date.parse(item.timestamp)-7*86400000).toISOString();
 item.payload.rate_limits.primary.resets_at-=604800;
 item.payload.rate_limits.plan_type='prolite';
 item.payload.info.total_token_usage.total_tokens+=5000;
 return item;
});
data.splice(2,0,...old);
const id=require('node:crypto').randomUUID();
const db=new (require('node:sqlite').DatabaseSync)(path.join(root,'state_5.sqlite'));
db.exec("CREATE TABLE projects(id TEXT,name TEXT,position INTEGER); CREATE TABLE project_roots(project_id TEXT,path TEXT); CREATE TABLE threads(id TEXT,cwd TEXT,project_id TEXT); INSERT INTO projects VALUES('p','Demo',0); INSERT INTO project_roots VALUES('p','/tmp/demo')");
db.prepare("INSERT INTO threads VALUES(?,'/tmp/demo','p')").run(id);
db.close();
fs.writeFileSync(path.join(root,'sessions','rollout-'+id+'.jsonl'),data.map(e=>JSON.stringify({timestamp:new Date().toISOString(),...e})).join('\n'));

// Recreate the same-account, 0%-used rolling week seen before first use.
const account=require('node:crypto').createHash('sha256').update('demo').digest('hex').slice(0,20);
const idle=Array.from({length:5},(_,i)=>{
 const time=Date.now()-(28-i*3)*60000;
 return [time,account,'@official','pro',Math.floor(time/1000)+604800,0,null];
});
fs.writeFileSync(path.join(dir,'official-usage-v1.jsonl'),idle.map(e=>JSON.stringify(e)).join('\n')+'\n');
const bin=process.argv[2];assert(bin&&path.isAbsolute(bin));
const proc=spawn(bin,['--self-test'],{env:{...process.env,QUOTA_TEST_DIR:dir,QUOTA_OFFLINE:'1',QUOTA_CACHE:path.join(dir,'cache'),CODEX_HOME:root},windowsHide:true,stdio:'inherit'});
const timer=setTimeout(()=>proc.kill(),90000);
proc.on('exit',code=>{
 clearTimeout(timer);
 const name=path.join(dir,'result.log');
 const log=fs.existsSync(name)?fs.readFileSync(name,'utf8'):'no test log';
 console.log(dir,log);
 assert.equal(code,0);assert(log.includes('PASS')&&!log.includes('FAIL'));
 if(process.platform==='darwin'){
   // The native runner recreates the window after the low-memory timeout.
   assert.ok((log.match(/AppKit title and 3 native buttons verified/g)||[]).length>=2,
     'macOS title overlay and traffic lights on first open and reopen');
 }
 assert(fs.readFileSync(path.join(dir,'test.csv'),'utf8').includes('Demo'));
 console.log('PASS: Tauri native launch, local index, comparisons, CSV, widget and dashboard lifecycle');
});
