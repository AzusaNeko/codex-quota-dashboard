'use strict';
// A Mac-only release becomes /latest for every platform. Check both existing
// Windows pointers against the public release before the draft can be published.
const assert=require('node:assert/strict');
const crypto=require('node:crypto'),fs=require('node:fs'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const {version}=require('./package.json');
const {channels,filename,newer,verifyManifest,verifyFile}=require('./updates.cjs');
const win=channels['win32-x64'],macs=[channels['darwin-arm64'],channels['darwin-x64']];
const pointer=t=>'update-'+t.key+'.json';
const legacyKey=fs.readFileSync(path.join(__dirname,'release-public.pem'));

function checkMacOnly({dir,release,key,bridgeKey=legacyKey}){
 const file=name=>path.join(dir,name);
 const read=name=>fs.readFileSync(file(name));
 const expected=['update.json',pointer(win),...macs.flatMap(t=>[pointer(t),filename(version,t)])];
 assert.deepEqual(fs.readdirSync(dir).sort(),expected.sort(),'Expected two DMGs and four signed manifests');
 const latest=release('latest');
 assert(!latest.draft&&!latest.prerelease&&/^v\d+\.\d+\.\d+$/.test(latest.tag_name));
 assert(newer(version,latest.tag_name.slice(1)),'A newer release is already available');
 function match(r,name,bytes,sha256){
   const item=r.assets.find(a=>a.name===name&&a.state==='uploaded');
   assert(item&&item.size===bytes&&item.digest==='sha256:'+sha256,'Unexpected published asset '+name);
 }
 for(const name of [pointer(win),'update.json']){
   const bytes=read(name);
   match(latest,name,bytes.length,crypto.createHash('sha256').update(bytes).digest('hex'));
 }
 const windows=verifyManifest(read(pointer(win)).toString(),key,win);
 assert.equal(verifyManifest(read('update.json').toString(),bridgeKey,win).version,'1.4.0');
 const tag='v'+windows.version;
 const original=tag===latest.tag_name?latest:release('tags/'+tag);
 assert(original.tag_name===tag&&!original.draft&&!original.prerelease);
 match(original,filename(windows.version,win),windows.bytes,windows.sha256);
 for(const target of macs){
   const meta=verifyManifest(read(pointer(target)).toString(),key,target);
   assert.equal(meta.version,version);
   assert(verifyFile(file(filename(version,target)),meta),'Invalid signed DMG '+target.key);
 }
 return windows.version;
}

if(require.main===module){
 const repo=process.env.GITHUB_REPOSITORY;
 assert(repo&&process.env.MAC_ONLY_VERSION===version&&process.env.MAC_ONLY==='true');
 const previous=checkMacOnly({dir:process.argv[2],release:ref=>JSON.parse(
   execFileSync('gh',['api','repos/'+repo+'/releases/'+ref],{encoding:'utf8'})
 )});
 console.log('Verified both signed Mac images. Windows remains on '+previous+'.');
}
module.exports={checkMacOnly};
