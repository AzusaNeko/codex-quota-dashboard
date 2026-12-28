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
const {parseLimits,history}=require('./official.cjs');
const {pace,alertFor}=require('./analytics.cjs');
const origin=1800000000000;
const official=(at,pc,reset=origin/1000+604800)=>[origin+at*60000,'test','@official','pro',reset,pc,null];
test('Official weekly window can be secondary; never leaks raw identity or mixes buckets',()=>{
 const r={accountId:'example-account',rateLimitsByLimitId:{codex:{planType:'pro',primary:{windowDurationMins:300,usedPercent:60},secondary:{windowDurationMins:10080,usedPercent:4,resetsAt:origin/1000+600000}}}};
 const got=parseLimits(r,origin);
 assert.equal(got[5],4);assert.equal(got[1].length,20);assert(!JSON.stringify(got).includes(r.accountId));
 assert.equal(parseLimits({...r,accountId:null},origin),null);
 assert.equal(parseLimits(r,origin+604800000),null);
 assert.equal(parseLimits({accountId:'x',rateLimits:{limitId:'other',...{primary:r.rateLimitsByLimitId.codex.secondary}}},origin),null);
});
test('Idle shared progress is excluded, including gaps with old partial usage',()=>{
 const ev=[official(0,0),official(1,1),[origin+63000,'test','gpt-6.3-astra','pro',origin/1000+604800,1,[120,100,50,20,0]],
  official(2,1),official(3,2),official(4,3)];
 const r=period(ev,origin+240000);
 assert.equal(r.pc,3);assert.equal(r.tally.n,120);assert.equal(r.span,0);assert.equal(r.isolated,3); // Includes 0→1 before the first local call; this leading segment is never estimated.
 assert(r.source==='official');assert.equal(r.missed,2);
});
test('A reset can be recorded without a local chat. Previous residual has an observation time.',()=>{
 const a=official(0,72);a[4]=origin/1000+7200;
 const b=official(1,0,origin/1000+604860);
 const mixed=summarize({rows:[a,b,[...b.slice(0,1),'other',...b.slice(2)]],meta:{updated:origin+62000}});
 assert.equal(mixed.accounts.length,2);
 const p=mixed.accounts.find(list=>list.length===2);
 assert.equal(p[0].pc,0);assert.equal(p[0].tally.n,0);assert.equal(p[1].left,28);
 assert.equal(p[1].nearEnd,true);assert.equal(p[0].left,null);
});
test('Pace and exhaustion need recent continuous observations; zero burn has no ETA',()=>{
 const a=Array.from({length:7},(_,i)=>({t:origin+i*600000,pc:20+i}));
 const end=a.at(-1).t;
 assert.equal(pace(a,end).rate,6);
 assert.equal(pace(a,end).eta,end+74*600000);
 assert.equal(pace(a.slice(-1),end),null);
 assert.equal(pace([a[0],a[6]],end),null);
 assert.equal(pace(a,end+720000),null);
 assert.equal(pace(a.map(x=>({...x,pc:7})),end).eta,null);
});
test('One notification per crossing, persisted deduplication, account isolation and rearming',()=>{
 const history={},r={last:origin,end:origin+600000,owner:'A'};
 const check=pc=>alertFor({...r,pc},history,origin)?.threshold;
 assert.equal(check(79),undefined);assert.equal(check(80),20);assert.equal(check(82),undefined);
 assert.equal(check(90),10);assert.equal(check(94),undefined);assert.equal(check(95),5);assert.equal(check(97),undefined);
 assert.equal(alertFor({...r,pc:95},JSON.parse(JSON.stringify(history)),origin),null);
 assert.equal(alertFor({...r,pc:95,owner:'B'},history,origin).threshold,5);
 assert.equal(alertFor({...r,pc:80,end:r.end+604800000},history,origin).threshold,20);
 assert.equal(alertFor({...r,pc:99},history,origin+300000),null);
});
test('Offline and official history persistence, repeated progress, restart and local fallback',t=>{
 const tmp=fs.mkdtempSync(path.join(process.env.QUOTA_TEST_DIR||os.tmpdir(),'quota-history-'));
 t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
 const file=path.join(tmp,'usage.jsonl');
 const hist=history(file);
 const e=official(0,4);e[1]='aa'.repeat(10);
 for(let i=0;i<5;i++)hist.save([e[0]+i*60000,...e.slice(1)]);
 fs.appendFileSync(file,'incomplete\n');
 const loaded=history(file);
 assert(loaded.rows.length<5);
 const b=loaded.rows.at(-1);
 assert.equal(b[0],origin+240000);
 const newer=[origin+500000,e[1],'gpt-6.3-astra','pro',e[4],5,[120,100,50,20,0]];
 const periodAfter=period([...loaded.rows,newer],origin+510000);
 assert.equal(periodAfter.pc,5);assert.equal(periodAfter.source,'local');
});

