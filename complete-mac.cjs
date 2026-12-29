'use strict';
// Finish a Windows-first release without rebuilding or replacing any Windows asset.
const assert=require('node:assert/strict');
const crypto=require('node:crypto'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {execFileSync}=require('node:child_process');
const {version}=require('./package.json');
const {channels,filename,newer,verifyManifest,verifyFile}=require('./updates.cjs');
const win=channels['win32-x64'],macs=[channels['darwin-arm64'],channels['darwin-x64']];
const pointer=t=>'update-'+t.key+'.json';
const sums='SHA256SUMS.txt';
const digest=file=>'sha256:'+crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const asset=(release,name)=>release.assets.find(item=>item.name===name&&item.state==='uploaded');

function complete({dir,sha,repo,run,key}){
 const tag='v'+version;
 assert.match(sha,/^[a-f0-9]{40}$/);
 const latest=()=>{
   const r=JSON.parse(run('api','repos/'+repo+'/releases/latest'));
   assert.equal(r.tag_name,tag,'A different release is now current');
   assert.equal(r.target_commitish,sha,'Published source changed');
   assert(!r.immutable&&!r.draft&&!r.prerelease,'Not a mutable stable release');
   return r;
 };
 const before=latest();
 const old=fs.mkdtempSync(path.join(os.tmpdir(),'quota-release-'));
 const replace=[...macs.map(pointer),sums];
 const images=macs.map(t=>filename(version,t));
 const winName=filename(version,win);
 const original=name=>path.join(old,name),upload=name=>path.join(dir,name);
 const check=(r,file)=>{
   const item=asset(r,path.basename(file));
   assert(item&&item.size===fs.statSync(file).size&&item.digest===digest(file),'Missing or invalid asset '+path.basename(file));
 };
 const unchanged=(r,names)=>{
   assert.equal(r.id,before.id);
   for(const name of names){
     const src=asset(before,name),now=asset(r,name);
     assert(src&&now&&now.id===src.id&&now.digest===src.digest,'Release changed: '+name);
   }
 };
 let replacing=false;
 try{
   run('release','download',tag,'--dir',old,'--pattern','update-*.json','--pattern',sums);
   for(const name of [pointer(win),...replace])check(before,original(name));
   const read=(file,t)=>verifyManifest(fs.readFileSync(file,'utf8'),key,t);
   const windows=read(original(pointer(win)),win);
   assert.equal(windows.version,version);
   assert.equal(asset(before,winName)?.digest,'sha256:'+windows.sha256);
   assert.equal(asset(before,winName).size,windows.bytes);
   const lines=[windows.sha256+'  '+winName];
   assert.equal(fs.readFileSync(original(sums),'utf8').trimEnd(),lines[0],'Not a Windows-only release');
   for(const t of macs){
     const prior=read(original(pointer(t)),t);
     assert(newer(version,prior.version),'Mac channel already current or newer');
     const next=read(upload(pointer(t)),t);
     const name=filename(version,t);
     assert(next.version===version&&verifyFile(upload(name),next),'Invalid signed DMG '+name);
     lines.push(next.sha256+'  '+name);
     // A retry of just the publish job may reuse an identical, already-staged DMG.
     if(before.assets.some(a=>a.name===name))check(before,upload(name));
   }
   fs.writeFileSync(upload(sums),lines.join('\n')+'\n');
   const missing=images.filter(name=>!asset(before,name));
   if(missing.length)run('release','upload',tag,...missing.map(upload));
   const staged=latest();
   unchanged(staged,[winName,pointer(win),'update.json',...replace]);
   for(const name of images)check(staged,upload(name));
   console.log('Both Mac images verified. Switching only the Mac manifests and checksums.');
   replacing=true;
   run('release','upload',tag,...replace.map(upload),'--clobber');
   const published=latest();
   unchanged(published,[winName,pointer(win),'update.json']);
   for(const name of [...images,...replace])check(published,upload(name));
   replacing=false;
   run('release','edit',tag,'--title','Codex 额度看板 '+version+' · Windows & macOS','--notes-file','RELEASE.md');
   console.log('PASS: both Mac channels published, Windows installer and update manifests unchanged');
 }catch(err){
   if(replacing){
     // Old signed pointers remain usable even if one upload fails. Never touch the .exe.
     run('release','upload',tag,...replace.map(original),'--clobber');
     const restored=latest();
     for(const name of replace)check(restored,original(name));
     console.error('Previous manifests and checksums restored');
   }
   throw err;
 }finally{
   fs.rmSync(old,{recursive:true,force:true});
 }
}
if(require.main===module){
 const {GITHUB_REF,GITHUB_REPOSITORY,SOURCE_SHA,GITHUB_EVENT_NAME}=process.env;
 assert(GITHUB_REF==='refs/heads/main'&&GITHUB_EVENT_NAME==='workflow_dispatch');
 complete({dir:path.resolve(process.argv[2]),sha:SOURCE_SHA,repo:GITHUB_REPOSITORY,
   run:(...args)=>execFileSync('gh',args,{encoding:'utf8',stdio:['ignore','pipe','inherit']})});
}
module.exports={complete};
