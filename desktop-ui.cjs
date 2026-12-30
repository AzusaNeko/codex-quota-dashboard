'use strict';
const fs=require('node:fs'),path=require('node:path');
const dir=process.argv[2],service=process.argv[3];
fs.mkdirSync(dir,{recursive:true});fs.mkdirSync(service,{recursive:true});
const {html,js}=require('./template.cjs').desktop();
if(!js.includes('quotaDesktop.read(')||!js.includes('quotaDesktop.save(')||js.includes('await fetch('))throw Error('Dashboard integration failed');
fs.writeFileSync(path.join(dir,'index.html'),html);
fs.writeFileSync(path.join(dir,'renderer.js'),js);
const widget=fs.readFileSync(path.join(__dirname,'float.html'),'utf8')
 .replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/gi,'')
 .replace('<script src="./float.js">','<script src="./bridge.js"></script><script src="./float.js">');
fs.writeFileSync(path.join(dir,'float.html'),widget);
for(const f of ['bridge.js','float.js'])fs.copyFileSync(path.join(__dirname,f),path.join(dir,f));
for(const f of ['projects.cjs','signals.cjs','signal-monitor.cjs','analytics.cjs','official.cjs','updates.cjs','ci-public.pem','scan.cjs','periods.cjs','service.cjs','index-job.cjs','package.json'])fs.copyFileSync(path.join(__dirname,f),path.join(service,f));
