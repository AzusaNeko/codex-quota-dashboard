'use strict';
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),os=require('node:os');
const {Worker}=require('node:worker_threads');
const root=process.env.CODEX_HOME||path.join(os.homedir(),'.codex');
const port=Number(process.env.QUOTA_PORT||47821),host='127.0.0.1',url='http://'+host+':'+port;
const template=require('./template.cjs');
const once=process.argv.includes('--snapshot');
let state={busy:false},lastAccess=Date.now();
if(!once){
 const {cacheDir,dashboardCache}=require('./scan.cjs');
 state.data=dashboardCache(root,cacheDir(),'web').read();
}
function update(){
 if(state.busy)return;
 state={...state,busy:true,error:null,progress:null};
 const w=new Worker(path.join(__dirname,'scan.cjs'),{workerData:{quota:true,root,cacheWeb:!once}});
 w.on('message',msg=>{
   if(msg.progress)state.progress=msg.progress;
   if(msg.data){
     state={busy:false,data:msg.data};
     if(once){
       const json=JSON.stringify(msg.data).replaceAll('<','\\u003c');
       const page=template().replace('/*EMBED*/null',()=>json);
       fs.writeFileSync(path.resolve(process.argv[3]||'snapshot.html'),page);
       console.log(msg.data.meta);
     }
   }
 });
 w.on('error',err=>{
   state={...state,busy:false,error:'未能读取本地记录，请检查 Node.js 版本和目录权限。'};
   console.error(err.message);if(once)process.exitCode=1;
 });
}
if(once)update();
else{
 const server=http.createServer((req,res)=>{
   const h=req.headers;
   if(h.host!==host+':'+port||h.origin&&h.origin!==url||h['sec-fetch-site']==='cross-site'&&req.url!=='/'){
     res.writeHead(403);res.end();return;
   }
   const send=(content,type='text/plain',code=200)=>{
     res.writeHead(code,{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src data:; frame-ancestors 'none'; base-uri 'none'"});res.end(content);
   };
   if(req.method==='GET'&&req.url==='/'){lastAccess=Date.now();return send(template(),'text/html')}
   if(req.method==='GET'&&req.url==='/identity')return send('CodexQuotaLocal-v1');
   if(h['x-quota']==='1'&&((req.url==='/data'&&req.method==='GET')||(req.url==='/refresh'&&req.method==='POST'))){
     lastAccess=Date.now();
     if(req.url==='/refresh'||Date.now()-(state.data?.meta.updated||0)>60000&&!state.error)update();
     return send(JSON.stringify(state),'application/json');
   }
   send('Not found','text/plain',404);
 });
 server.on('error',err=>{console.error(err.message);process.exitCode=1});
 server.listen(port,host,()=>{console.log(url);update()});
 setInterval(()=>{if(Date.now()-lastAccess>15*60000&&!state.busy)server.close(()=>process.exit(0))},60000).unref();
}
