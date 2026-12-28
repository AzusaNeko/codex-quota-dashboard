'use strict';
const fs=require('node:fs'),path=require('node:path');
const dir=process.argv[2];
const input=fs.readFileSync(path.join(__dirname,'index.html'),'utf8').replaceAll('\r\n','\n');
const script=input.match(/<script>\n([\s\S]*?)<\/script>/)[1];
let js=script.replace(/ const res=await fetch\(force[\s\S]*?const s=await res\.json\(\);/,' const s=await window.quotaDesktop.read(force);')
 .replace('本地服务未连接。请重新双击「启动额度看板.cmd」。','无法读取用量，请刷新或重新打开桌面应用。')
 .replace('离线数据 · 双击启动额度看板.cmd 查看更新','离线快照')
 .replace("const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([","const csv=")
 .replace(/\],\{type:'text\/csv;charset=utf-8'\}\)\);\n a\.download=.*?5000\);/,';\n window.quotaDesktop.save(csv);');
if(js.includes('await fetch(')||!js.includes('quotaDesktop.save(csv)')||js.includes('a.download='))throw Error('Dashboard integration failed');
const html=input.replace(/<script>[\s\S]*?<\/script>/,'<script src="./renderer.js"></script>')
 .replace('<meta charset="utf-8">', '<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'self\'; style-src \'unsafe-inline\'; img-src data:; base-uri \'none\'; form-action \'none\'">');
fs.writeFileSync(path.join(dir,'index.html'),html);
fs.writeFileSync(path.join(dir,'renderer.js'),js);
for(const f of ['scan.cjs','periods.cjs','main.cjs','preload.cjs','package.json'])fs.copyFileSync(path.join(__dirname,f),path.join(dir,f));