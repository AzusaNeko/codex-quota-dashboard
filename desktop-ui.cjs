'use strict';
const fs=require('node:fs'),path=require('node:path');
const dir=process.argv[2],service=process.argv[3];
fs.mkdirSync(dir,{recursive:true});fs.mkdirSync(service,{recursive:true});
const input=require('./template.cjs')();
const script=input.match(/<script>\n([\s\S]*?)<\/script>/)[1];
let js=script.replace(/ const res=await fetch\(force[\s\S]*?const s=await res\.json\(\);/,' const s=await window.quotaDesktop.read(force,data?.meta.updated);')
 .replace('本地服务未连接。请重新双击「启动额度看板.cmd」。','无法读取用量，请刷新或重新打开桌面应用。')
 .replace('离线数据 · 双击启动额度看板.cmd 查看更新','离线快照')
 .replace("const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([","const csv=")
 .replace(/\],\{type:'text\/csv;charset=utf-8'\}\)\);\n a\.download=.*?5000\);/,';\n window.quotaDesktop.save(csv);');
if(js.includes('await fetch(')||!js.includes('quotaDesktop.save(csv)')||js.includes('a.download='))throw Error('Dashboard integration failed');
js=js.replace("const M=data.meta;","const M=data.meta;syncBar();");
js+='\n'+fs.readFileSync(path.join(__dirname,'calendar.js'),'utf8')+'\n'+fs.readFileSync(path.join(__dirname,'signals-ui.js'),'utf8');
const html=input.replace('%LOCALAPPDATA%\\QuotaLocal\\v2',process.platform==='darwin'?'~/Library/Caches/QuotaLocal/v2':'%LOCALAPPDATA%\\QuotaLocal\\v2').replace('</style>',fs.readFileSync(path.join(__dirname,'calendar.css'),'utf8')+fs.readFileSync(path.join(__dirname,'signals.css'),'utf8')+'</style>')
 .replace('<button class="muted" id="help"', '<button class="folded" id="fold" title="收起为桌面悬浮条"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="6" width="20" height="12" rx="2"/><path d="M9 6v12m6-12v12"/></svg><span id="foldLabel">悬浮条</span></button><button class="muted" id="help"')
 .replace('<button class="btn" id="reload"', '<button class="btn" id="calendar"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4M17 3v4M3 10h18M8 14h2m3 0h2"/></svg>重置日历</button><button class="btn" id="reload"').replace(/<script>[\s\S]*?<\/script>/,'<script src="./renderer.js"></script>');
function web(page,script){
 const input=page.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/gi,'');
 return input.replace('<script src="./'+script+'">','<script src="./bridge.js"></script><script src="./'+script+'">');
}
fs.writeFileSync(path.join(dir,'index.html'),web(html,'renderer.js'));
fs.writeFileSync(path.join(dir,'renderer.js'),js);
fs.writeFileSync(path.join(dir,'float.html'),web(fs.readFileSync(path.join(__dirname,'float.html'),'utf8'),'float.js'));
for(const f of ['bridge.js','float.js'])fs.copyFileSync(path.join(__dirname,f),path.join(dir,f));
for(const f of ['projects.cjs','signals.cjs','signal-monitor.cjs','analytics.cjs','official.cjs','updates.cjs','ci-public.pem','scan.cjs','periods.cjs','service.cjs','index-job.cjs','package.json'])fs.copyFileSync(path.join(__dirname,f),path.join(service,f));