const cm=require('./comparison.cjs');
test('Model groups use only complete single-model points, not other traffic within a shared point',()=>{
 const a=events(5);
 const mixed=[...a[1]];mixed[0]+=100; mixed[2]='gpt-6.2-sol';mixed[6]=[125,100,50,25,0];
 const r=period([a[0],a[1],mixed,...a.slice(2)]);
 const astra=cm.entries([r],'gpt-6.3-astra')[0],sol=cm.entries([r],'gpt-6.2-sol')[0];
 assert.equal(r.span,3);assert.equal(r.mixed,1);
 assert.equal(astra.points,2);assert.equal(astra.mixed,1);assert.equal(astra.s.n,240);
 assert.equal(sol.points,0);assert.equal(cm.calculate([sol],'gpt-6.2-sol'),null);
 assert.equal(cm.calculate([astra],'gpt-6.2-sol'),null);
 assert.equal(r.sample.n,485);
});
test('Official and auto-review records do not create mixed intervals',()=>{
 const a=events(4),r=period([a[0],a[1],[65000,'test','codex-auto-review','pro',1800000000,1,[18,10,5,8,0]],
 [68000,'test','@official','pro',1800000000,1,null],...a.slice(2)]);
 assert.equal(r.mixed,0);assert.equal(r.review,18);
 assert.deepEqual(cm.modelNames([r]),['gpt-6.3-astra']);
 assert.equal(cm.entries([r],'gpt-6.3-astra')[0].points,2);
});
test('Weighted by observed percentage points, with independent standard credits and API prices',()=>{
 const x=period(events(3)),m='gpt-6.3-astra';
 const y=period(events(5).map(a=>{a[6]=[a[6][0]*2,200,100,40,0];return a}));
 x.id='A';y.id='B';x.owner=y.owner='same';
 const groups=cm.entries([x,y],m),z=cm.calculate(groups,m);
 assert.equal(z.points,4);assert.equal(z.perPoint,210);assert.equal(z.week,21000);
 assert.equal(z.cache,.5);assert.equal(z.grade,'低');
 assert(Math.abs(z.credit-5.3375)<1e-9);
 assert(Math.abs(z.usd-.2135)<1e-9);
 assert.equal(cm.calculate([groups[0],groups[0]],m),null);
 y.owner='other';assert.equal(cm.calculate(groups,m),null);
 assert.equal(cm.delta(0,10),null);assert.equal(cm.delta(100,25),-75);
 const a=period(events(3).map(r=>{r[6]=[r[6][0],500000,250000,1000,1];return r}));
 const v=cm.calculate(cm.entries([a],m),m);
 assert.equal(v.credit,5350);assert(Math.abs(v.usd-426)<1e-8);
});
test('No pricing, insufficient data, cross-plan recommendation and manual pair',()=>{
 const a=period(events(4).map(x=>{x[2]='unpriced';return x}));
 const b=cm.calculate(cm.entries([a],'unpriced'),'unpriced');
 assert.equal(b.usd,null);assert.equal(b.credit,null);assert.equal(b.week,12000);
 assert.deepEqual(cm.defaults([]),[[],[]]);
 const items=[['A','pro',8,false],['B','pro',22,false],['C','prolite',25,true],['D','prolite',22,false],['E','prolite',16,false]]
   .map(([key,plan,points,gappy])=>({r:{plan},key,points,gappy}));
 assert.deepEqual(cm.defaults(items),[['D','E'],['A']]);
 assert.deepEqual(cm.defaults(items.slice(0,2)),[['B'],['A']]);
});