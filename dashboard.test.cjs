'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const os=require('node:os'),path=require('node:path'),fs=require('node:fs'),crypto=require('node:crypto');
const {period,cost,summarize}=require('./periods.cjs');
const {newer,verifyManifest,verifyFile,allowed,download,channelFor,filename}=require('./updates.cjs');
const win=channelFor('win32','x64');
test('Update channels isolate OS and CPU',()=>{
 for(const arch of ['arm64','x64'])assert.equal(filename('1.4.0',channelFor('darwin',arch)),'CodexQuota-1.4.0-mac-'+arch+'.dmg');
 assert.equal(filename('1.4.0',win),'CodexQuota-1.4.0-win-x64.exe');
 assert.throws(()=>channelFor('darwin','ia32'));
});
function events(n){
 return Array.from({length:n},(_,i)=>[i*60000,'test','gpt-6.3-astra','pro',1800000000+i%3,i,[(i+1)*120,100,50,20,0]]);
}
test('Estimate excludes the first incomplete interval',()=>{
 for(const [span,level] of [[0,null],[1,'低'],[4,'低'],[5,'中等'],[19,'中等'],[20,'较高']]){
   const r=period(events(span+2));assert.equal(r.span,span);
   if(!span)assert.equal(r.est,null);
   else {assert.equal(r.est.level,level);assert.equal(r.est.n,12000);assert(Math.abs(r.est.usd-0.122)<1e-9)}
 }
});
test('Jitter, duplicates, gaps and long input pricing',()=>{
 const a=events(4);a[3][5]=23;
 assert.equal(period(a).missed,21);
 const s=summarize({rows:[...a,[...a[0]]],meta:{}});
 assert.equal(s.accounts[0].length,1);assert.equal(s.meta.duplicates,1);
 assert.equal(cost('gpt-6.3-astra',[1,1000000,750000,50000,0]).usd,7.6);
});
test('Only newer stable versions and HTTPS release hosts',()=>{
 for(const v of ['1.0.0','1.3.0','1.4.0-beta','v2.0.0','2/0/0'])assert(!newer(v,'1.3.0'));
 assert(newer('1.10.0','1.9.2'));assert(allowed('https://release-assets.githubusercontent.com/asset'));
 assert(!allowed('http://github.com/'));assert(!allowed('https://github.com.example.org/'));
});
test('Verify the signed manifest, stream, size and hash with synthetic data',async t=>{
 const {privateKey,publicKey}=crypto.generateKeyPairSync('ed25519');
 const data=Buffer.from('a synthetic installer');
 const sha256=crypto.createHash('sha256').update(data).digest('hex');
 const payload=JSON.stringify({version:'2.0.0',product:'CodexQuota-win-x64',bytes:data.length,sha256});
 const signature=crypto.sign(null,Buffer.from(payload),privateKey).toString('base64');
 const m=verifyManifest(JSON.stringify({payload,signature}),publicKey,win);
 assert.throws(()=>verifyManifest(JSON.stringify({payload:payload+' ',signature}),publicKey,win));
 assert.throws(()=>verifyManifest(JSON.stringify({payload,signature}),publicKey,channelFor('darwin','arm64')));
 const tmp=fs.mkdtempSync(path.join(process.env.QUOTA_TEST_DIR||os.tmpdir(),'quota-test-'));
 t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
 await assert.rejects(download(async()=>new Response('x'),tmp,m,()=>{},win));
 await assert.rejects(download(async()=>new Response(Buffer.alloc(200)),tmp,m,()=>{},win));
 const file=await download(async()=>new Response(data),tmp,m,()=>{},win);
 assert(verifyFile(file,m));fs.writeFileSync(file,Buffer.alloc(data.length));assert(!verifyFile(file,m));
});