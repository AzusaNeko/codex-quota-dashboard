'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const os=require('node:os'),path=require('node:path'),fs=require('node:fs'),crypto=require('node:crypto');
const {period,cost,summarize}=require('./periods.cjs');
const ledgerView=require('./ledger-view.cjs');
test('Web, snapshot and desktop templates have explicit independent data readers',()=>{
 const template=require('./template.cjs'),desktop=template.desktop(),web=template();
 const {Script}=require('node:vm');
 const source=web.match(/<script>\n([\s\S]+?)\n<\/script>/)[1];
 assert.doesNotThrow(()=>new Script(source));
 assert.doesNotThrow(()=>new Script(desktop.js));
 assert.match(source,/await fetch\(force/);
 assert.equal(source.split('/*EMBED*/null').length,2);
 assert.doesNotMatch(source,/quotaDesktop\.command\(/);
 assert.doesNotMatch(desktop.js,/await fetch\(/);
 assert.match(desktop.js,/quotaDesktop\.read\(/);
 assert.match(desktop.js,/quotaDesktop\.save\(/);
 assert.match(desktop.js,/quotaDesktop\.command\(/);
 assert.match(desktop.html,/<script src="\.\/bridge.js"><\/script><script src="\.\/renderer.js">/);
 for(const html of [web,desktop.html]){
   const shell=html.split('<script')[0];
   const ids=[...shell.matchAll(/\sid="([^"]+)"/g)].map(m=>m[1]);
   assert.equal(ids.length,new Set(ids).size);
   for(const id of ['overviewTab','projectTab','modelTab','historyTab','calendar','account','export','projectPane','modal','options'])assert(ids.includes(id),id);
   assert.doesNotMatch(html,/\/\*(?:STYLES|SCRIPTS)\*\//);
 }
});
test('Motion respects the system, cancels running transitions and stays off across suspension',()=>{
 const source=fs.readFileSync(path.join(__dirname,'motion.js'),'utf8');
 const listeners={},system={matches:false,addEventListener:(key,fn)=>listeners.system=fn};
 let cancelled=0;
 const root={dataset:{},toggleAttribute(){},hasAttribute(){return false}};
 const document={documentElement:root,hidden:false,addEventListener:(key,fn)=>listeners[key]=fn,
   getElementById:()=>null,querySelector:()=>null,querySelectorAll:()=>[],
   getAnimations:()=>[{cancel(){cancelled++}}]};
 const browser={addEventListener:(key,fn)=>listeners[key]=fn};
 const api=require('node:vm').runInNewContext(source+'\nmotion',{window:browser,document,
   matchMedia:()=>system,requestAnimationFrame:()=>1,cancelAnimationFrame(){}});
 assert.equal(api.mode,'standard');system.matches=true;listeners.system();
 assert.equal(api.preference,'standard');assert.equal(api.mode,'reduced');
 api.apply('off');system.matches=false;listeners.system();assert.equal(api.mode,'off');
 const before=cancelled;document.hidden=true;listeners.visibilitychange();assert(cancelled>before);
 document.hidden=false;listeners.visibilitychange();assert.equal(api.mode,'off');
 api.apply('reduced');assert.equal(api.mode,'reduced');api.apply('standard');assert.equal(api.mode,'standard');
});
test('The native service saves motion independently, rejects invalid modes and restores on restart',async t=>{
 const dir=fs.mkdtempSync(path.join(process.env.QUOTA_TEST_PARENT||os.tmpdir(),'quota-motion-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const original={appearance:{mode:'dark',opacity:50,blur:true,text:'light'},compact:true,auto:false,live:false,alerts:false,fx:6.7};
 const settings=path.join(dir,'window.json');
 fs.writeFileSync(settings,JSON.stringify(original));
 fs.mkdirSync(path.join(dir,'empty','sessions'),{recursive:true});
 async function run(modes){
   const child=require('node:child_process').spawn(process.execPath,[path.join(__dirname,'service.cjs')],{
     windowsHide:true,env:{...process.env,QUOTA_OFFLINE:'1',QUOTA_DATA:dir,QUOTA_CACHE:path.join(dir,'cache'),CODEX_HOME:path.join(dir,'empty')},
     stdio:['pipe','pipe','ignore']});
   const timer=setTimeout(()=>child.kill(),12000);
   const done=new Promise((resolve,reject)=>{child.on('error',reject);child.on('exit',code=>code===0?resolve():reject(Error('offline service exit '+code)))});
   const messages=[];
   require('node:readline').createInterface({input:child.stdout}).on('line',line=>{
     const event=JSON.parse(line);if(event.id){
       messages.push(event.event==='error'?'invalid':event.data.motion);
       if(messages.length===modes.length)child.stdin.end();
     }
   });
   modes.forEach((m,i)=>child.stdin.write(JSON.stringify({op:'opts',args:m===null?['read']:['motion',m],id:i+1})+'\n'));
   try{await done}finally{clearTimeout(timer)}
   return messages;
 }
 assert.deepEqual(await run([null,'standard','reduced','off','unexpected']),['standard','standard','reduced','off','invalid']);
 assert.deepEqual(await run([null]),['off']);
 assert.deepEqual(JSON.parse(fs.readFileSync(settings,'utf8')),{...original,motion:'off'});
});
test('Desktop and web use one motion policy and no blanket transitions',()=>{
 const make=require('./template.cjs');
 for(const page of [make(),make.desktop().html]){
   assert.match(page,/--motion-chart:350ms/);assert.doesNotMatch(page,/transition\s*:\s*all\b|will-change\s*:/);
 }
 assert.doesNotMatch(make(),/id="motionMode"/);
 assert.match(make.desktop().js,/id="motionMode"/);
});
test('Only the local Windows dashboard receives caption controls and narrow window permissions',()=>{
 const template=require('./template.cjs'),web=template(),desktop=template.desktop('win32');
 assert.doesNotMatch(web,/windowControls|winMinimize|winMaximize|winClose|tauriDragRegion/);
 assert.match(desktop.html,/#windowControls/);
 const cap=require('./src-tauri/capabilities/titlebar.json');
 assert.deepEqual(cap.platforms,['windows']);
 assert.deepEqual(cap.windows,['main']);
 assert.equal(cap.remote,undefined);
 assert.deepEqual([...cap.permissions].sort(),['close','internal-toggle-maximize','is-maximized','minimize','start-dragging','toggle-maximize'].map(key=>'core:window:allow-'+key));
 const source=fs.readFileSync(path.join(__dirname,'bridge.js'),'utf8');
 const {runInNewContext}=require('node:vm');
 const win={addEventListener(){}};
 runInNewContext(source,{window:win,document:{addEventListener(){}},location:{pathname:'/index.html'}});
 assert.equal(win.quotaDesktop.titlebar,null);
});
test('Only the Mac dashboard stages its full-size AppKit layout, before first paint',()=>{
 const template=require('./template.cjs'),mac=template.desktop('darwin'),windows=template.desktop('win32');
 const {Script}=require('node:vm');
 assert.doesNotThrow(()=>new Script(mac.js));
 assert.match(mac.html,/<html lang="zh-CN" data-platform="macos">/);
 assert.match(mac.html,/name="color-scheme" content="light dark"/);
 assert.equal(mac.html.split('<body>')[1].split('<script')[0],windows.html.split('<body>')[1].split('<script')[0]);
 assert.ok(mac.html.indexOf('--mac-inset')<mac.html.indexOf('</head>'));
 assert.doesNotMatch(mac.html+mac.js,/mountTitlebar|#windowControls|winClose|winMaximize|winMinimize|tauriDragRegion/);
 for(const other of [windows.html,windows.js,template(),fs.readFileSync(path.join(__dirname,'float.html'),'utf8')]){
   assert.doesNotMatch(other,/data-platform="macos"|--mac-inset|__quotaMacOS|__quotaMacLayout|macDoubleClick/);
 }
 assert.match(windows.js,/mountTitlebar\(window.quotaDesktop.titlebar\)/);
 assert.deepEqual(template.desktop(),process.platform==='darwin'?mac:windows);
});
test('The dashboard and standalone snapshot embed the Swift logo and favicon without external files',()=>{
 const template=require('./template.cjs');
 for(const html of [template(),template.desktop().html]){
   const logo=html.match(/<img class="logo" src="data:image\/png;base64,([^"]+)"/);
   const favicon=html.match(/<link rel="icon"[^>]+href="data:image\/png;base64,([^"]+)"/);
   assert.ok(logo&&favicon);
   assert.equal(logo[1],fs.readFileSync(path.join(__dirname,'assets/swift/96.png'),'base64'));
   assert.equal(favicon[1],fs.readFileSync(path.join(__dirname,'assets/swift/32.png'),'base64'));
   assert.doesNotMatch(html,/<svg class="logo"|assets\/swift\//);
 }
});
test('Native Windows and macOS packaging uses each matching Swift PNG and the menu bar mask',t=>{
 const tmp=fs.mkdtempSync(path.join(process.env.QUOTA_TEST_PARENT||os.tmpdir(),'quota-icons-'));
 t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
 const icons=path.join(tmp,'icons');
 require('./app-icons.cjs')(tmp,icons);
 const asset=name=>fs.readFileSync(path.join(__dirname,'assets/swift',name+'.png'));
 const ico=fs.readFileSync(path.join(icons,'icon.ico'));
 const sizes=[16,20,24,32,40,48,64,96,128,256];
 assert.equal(ico.readUInt32LE(0),65536);
 assert.equal(ico.readUInt16LE(4),sizes.length);
 sizes.forEach((size,i)=>{
   const entry=6+i*16,start=ico.readUInt32LE(entry+12),length=ico.readUInt32LE(entry+8);
   const frame=ico.subarray(start,start+length);
   assert.equal(ico[entry]||256,size);
   assert.equal(ico[entry+1]||256,size);
   assert.equal(frame.readUInt32BE(16),size);
   assert.equal(frame.readUInt32BE(20),size);
   assert.equal(frame[25],6); // PNG RGBA
   assert.deepEqual(frame,asset(size));
 });
 assert.deepEqual(fs.readFileSync(path.join(icons,'icon.png')),asset(256));
 assert.deepEqual(fs.readFileSync(path.join(icons,'tray.png')),asset('tray-template'));
 for(const size of [16,32,128,256,512])for(const scale of [1,2]){
   const name=`icon_${size}x${size}${scale===2?'@2x':''}.png`;
   assert.deepEqual(fs.readFileSync(path.join(tmp,'CodexQuota.iconset',name)),asset(size*scale));
 }
});
test('Filters select whole reset cycles at Beijing-day boundaries without modifying usage',()=>{
 const day=t=>new Date(t+28800000).toISOString().slice(0,10);
 const selected={start:Date.parse('2026-12-29T16:00:00Z'),plan:'pro',closed:true,tally:{n:150},models:[['a',{n:50}],['b',{n:100}]]};
 const all=[{...selected,start:selected.start-1},selected,{...selected,closed:false},{...selected,plan:'team'}];
 const before=JSON.stringify(all);
 const filter={history:true,from:'2026-12-30',to:'2026-12-30',plan:'pro',model:'b'};
 const result=ledgerView.select(all,filter,day);
 assert.equal(result.length,1);assert.equal(result[0],selected);assert.equal(result[0].tally.n,150);
 assert.equal(ledgerView.select(all,{...filter,model:'missing'},day).length,0);
 assert.equal(ledgerView.select(all,{...filter,history:false,plan:'all'},day).length,3);
 assert.equal(JSON.stringify(all),before);
});
test('Model details preserve unpriced usage, exact shares and source cycles',()=>{
 const a=cost('gpt-6.3-astra',[1,100,30,20,0]),b=cost('unknown',[2,60,30,20,0]);
 const first={tally:{n:200},models:[['a',a],['unknown',b]]};
 const second={tally:{n:120},models:[['a',a]]};
 const full=ledgerView.byModel([first,second]);
 assert.deepEqual(full.map(r=>r.n),[240,80]);
 assert.equal(full[0].requests,2);assert.equal(full[0].i+full[0].c+full[0].o,240);
 assert.equal(full[0].usd,2*a.usd);assert.equal(full[1].unknown,80);
 const filtered=ledgerView.byModel([first,second],'unknown');
 assert.equal(filtered.length,1);assert.equal(filtered[0].share,.25);
 assert.equal(filtered[0].periods[0],first);
 assert.deepEqual(ledgerView.byModel([{tally:{n:0},models:[]}]),[]);
});
test('Unknown estimates follow real zeroes in either sort order and never mutate the ledger',()=>{
 const values=[null,30,undefined,0,1].map(n=>({n}));
 const sorted=d=>ledgerView.order(values,r=>r.n,d).map(r=>r.n);
 assert.deepEqual(sorted('asc'),[0,1,30,null,undefined]);
 assert.deepEqual(sorted('desc'),[30,1,0,null,undefined]);
 assert.deepEqual(values.map(x=>x.n),[null,30,undefined,0,1]);
});
test('CSV transport preserves Unicode, negative changes, blanks and literal spreadsheet-like text',()=>{
 const csv=ledgerView.csv([['模型名称','本机Token'],['"模型"',12],[' =SUM(A1)',-4.5],['@label',null]]);
 assert.equal(csv,'\ufeff"模型名称","本机Token"\r\n"""模型""","12"\r\n"\' =SUM(A1)","-4.5"\r\n"\'@label",""');
});
test('Desktop and web chart code uses CSSOM instead of CSP-blocked style attributes',()=>{
 const {html,js}=require('./template.cjs').desktop();
 for(const src of [html,js]){
   assert.doesNotMatch(src,/\bstyle\s*=\s*["']|\.setAttribute\(\s*["']style["']|\.style\.cssText\s*=/);
   assert.doesNotMatch(src,/\bon(?:click|keydown|change)\s*=\s*["']/i);
 }
});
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
const {parseFeed,view,interpret,publicNotices,resetObserved,getFeed,endpoint}=require('./signals.cjs');
const nowSignal=Date.parse('2026-12-27T01:00:00Z');
function post(number,extra={}){
 const id=String(200000000+number);
 return {id:'x:'+id,originalUrl:'https://x.com/thsottiaux/status/'+id,origin:'thsottiaux-public-relayed',publishedAt:new Date(nowSignal-60000).toISOString(),kind:'regular-record',stage:'planned',quote:'Reset tomorrow by 4pm PST.',...extra};
}
function payload(events){return {schemaVersion:2,snapshotAt:new Date(nowSignal).toISOString(),events}}
test('Tibo timing: US Pacific civil date, winter, summer, UTC, relative time and ambiguity',()=>{
 const t=nowSignal;
 assert.deepEqual(interpret('Reset tomorrow by 4pm PST',t),{target:Date.parse('2026-12-28T00:00:00Z'),when:'最晚'});
 assert.equal(interpret('Reset around 9pm PT today',Date.parse('2026-07-04T20:00Z')).target,Date.parse('2026-07-05T04:00Z'));
 assert.equal(interpret('Reset 2 hours from this post',t).target,t+7200000);
 assert.equal(interpret('Reset in 15 minutes',t).target,t+900000);
 assert.equal(interpret('Reset before 8:15pm UTC',t).target,Date.parse('2026-12-27T20:15Z'));
 assert.equal(interpret('reset tomorrow morning',t).target,undefined);
 assert.equal(interpret('reset tomorrow at 2:30am PT',Date.parse('2026-03-07T21:00Z')).target,undefined);
 assert.equal(interpret('reset tomorrow at 1:30am PT',Date.parse('2026-10-31T21:00Z')).target,undefined);
 assert.equal(interpret('maybe reset at 9pm PST',t).target,undefined);
});
test('Public feed only accepts a matching author, post id and known schema',()=>{
 const p=post(1);
 const f=parseFeed(payload([p,p,post(2,{originalUrl:'https://x.com.evil.org/thsottiaux/status/200000002'}),
   post(3,{origin:'openai-status'}),post(4,{kind:'auxiliary'}),post(5,{publishedAt:'2032-01-01T00:00:00Z'})]),nowSignal);
 assert.equal(f.events.length,1);assert.equal(view(f,nowSignal).active.id,p.id);
 assert.throws(()=>parseFeed({schemaVersion:3,events:[]},nowSignal));
 assert.equal(view(f,nowSignal+16*60000).active,null);
 assert.equal(view(f,nowSignal,'offline').active,null);
 assert.equal(view(parseFeed({...payload([p]),forecast:{level:'unknown'}},nowSignal),nowSignal).active,null);
 assert.equal(view(parseFeed(payload([post(9,{stage:'hint'})]),nowSignal),nowSignal).active,null);
});
test('Cancellation, card and done signals do not create a new personal reset',()=>{
 for(const stage of ['cancelled','delayed','completed']){
   const f=parseFeed(payload([post(1),post(2,{stage,quote:'Update',publishedAt:new Date(nowSignal).toISOString()})]),nowSignal);
   assert.equal(view(f,nowSignal).active,null);
   assert.equal(view(f,nowSignal).events.at(-1).superseded,true);
 }
 const c=parseFeed(payload([post(5,{quote:'Banked reset tomorrow by 5pm PST'})]),nowSignal);
 assert.equal(c.events[0].stage,'credit');assert.equal(c.current,null);
 const a=official(0,80),b=official(1,0,a[4]+300);
 assert(!resetObserved(a,post(1)));assert(!resetObserved(a,official(1,0,a[4]+2)));
 assert(resetObserved(a,b));assert(!resetObserved(b,b));
 b[1]='other';assert(!resetObserved(a,b));
});
test('First fetch silent, new post, one-hour reminder and no duplicate on restart',()=>{
 const seen={};
 const baseline=view(parseFeed(payload([post(2,{stage:'completed',quote:'Reset done'})]),nowSignal),nowSignal);
 assert.deepEqual(publicNotices(baseline,seen,nowSignal,true),[]);
 const live=view(parseFeed(payload([post(1,{quote:'Reset in 2 hours'})]),nowSignal),nowSignal);
 assert.equal(publicNotices(live,seen,nowSignal).length,1);
 assert.equal(publicNotices(live,seen,nowSignal+60000).length,0);
 assert.equal(publicNotices(live,seen,nowSignal+3600000).length,1);
 assert.equal(publicNotices(live,JSON.parse(JSON.stringify(seen)),nowSignal+3900000).length,0);
 assert.equal(publicNotices({...live,status:'stale'},{},nowSignal).length,0);
});
test('Signal transport is a bounded anonymous GET to the exact HTTPS endpoint',async()=>{
 const res=(o)=>new Response(JSON.stringify(o),{headers:{'Content-Type':'application/json'}});
 const current={...payload([]),snapshotAt:new Date().toISOString()};
 const ok=await getFeed(async(url,opts)=>{assert.equal(url,endpoint);assert.equal(opts.method,'GET');assert.equal(opts.redirect,'error');assert.equal(opts.credentials,'omit');assert.equal(opts.body,undefined);return res(current)});
 assert.equal(ok.events.length,0);
 await assert.rejects(getFeed(async()=>new Response('html')));
 await assert.rejects(getFeed(async()=>res({...current,pad:' '.repeat(1024*1024)})));
});

function accountRows(id,switched,options={}){
 return [10,12,14,15].map((pc,i)=>[
  origin+30000*i+(switched?5000:0),id,'gpt-6.3-astra',options.plan||'team',origin/1000+604800+(options.offset||0),pc,
  [120*(i+1)+(switched?2000:0),100,50,20,0],
  {user:options.user||'test-user',switched,explicit:options.explicit||false}
 ]);
}
test('Team fragments from switched sessions merge conservatively and preserve original groups',()=>{
 const base=accountRows('work',false),fragment=accountRows('personal',true);
 const rows=base.concat(fragment);
 const d=summarize({rows,meta:{updated:origin+200000}});
 assert.equal(d.accounts.length,1);
 const r=d.accounts[0][0];assert(r.inferred);
 assert.equal(r.tally.requests,8);assert.equal(r.tally.n,960);
 assert.equal(d.originalTeams.length,2);
 assert.equal(d.originalTeams.flat().reduce((s,x)=>s+x.tally.n,0),r.tally.n);
 assert.equal(fragment[0][1],'personal');
 const duplicate=summarize({rows:rows.concat([[...fragment[0]]]),meta:{}});
 assert.equal(duplicate.accounts[0][0].tally.n,960);
 assert.equal(duplicate.meta.duplicates,1);
});
test('Shared reset time alone, sparse overlap, other users, conflicting IDs and multiple anchors stay separate',()=>{
 const base=accountRows('work',false);
 for(const fragments of [
  accountRows('other',false),accountRows('other',true,{offset:1}),
  accountRows('other',true,{plan:'enterprise'}),accountRows('other',true,{user:'different'}),
  accountRows('other',true,{explicit:true}),accountRows('other',true).slice(0,2),
  accountRows('other',true).map(e=>[e[0]+300000,...e.slice(1)]),
  accountRows('other',true).map(e=>e.slice(0,7)),
  accountRows('other',true).concat(accountRows('another-team',false)),
  accountRows('other',true).concat([[origin,'other','@official','team',origin/1000+604800,10,null]])
 ]){
   const d=summarize({rows:base.concat(fragments),meta:{}});
   assert(d.accounts.length>=2);assert.equal(d.originalTeams.length,0);
 }
});
test('Account switch evidence is scoped to a session, explicit per-call id wins and no raw ids reach cache',t=>{
 const tmp=fs.mkdtempSync(path.join(process.env.QUOTA_TEST_DIR||os.tmpdir(),'quota-group-'));
 t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
 const src=path.join(tmp,'case.jsonl');
 const input=[{type:'session_meta',payload:{creator_user_id:'secret-user',creator_account_id:'secret-creator'}}];
 for(const plan of ['prolite','team','team']){
   input.push({type:'event_msg',payload:{type:'token_count',rate_limits:{
     plan_type:plan,...(input.length===3?{account_id:'secret-active'}:{}),
     primary:{used_percent:9,window_minutes:10080,resets_at:1800000000}
   }}});
 }
 fs.writeFileSync(src,input.map(e=>JSON.stringify({timestamp:new Date(origin).toISOString(),...e})).join('\n'));
 const events=require('./scan.cjs').indexFile(src).events;
 assert.equal(events.length,3);assert(!events[0][7].switched);assert(events[1][7].switched);
 assert(events[2][7].explicit);assert.notEqual(events[0][1],events[2][1]);
 assert(!JSON.stringify(events).includes('secret-'));
});
test('Unknown-only windows never redefine the active personal plan',()=>{
 const a=events(3),u=events(3).map(x=>[x[0]-86400000,x[1],x[2],'',x[4]-86400,x[5],null]);
 const d=summarize({rows:a.concat(u),meta:{}});
 assert.equal(d.accounts.length,2);
 assert.deepEqual(d.accounts.map(g=>g[0].category),['personal','unknown']);
 assert.notEqual(d.accounts[0][0].owner,d.accounts[1][0].owner);
});

const projectIndex=require('./projects.cjs'),projectMath=require('./project-math.cjs');
test('Local project association prioritizes metadata and the deepest matching root',()=>{
 const roots=projectIndex.rootIndex([['D:/Work','a'],['d:/work/tool','b'],['/home/src','c']]);
 assert.equal(roots('\\\\?\\D:\\WORK\\tool\\nested'),'b');
 assert.equal(roots('D:/Work/tooling'),'a');
 assert.equal(roots('d:/work2'),null);
 assert.equal(roots('/home/src'),'c');assert.equal(roots('/home/SRC'),null);
 const ids=Array.from({length:8},()=>crypto.randomUUID());
 const projects=[['a','/base/lib'],['a','/nested'],['b','/base/lib/plugins'],['c','/else/plugins']].map(([id,path])=>({id,path,name:id}));
 const work='/config/worktrees/';
 const cat=projectIndex.catalog('/config',projects,[
   {id:ids[0],cwd:'/nested/a'},{id:ids[1],cwd:'/base/lib/plugins/y'},
   {id:ids[2],cwd:'/base/lib/plugins',project_id:'a'},{id:ids[3],cwd:work+'001/lib'},
   {id:ids[4],cwd:work+'002/plugins'},{id:ids[5],cwd:work+'003/new-name/nested'},
   {id:ids[6],cwd:'/tmp'},{id:ids[7],cwd:'/tmp/lib'}
 ],[{root:work+'003/new-name',repo:'/base/lib/plugins',host:'local'}],[{child:ids[6],parent:ids[3]}]);
 const keys=cat.items.map(x=>x.key),get=i=>cat.lookup('rollout-'+ids[i]+'.jsonl.zst');
 assert.equal(cat.items.length,3);
 assert.deepEqual(get(0),[keys[0],false]);assert.deepEqual(get(1),[keys[1],false]);
 assert.deepEqual(get(2),get(0));assert.deepEqual(get(3),[keys[0],true]);
 assert.equal(get(4),undefined);assert.deepEqual(get(5),get(1));
 assert.deepEqual(get(6),get(3));assert.equal(get(7),undefined);
});
test('Read-only project metadata works with legacy headers and never exports thread details',t=>{
 const dir=fs.mkdtempSync(path.join(process.env.QUOTA_TEST_DIR||os.tmpdir(),'quota-catalog-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 assert.equal(projectIndex.loadCatalog(dir).status,'missing');
 const file=path.join(dir,'state_5.sqlite'),db=new (require('node:sqlite').DatabaseSync)(file);
 const id=crypto.randomUUID(),unknown=crypto.randomUUID();
 db.exec("CREATE TABLE projects(id TEXT,name TEXT);CREATE TABLE project_roots(project_id TEXT,path TEXT);CREATE TABLE threads(id TEXT,cwd TEXT,title TEXT);INSERT INTO projects VALUES('a','Widget');INSERT INTO project_roots VALUES('a','/work/Widget')");
 db.prepare('INSERT INTO threads VALUES(?,?,?)').run(id,'/work/Widget','excluded-marker');db.close();
 const before=fs.readFileSync(file),index=projectIndex.loadCatalog(dir);
 const safe=JSON.stringify(index);assert(!safe.includes(id)&&!safe.includes('excluded-marker')&&!safe.includes('/work/'));
 assert.equal(index.status,'ok');assert.deepEqual(fs.readFileSync(file),before);
 const link=index.lookup(id+'.jsonl');assert.deepEqual(link,[index.items[0].key,false]);
 const header=JSON.stringify({timestamp:'2026-05-30T00:00:00Z',type:'session_meta',payload:{cwd:'/work/Widget'}})+'\n';
 const f=path.join(dir,unknown+'.jsonl');
 fs.writeFileSync(f,header);assert.deepEqual(index.lookup(f,true),link);
 fs.writeFileSync(f+'.zst',require('node:zlib').zstdCompressSync(Buffer.from(header)));
 assert.deepEqual(index.lookup(f+'.zst',true),link);
 fs.writeFileSync(f,'{}\n'+header);assert.equal(index.lookup(f,true),undefined);
});
test('Per-project accounting shares deduplication and keeps unassigned usage separate',()=>{
 const rows=events(5),midnight=Date.parse('2026-05-01T16:00:00Z');
 rows.forEach((e,i)=>{e[0]=midnight+(i-1)*60000;e[8]=['p',i===1]});
 rows[2][2]='codex-auto-review';rows[3][8]=null;rows[4][4]=0;rows.push([...rows[0]]);
 const catalog={status:'ok',items:[{key:'p',name:'Active'},{key:'q',name:'Empty'}]};
 const data=summarize({rows,meta:{},projectIndex:catalog});
 assert.equal(data.meta.duplicates,1);assert.equal(data.projects.attributed,360);
 assert.equal(data.projects.excluded,120);assert.equal(data.meta.unplaced,1);
 const view=projectMath.build(data.projects,'2026-05-02');
 assert.equal(view.list[0].today,240);assert.equal(view.list[0].past,120);
 assert.equal(view.all.total,360);assert.equal(view.list[1].total,0);assert.equal(view.all.peak,'2026-05-02');
 assert.equal(projectMath.build(data.projects,'2026-05-02',false).all.total,240);
 assert.equal(projectMath.build(data.projects,'2026-05-01').all.total,120);
});
test('Heatmap uses Monday weeks, active-day buckets, leap days and no future cells',()=>{
 const days={'2024-02-27':20,'2024-02-28':40,'2024-02-29':60,'2024-03-01':80};
 const cal=projectMath.calendar(days,'2025-01-16','2024');
 assert.equal(cal.cells.filter(x=>x.valid).length,366);
 assert.deepEqual(cal.cells.filter(x=>x.value).map(x=>x.level),[1,2,3,4]);
 assert.equal(cal.keys[0],'2024-03-01');assert.equal(cal.total,200);
 const partial=projectMath.calendar(days,'2024-02-29','2024');
 assert.equal(partial.total,120);assert.equal(partial.stop,'2024-02-29');
 for(const [range,n] of [['half',182],['year',365]]){
   const grid=projectMath.calendar({},'2025-01-01',range);
   assert.equal(grid.cells.filter(x=>x.valid).length,n);
   assert.equal(new Date(grid.cells[0].date).getUTCDay(),1);
   assert(grid.cells.every(x=>x.level===0));
 }
});

test('Standard API price at 272k includes cached input and 5.6 Terra',()=>{
 assert(Math.abs(cost('gpt-5.6-terra',[0,100000,20000,10000]).usd-.284)<1e-12);
 const a=cost('gpt-6.3-astra',[0,272000,270000,1000]);
 const b=cost('gpt-6.3-astra',[0,272001,270001,1000]);
 assert.equal(a.long,0);assert.equal(b.long,1);
 assert(Math.abs(a.usd-.164)<1e-12);assert(Math.abs(b.usd-.3080008)<1e-12);
 assert.equal(cost('constructor',[0,2,1,4]).unknown,6);
});
test('Project API estimates price every request before grouping days and models',()=>{
 const today='2026-12-20',base=Date.parse(today+'T00:00:00+08:00');
 const rows=events(7);
 const models=['gpt-6.2-sol','gpt-6.2-sol','gpt-6.3-astra','gpt-6.3-astra','unpriced','codex-auto-review','gpt-5.6-terra'];
 rows.forEach((e,i)=>{
   e[0]=base+(i-2)*60000;e[2]=models[i];e[8]=[i===6?'b':'a',i===3];
   e[6]=[500000*(i+1),200000,100000,1000,500];
 });
 rows[3][6][1]=300000;rows[2][4]=0;
 rows.push([...rows[0]]);
 const projectIndex={status:'ok',items:[{key:'a',name:'A'},{key:'b',name:'B'}]};
 const d=summarize({rows,meta:{},projectIndex});
 const {list:[a,b],all}=projectMath.build(d.projects,today);
 const close=(x,y)=>assert(Math.abs(x-y)<1e-9,x+' vs '+y);
 close(a.price.past.usd,.44);close(a.price.today.usd,.88+3.34);
 close(b.price.total.usd,.232);close(all.price.total.usd,4.892);
 close(all.price.days[today].usd,.88+3.34+.232);
 const compare=projectMath.compareModels(a.price,'',today);
 close(compare.rows.find(m=>m.model==='gpt-6.3-astra').usd,4.22);
 const daily=projectMath.compareModels(a.price,today,today,true);
 assert.equal(daily.rows.length,2);assert.equal(daily.rows[0].model,'gpt-6.3-astra');
 const top=daily.rows[0];assert.equal(top.requests,2);
 assert.deepEqual([top.i,top.c,top.o],[300000,200000,2000]);
 close(top.share,502000/703000);close(top.costShare,1);assert.equal(daily.rows[1].costShare,null);
 assert.equal(projectMath.compareModels(a.price,'2027-01-01','2027-01-02').rows.length,0);
 assert.equal(a.price.total.unknown,201000);assert.equal(a.total,a.price.total.n);
 assert.equal(projectMath.compareModels(all.price,'',today).rows.length,4);assert.equal(d.meta.duplicates,1);
 assert.equal(d.projects.items[0].pricing.length,4);
 const strict=projectMath.build(d.projects,today,false);
 assert.equal(projectMath.compareModels(strict.list[0].price,today,today).rows[0].requests,1);
 close(strict.list[0].price.today.usd,.88);close(strict.all.price.total.usd,1.552);
 assert.equal(strict.all.total,all.total-301000);
 assert.equal(projectMath.build(d.projects,'2026-12-19').all.price.total.n,402000);
 const old=projectMath.build({items:[{days:{[today]:100},guessDays:{},inferred:0}]},today);
 assert.equal(old.all.price.total.unknown,100);
});
test('Reverse view counts one model per project, with scope-sensitive totals and shares',()=>{
 const today='2026-12-28',yesterday='2026-12-27';
 const entry=(model,day,n,usd,inferred=false)=>({model,day,n,i:n-1,c:0,o:1,usd,unknown:0,inferred,requests:1});
 const cat={items:[
  {key:'red',name:'Shared',days:{[today]:990,[yesterday]:10},pricing:[entry('m',today,90,.1),entry('other',today,900,55),entry('m',yesterday,10,.1)]},
  {key:'blue',name:'Shared',days:{[today]:10,[yesterday]:90},pricing:[entry('m',today,10,.8,true),entry('m',yesterday,90,.2)]},
  {key:'blank',name:'Empty',days:{[today]:77},pricing:[entry('other',today,77,15)]}
 ]};
 const view=projectMath.build(cat,today,true,'m');
 assert.deepEqual([view.all.total,view.all.past,view.all.today,view.all.guessed],[200,100,100,10]);
 assert.equal(view.list[2].total,0);
 const cumulative=projectMath.compareProjects(view,'',today);
 assert.equal(cumulative.rows.length,2);
 assert.deepEqual(cumulative.rows.map(r=>r.share),[.5,.5]);
 const day=projectMath.compareProjects(view,today,today);
 assert.deepEqual(day.rows.map(r=>[r.key,r.n,r.share]),[['red',90,.9],['blue',10,.1]]);
 assert.equal(day.rows[0].requests,1);assert.equal(day.total.usd,.9);
 assert.equal(projectMath.compareProjects(view,today,today,true).rows[0].key,'blue');
 assert.equal(projectMath.compareProjects(view,'',yesterday).rows[0].share,.9);
 assert.equal(projectMath.compareProjects(view,'2027-01-01','2027-01-02').rows.length,0);
 const strict=projectMath.build(cat,today,false,'m');
 assert.equal(strict.all.total,190);
 assert.equal(projectMath.compareProjects(strict,today,today).rows[0].share,1);
 assert.equal(projectMath.build(cat,today,true,'missing').all.total,0);
 assert.equal(projectMath.build(cat,today,true,'unknown').all.total,0);
 assert.equal(projectMath.build(cat,today).all.total,1177);
});
test('Legacy counts never leak into a selected model and remain unpriced',()=>{
 const day='2026-12-28',cat={items:[{key:'a',name:'Legacy',days:{[day]:100},guessDays:{[day]:30}}]};
 assert.equal(projectMath.build(cat,day,true,'priced').all.total,0);
 const legacy=projectMath.build(cat,day,false,'unknown');
 const d=projectMath.compareProjects(legacy,'',day);
 assert.equal(d.total.n,70);assert.equal(d.total.unknown,70);
 assert.equal(d.rows[0].costShare,null);assert.equal(d.rows[0].share,1);
});
test('Today’s weekly share isolates the selected account, reset bucket and Beijing date',()=>{
 const midnight=Date.parse('2026-12-28T00:00:00+08:00'),now=midnight+4*3600000;
 const end=midnight/1000+6*86400;
 const live=events(6).map((e,i)=>{
   e[0]=midnight+(i-1)*60000;e[4]=end;e[8]=[i===5?'b':'a',i===3];
   if(i===2)e[2]='gpt-6.2-sol';
   return e;
 });
 const other=events(3).map((e,i)=>{e[0]=midnight+i*60000;e[4]=end;e[1]='second';e[8]=['a',false];return e});
 const old=[midnight,'test','gpt-6.3-astra','pro',end-86400,99,[12345,30,0,1],null,['a',false]];
 const review=[now-5000,'test','codex-auto-review','pro',end,5,[12346,60,0,1],null,['a',false]];
 const unlinked=[now-4000,'test','gpt-6.3-astra','pro',0,null,[12347,50,0,1],null,['a',false]];
 const result=summarize({rows:[...live,...other,old,review,unlinked,[...live[3]]],meta:{updated:now},
   projectIndex:{status:'ok',items:[{key:'a',name:'Sample'},{key:'b',name:'Second'}]}});
 const current=result.accounts.find(a=>a.length===2)[0];
 const all=projectMath.weekUsage(current,now);
 assert.equal(current.est.n,12000);assert.equal(all.full,12000);
 assert.deepEqual(all.read('a'),{n:480,pc:4});assert.equal(all.read('all').pc,5);
 assert.equal(all.read('all','gpt-6.2-sol').pc,1);
 assert.equal(projectMath.weekUsage(current,now,false).read('a').pc,3);
 assert.equal(projectMath.weekUsage(current,now,true,'gpt-6.2-sol').read('a').pc,1);
 assert.equal(all.read('other').pc,0);
 assert.equal(projectMath.weekUsage(current,now+86400000).read('a').pc,null);
 assert.equal(projectMath.weekUsage({...current,closed:true},now).read('a').pc,null);
 assert.equal(projectMath.weekUsage({...current,est:null},now).read('a').pc,null);
 assert.equal(projectMath.weekUsage(undefined,now).read('a').pc,null);
 assert.equal(projectMath.weekUsage({...current,projectToday:undefined},now).read('a').pc,null);
 assert.equal(projectMath.weekUsage(current,current.end).read('all').pc,null);
 assert.equal(result.projects.attributed,6*120+3*120+31+51);
});
test('Bounded local scan keeps split and final usage records, without retaining unrelated lines',t=>{
 const tmp=fs.mkdtempSync(path.join(process.env.QUOTA_TEST_DIR||os.tmpdir(),'quota-blocks-'));
 t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
 const {indexFile}=require('./scan.cjs'),z=require('node:zlib');
 const file=path.join(tmp,'meter.jsonl'),timestamp='2026-12-28T08:00:00Z';
 const json=(type,payload)=>JSON.stringify({timestamp,type,payload});
 const meta=json('session_meta',{creator_account_id:'demo'});
 const model=json('turn_context',{model:'gpt-6.2-sol'});
 const use=json('event_msg',{type:'token_count',info:{last_token_usage:{input_tokens:100,cached_input_tokens:10,output_tokens:2,total_tokens:102},total_token_usage:{total_tokens:102}}});
 const size=256*1024;
 for(const start of [1,25,184,185,233]){
   const filler='.'.repeat(size-start-meta.length-model.length-3);
   const text=[meta,model,filler,use,'x'.repeat(size*3+30),use.replace('"total_token_usage":{"total_tokens":102','"total_token_usage":{"total_tokens":204')].join('\n');
   fs.writeFileSync(file,text);
   const result=indexFile(file);
   assert.equal(result.errors,0);assert.equal(result.events.length,2);
   assert.equal(result.events[0][2],'gpt-6.2-sol');assert.equal(result.events[1][6][0],204);
   fs.writeFileSync(file+'.zst',z.zstdCompressSync(Buffer.from(text)));
   assert.deepEqual(indexFile(file+'.zst'),result);
 }
 fs.writeFileSync(file,[meta,model,use,'{"type":"event_msg","payload":{"type":"token_count"'].join('\n'));
 assert.equal(indexFile(file).errors,1);
});
test('Streaming project counts preserve duplicate handling and do not mutate shared events',()=>{
 const rows=events(6).map(e=>{e[8]=['p',false];return Object.freeze(e)});
 const data={rows:[...rows,rows[1]],meta:{updated:Date.parse('2026-12-28T05:00:00Z')},projectIndex:{status:'ok',items:[{key:'p',name:'P'}]}};
 const one=summarize(data),two=summarize(data);
 assert.equal(one.meta.duplicates,1);assert.equal(one.projects.attributed,720);
 assert.deepEqual(two,one);assert.equal(rows[1][6][0],240);
});
test('Dashboard charts and desktop controls do not depend on inline style attributes',()=>{
 const html=require('./template.cjs')();
 const pages=[['dashboard',html],...['calendar.js','signals-ui.js','float.html'].map(name=>[name,fs.readFileSync(path.join(__dirname,name),'utf8')])];
 for(const [name,src] of pages){
   const inline=src.match(/\bstyle\s*=\s*["']|\.setAttribute\(\s*["']style["']|\.style\.cssText\s*=/g);
   assert.equal(inline?.length||0,0,name+': use stylesheet classes or individual DOM style properties under the desktop CSP');
 }
});
test('A plain tomorrow announcement stays a quote, independent of forecast evidence',()=>{
 const p=post(10,{quote:'@example We will reset again tomorrow',textType:'relayed-quote'});
 const raw={...payload([p]),forecast:{level:'medium',evidenceIds:['x:200000009']}};
 const f=parseFeed(raw,nowSignal),v=view(f,nowSignal);
 assert.equal(f.current,null);
 assert.equal(v.active,null);
 assert.equal(v.statement?.id,p.id);
 assert.equal(v.statement?.text,'明天重置');
 assert.equal(v.events[0].target,undefined);
 assert.equal(v.events[0].when,undefined);
 assert.deepEqual(v.statement,view(JSON.parse(JSON.stringify(f)),nowSignal).statement);
 const seen={};
 const messages=publicNotices(v,seen,nowSignal);
 assert.equal(messages.length,1);assert.match(messages[0],/明天重置/);
 assert.deepEqual(publicNotices(v,seen,nowSignal+3600000),[]);
 // A third party forecast must not turn this statement into a time or reminder.
 raw.current={nextResetAt:new Date(nowSignal+3600000).toISOString()};
 raw.forecast.evidenceIds=[p.id];
 const projected=view(parseFeed(raw,nowSignal),nowSignal);
 assert.equal(projected.active,null);assert.equal(projected.events[0].target,undefined);
 assert.equal(projected.statement?.text,'明天重置');
 assert.equal(publicNotices(projected,{},nowSignal,true).length,0);
});
test('Wording-only notices expire, suppress stale snapshots and yield to later updates',()=>{
 const p=post(11,{quote:"We'll reset tomorrow!"});
 const f=parseFeed(payload([p]),nowSignal);
 assert.equal(view(f,nowSignal).statement?.text,'明天重置');
 for(const status of ['offline','loading','disabled','stale'])assert.equal(view(f,nowSignal,status).statement,null);
 assert.equal(view({...f,stale:true},nowSignal).statement,null);
 assert.equal(view(f,nowSignal+16*60000).statement,null);
 const later=nowSignal+86400000;
 assert.equal(view({...f,snapshot:later},later).statement,null);
 for(const stage of ['cancelled','completed','delayed','expired']){
   const newer=post(12,{stage,quote:'Update',publishedAt:new Date(nowSignal).toISOString()});
   assert.equal(view(parseFeed(payload([p,newer]),nowSignal),nowSignal).statement,null);
 }
 const next=post(13,{quote:'Reset in 2 hours',publishedAt:new Date(nowSignal).toISOString()});
 const updated=view(parseFeed(payload([p,next]),nowSignal),nowSignal);
 assert.equal(updated.statement,null);assert.equal(updated.active.id,next.id);
 const note={...next,stage:'note',quote:'Unrelated news'};
 assert.equal(view(parseFeed(payload([p,note]),nowSignal),nowSignal).statement?.id,p.id);
});
test('Do not misquote uncertainty, questions, summaries, cards or precise instructions',()=>{
 for(const extra of [
   {quote:'We will reset again tomorrow?'},{quote:'Maybe we will reset tomorrow'},
   {quote:'We will not reset tomorrow'},{quote:'No reset tomorrow'},
   {quote:'We will reset tomorrow if possible'},{quote:'We will reset tomorrow at 4pm PST'},
   {quote:'We will reset tomorrow',stage:'hint'},{quote:'We will reset tomorrow',stage:'credit'},
   {quote:'We will reset tomorrow',textType:'public-summary'},
   {quote:'Banked reset tomorrow'},{quote:'See you tomorrow for good news'}
 ]){
   const v=view(parseFeed(payload([post(14,extra)]),nowSignal),nowSignal);
   assert.equal(v.statement,null,JSON.stringify(extra));
 }
 const timed=view(parseFeed(payload([post(15)]),nowSignal),nowSignal);
 assert.equal(timed.active.target,Date.parse('2026-12-28T00:00Z'));
 assert.equal(timed.statement,null);
});
test('Widget shows a quote without carrying over an old predicted hour or personal date',()=>{
 const {signalCell}=require('./signals.cjs');
 const p=post(18,{quote:'Tomorrow, we will reset again.'});
 const f=parseFeed(payload([p]),nowSignal);
 const old=JSON.parse(JSON.stringify(f));
 old.current=p.id;
 Object.assign(old.events[0],{target:nowSignal+3600000,when:'预计'});
 const state=view(old,nowSignal);
 assert.equal(state.active,null);
 assert.equal(state.events[0].target,undefined);
 assert.deepEqual(signalCell(state,nowSignal),['Tibo · 原话','明天重置']);
 assert.deepEqual(signalCell(view(f,nowSignal,'offline'),nowSignal),['Tibo · 临时预告','暂不可用']);
 assert.equal(signalCell(view(null,nowSignal,'disabled'),nowSignal),null);
 const precise=view(parseFeed(payload([post(20)]),nowSignal),nowSignal);
 assert.deepEqual(signalCell(precise,nowSignal),['Tibo · 最晚','12/28 08:00']);
 const hint=view(parseFeed(payload([post(21,{stage:'hint',quote:'Reset tomorrow?'})]),nowSignal),nowSignal);
 assert.deepEqual(signalCell(hint,nowSignal),['Tibo · 临时预告','暂无明确时间']);
});
test('Rolling unused official snapshots become one window and bind to its first use',()=>{
 const until=origin/1000+604800;
 const prev=official(-1,26,until-86400);
 const zero=at=>official(at,0,until+at*60);
 const points=Array.from({length:56},(_,i)=>zero(i*2));
 const pending=summarize({rows:[prev,...points],meta:{updated:origin+110*60000}});
 const [zeroPeriod,previous]=pending.accounts[0];
 assert.equal(pending.accounts[0].length,2);
 assert.equal(zeroPeriod.pc,0);assert.equal(zeroPeriod.tally.n,0);
 assert.equal(zeroPeriod.start,origin);assert.equal(zeroPeriod.end,points.at(-1)[4]*1000);
 assert.equal(zeroPeriod.rollingZero.count,56);assert.equal(zeroPeriod.rollingZero.pending,true);
 assert.equal(previous.left,74);assert(previous.nearEnd);
 const base=until+111*60;
 const local=events(6).map((e,i)=>{e[0]=origin+(111+i)*60000+8000;e[4]=i===0?base-8:base;e[8]=['p',false];return e});
 const records=[prev,...points,...local,official(117,5,base)].map(Object.freeze);
 const v=summarize({rows:records,meta:{updated:origin+118*60000},projectIndex:{status:'ok',items:[{key:'p',name:'Demo'}]}});
 const current=v.accounts[0][0];
 assert.equal(v.accounts[0].length,2);
 assert.equal(current.start,origin);assert.equal(current.end,base*1000);
 assert.equal(current.id,String(base*1000));assert.equal(current.pc,5);
 assert.equal(current.rollingZero.pending,false);assert.equal(current.rollingZero.last,points.at(-1)[0]);
 assert.equal(current.span,4);assert.equal(current.est.n,12000);
 assert.equal(v.projects.attributed,720);assert.equal(current.tally.n,720);
 assert.equal(current.projectToday.parts[0].n,720);
 assert.equal(current.curve.filter(x=>x.live).length,57);
 assert.equal(records[1][4],until);
});
test('Idle merge never crosses accounts, plans, genuine usage or a fixed reset boundary',()=>{
 const end=origin/1000+604800;
 const z=(m,account='test',plan='pro')=>[origin+m*60000,account,'@official',plan,end+60*m,0,null];
 const counts=rows=>summarize({rows,meta:{updated:origin+80*60000}}).accounts.map(list=>list.length).sort();
 assert.deepEqual(counts([z(0),z(1,'second'),z(5),z(6,'second')]),[1,1]);
 assert.deepEqual(counts([z(0),z(4),z(10,'test','prolite'),z(14,'test','prolite')]),[2]);
 assert.deepEqual(counts([z(0),z(4),official(6,5,end+240),z(10),z(14)]),[2]);
 assert.deepEqual(counts([z(0),z(4),z(40),z(44)]),[2]);
 assert.deepEqual(counts([official(0,0,end-10000),official(4,0,end-8000)]),[2]);
 const paid=z(5);paid[2]='gpt-6.3-astra';paid[6]=[120,100,50,20,0];
 const data=summarize({rows:[z(0),z(3),paid,z(11),z(16)],meta:{updated:origin+20*60000}});
 assert.equal(data.accounts[0].length,2);assert.equal(data.accounts[0][1].tally.n,120);
 const genuine=summarize({rows:[official(-1,99,end-1800),z(0)],meta:{updated:origin}});
 assert.equal(genuine.accounts[0].length,2);assert.equal(genuine.accounts[0][0].pc,0);
});
test('Mac-only staging verifies both DMGs and keeps both Windows channels byte-identical',t=>{
 const {checkMacOnly}=require('./check-mac-only.cjs');
 const {version}=require('./package.json');
 const dir=fs.mkdtempSync(path.join(process.env.QUOTA_TEST_PARENT||os.tmpdir(),'quota-mac-stage-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const {privateKey,publicKey}=crypto.generateKeyPairSync('ed25519');
 const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
 const file=name=>path.join(dir,name);
 const put=(name,buf)=>fs.writeFileSync(file(name),buf);
 function sign(target,v,buf){
   const payload=JSON.stringify({product:'CodexQuota-'+target.key,version:v,bytes:buf.length,sha256:sha(buf)});
   return Buffer.from(JSON.stringify({payload,signature:crypto.sign(null,Buffer.from(payload),privateKey).toString('base64')}));
 }
 const previous='2.1.0',exe=Buffer.from('prior Windows installer');
 const winManifest=sign(win,previous,exe),bridge=sign(win,'1.4.0',Buffer.from('legacy installer'));
 const assets=Object.entries({'update-win-x64.json':winManifest,'update.json':bridge,[filename(previous,win)]:exe})
   .map(([name,data])=>({name,state:'uploaded',size:data.length,digest:'sha256:'+sha(data)}));
 const latest={tag_name:'v'+previous,draft:false,prerelease:false,assets};
 const verify=()=>checkMacOnly({dir,key:publicKey,bridgeKey:publicKey,release:()=>latest});
 put('update-win-x64.json',winManifest);put('update.json',bridge);
 for(const arch of ['arm64','x64']){
   const target=channelFor('darwin',arch),image=Buffer.from('DMG '+arch);
   put(filename(version,target),image);put('update-'+target.key+'.json',sign(target,version,image));
 }
 assert.equal(verify(),previous);
 assert.deepEqual(fs.readFileSync(file('update-win-x64.json')),winManifest);
 assert.deepEqual(fs.readFileSync(file('update.json')),bridge);
 put(filename(version,win),exe);
 assert.throws(verify,/Expected two DMGs/);
 fs.unlinkSync(file(filename(version,win)));
 put('update-win-x64.json',sign(win,version,exe));
 assert.throws(verify,/Unexpected published asset/);
 put('update-win-x64.json',winManifest);
 put('update.json',Buffer.concat([bridge,Buffer.from('\n')]));
 assert.throws(verify,/Unexpected published asset/);
 put('update.json',bridge);
 const oldSize=assets[2].size;assets[2].size++;
 assert.throws(verify,/Unexpected published asset/);
 assets[2].size=oldSize;
 latest.tag_name='v'+version;
 assert.throws(verify,/newer release/);
 latest.tag_name='v'+previous;
 put(filename(version,channelFor('darwin','arm64')),Buffer.from('invalid'));
 assert.throws(verify,/Invalid signed DMG/);
});

test('Completing a Windows release checks both DMGs before switching Mac channels',t=>{
 const {complete}=require('./complete-mac.cjs');
 const {version}=require('./package.json');
 const {privateKey,publicKey}=crypto.generateKeyPairSync('ed25519');
 const tmp=fs.mkdtempSync(path.join(process.env.QUOTA_TEST_PARENT||os.tmpdir(),'quota-publish-'));
 t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
 const sha='9'.repeat(40);
 const hash=buf=>crypto.createHash('sha256').update(buf).digest('hex');
 const pointer=ch=>'update-'+ch.key+'.json';
 function manifest(ch,v,buf){
   const payload=JSON.stringify({product:'CodexQuota-'+ch.key,version:v,sha256:hash(buf),bytes:buf.length});
   return Buffer.from(JSON.stringify({payload,signature:crypto.sign(null,Buffer.from(payload),privateKey).toString('base64')}));
 }
 const exe=Buffer.from('existing Windows installer');
 const original={
   [filename(version,win)]:exe,[pointer(win)]:manifest(win,version,exe),
   'update.json':Buffer.from('legacy bridge'),
   'SHA256SUMS.txt':Buffer.from(hash(exe)+'  '+filename(version,win)+'\n')
 };
 for(const arch of ['arm64','x64']){
   const c=channelFor('darwin',arch),buf=Buffer.from('Mac '+arch);
   original[pointer(c)]=manifest(c,'1.0.0',buf);
   fs.writeFileSync(path.join(tmp,filename(version,c)),buf);
   fs.writeFileSync(path.join(tmp,pointer(c)),manifest(c,version,buf));
 }
 function simulate(fault){
   const files={...original},calls=[];
   const run=(command,action,tag,...args)=>{
     if(command==='api'){
       return JSON.stringify({id:10,tag_name:'v'+version,target_commitish:fault==='stale'?'a'.repeat(40):sha,
         assets:Object.entries(files).map(([name,buf],id)=>({name,id,state:'uploaded',size:buf.length,
           digest:fault==='corrupt'&&name.endsWith('x64.dmg')?'sha256:bad':'sha256:'+hash(buf)}))});
     }
     assert.equal(command,'release');assert.equal(tag,'v'+version);
     if(action==='download'){
       for(const [name,buf] of Object.entries(original))fs.writeFileSync(path.join(args[1],name),buf);
     }else if(action==='upload'){
       for(const file of args.filter(v=>v!=='--clobber')){
         const name=path.basename(file);
         assert(!name.includes('win-x64')&&name!=='update.json');
         assert.equal(args.includes('--clobber'),!name.endsWith('.dmg'));
         calls.push(name);files[name]=fs.readFileSync(file);
         if(fault==='interrupted'&&calls.length===3)throw Error('upload failed');
       }
     }else{assert.equal(action,'edit');calls.push('published')}
   };
   const publish=()=>complete({dir:tmp,sha,repo:'test',run,key:publicKey});
   if(fault){
     assert.throws(publish,fault==='stale'?/source changed/:fault==='corrupt'?/invalid asset/:/upload failed/);
     for(const name in original)assert.deepEqual(files[name],original[name]);
     assert(!calls.includes('published'));
   }else{
     publish();
     assert.equal(calls.at(-1),'published');
     assert.equal(files['SHA256SUMS.txt'].toString().trim().split('\n').length,3);
     for(const arch of ['arm64','x64']){
       const c=channelFor('darwin',arch);
       assert.equal(verifyManifest(files[pointer(c)].toString(),publicKey,c).version,version);
     }
   }
 }
 for(const fault of ['stale','corrupt','interrupted',null])simulate(fault);
});

test('Interleaved rolling 0% forecasts do not turn the same active window into extra resets',()=>{
 const end=origin/1000+604800,old=end-86400;
 const fixed=end+10*60;
 const z=m=>official(m,0,end+60*m);
 const local=(m,pc,reset,id)=>[origin+m*60000,'test','gpt-6.3-astra','pro',reset,pc,[id*120,100,50,20,0]];
 const rows=[official(0,86,old),z(1),official(2,86,old),official(3,86,old),
   z(4),local(4.1,86,old,1),official(5,86,old),official(6,86,old),
   z(7),official(8,86,old),z(9),local(9.9,86,old,2),
   local(10,0,fixed,3),official(12,0,fixed),official(24,1,fixed),official(35,4,fixed)];
 const original=JSON.stringify(rows);
 const v=summarize({rows,meta:{updated:origin+36*60000}});
 assert.equal(v.accounts[0].length,2);
 const [current,prior]=v.accounts[0];
 assert.equal(current.start,origin+600000);assert.equal(current.pc,4);assert.equal(current.end,fixed*1000);
 assert.equal(current.tally.n,120);assert.equal(prior.tally.n,240);assert.equal(prior.pc,86);
 assert.equal(current.tally.requests+prior.tally.requests,3);
 assert.equal(JSON.stringify(rows),original);
});
test('A tentative reset needs matching evidence on both sides to be dismissed',()=>{
 const end=origin/1000+604800,prev=official(0,86,end-86400);
 const zero=official(1,0,end+60),same=official(2,86,end-86400);
 const count=rows=>summarize({rows,meta:{updated:origin+1200000}}).accounts.flat().length;
 assert.equal(count([prev,zero,same]),1);
 assert.equal(count([prev,zero]),2);
 assert.equal(count([zero,same]),2);
 assert.equal(count([prev,zero,official(18,86,same[4])]),2);
 assert.equal(count([prev,zero,official(2,0,same[4])]),2);
 assert.equal(count([prev,official(1,0,end-1800),same]),2);
 const other=same.slice();other[3]='prolite';assert.equal(count([prev,zero,other]),2);
 const paid=zero.slice();paid[2]='gpt-6.3-astra';paid[6]=[120,100,50,20,0];
 assert.equal(count([prev,paid,same]),2);
 assert.equal(count([prev,zero,official(3,1,end+60),same]),2);
});
test('Project picker ranks seven Beijing calendar days including today without reordering the source',()=>{
 const projects=[
   {key:'older',days:{'2026-12-23':900,'2026-12-24':1},last:'2026-12-24',total:901},
   {key:'today',days:{'2026-12-30':7},last:'2026-12-30',total:7},
   {key:'week',days:{'2026-12-24':9,'2026-12-31':50},last:'2026-12-24',total:9}
 ];
 const keys=mode=>projectMath.pickerOrder(projects,'2026-12-30',mode).map(p=>p.key);
 assert.deepEqual(keys('7'),['week','today','older']);
 assert.deepEqual(keys('30'),['older','week','today']);
 assert.equal(keys('1')[0],'today');assert.equal(keys('last')[0],'today');
 assert.deepEqual(keys('default'),['older','today','week']);
 assert.deepEqual(projects.map(p=>p.key),keys('default'));
});

const usageView=require('./usage-view.cjs');
const projectCalendar=require('./project-calendar.cjs');
test('Project summary distinguishes exact cache reads, writes, zeroes and unknown counters',()=>{
 const pc=projectCalendar;
 const measured={n:120,i:50,c:50,o:20,requests:1,cacheWrite:0};
 assert.equal(pc.totals([measured]).cacheWrite,0);
 assert.equal(pc.totals([{...measured,cacheWrite:23}]).cacheWrite,23);
 assert.equal(pc.totals([measured,{...measured,cacheWrite:undefined}]).cacheWrite,null);
 assert.equal(pc.totals([{...measured,cacheReadMissing:true}]).cache,null);
 assert.equal(pc.totals([{...measured,n:20,i:0,c:0}]).cache,null);
 assert.equal(pc.totals([{...measured,n:70,c:0}]).cache,0);
 const none=pc.totals([]);for(const key of ['n','i','o','requests','cache','c','cacheWrite'])assert.equal(none[key],null);
 assert.equal(pc.totals([{n:5000}]).cache,null);
 assert.equal(pc.totals([{n:5000}]).requests,null);
});
test('Project header abbreviations never round-trip into the precise hover text',()=>{
 const pc=projectCalendar;
 for(const [raw,short,exact] of [[981691,'982K','981,691'],[8281536,'8.28M','8,281,536'],[5468123456,'54.68亿','5,468,123,456']]){
   assert.equal(pc.compact(raw),short);assert.equal(pc.exact('n',raw),exact);
 }
 assert.equal(pc.percentage(98.67060078664502),'98.67%');
 assert.equal(pc.exact('cache',98.67060078664502),'98.6706%');
 assert.equal(pc.percentage(100),'100.00%');assert.equal(pc.percentage(0,true),'0.0000%');
 assert.equal(pc.percentage(null),'—');
});
test('One calendar uses weighted totals, preserves near-100% differences and excludes unavailable days',()=>{
 const dates=['2026-12-01','2026-12-02','2026-12-03','2026-12-04'];
 const parts=dates.map((day,i)=>({day,time:day,key:'project',name:'Demo',model:'m',i:4-i,c:99996+i,n:100000,o:0,requests:10-i,cacheWrite:i}));
 parts.push({day:'2026-12-05',time:'2026-12-05',n:10,c:0,i:10,o:0,requests:1,cacheWrite:0});
 const calendar=projectCalendar.project({from:dates[0],to:'2026-12-06',parts,unit:'day'});
 assert.equal(calendar.view.total.cache,100*(99996+99997+99998+99999)/400010);
 assert.equal(calendar.view.total.cacheWrite,6);
 assert.equal(calendar.selected(dates[2]).total.requests,8);
 assert.equal(calendar.selected('2026-12-06').total.cache,null);
 assert.equal(calendar.metrics.cache.keys[0],dates[3]);assert.equal(calendar.metrics.requests.keys[0],dates[0]);
 assert.equal(calendar.metrics.cache.level(null),0);
 assert.equal(calendar.metrics.cache.level(0),1);
 assert.equal(calendar.metrics.cache.level(99.999),4);
 assert(new Set(dates.map(date=>calendar.metrics.cache.level(calendar.days.get(date).cache))).size>=3);
});
test('Project dates use a single Beijing range including leap years and custom bounds',()=>{
 const p=projectCalendar,now='2026-12-30';
 assert.equal(p.range('half',now).days,182);assert.equal(p.range('year',now).days,365);
 assert.equal(p.range('2024',now).days,366);assert.equal(p.range('2026',now).stop,now);
 assert.equal(p.range('custom',now,null,{from:'2026-12-03',to:'2026-12-05'}).days,3);
 assert.equal(p.range('custom',now,null,{from:'2026-12-04',to:'2026-12-03'}),null);
});
test('Cache writes do not change quota cost, deduplication, project attribution or total Token',()=>{
 const updated=Date.parse('2026-12-30T03:00:00Z'),t=updated-500;
 const event=(time,total,write,model='m')=>[time,'owner',model,'pro',Math.floor(updated/1000)+1000,5,[total,100,50,20,0],{cacheWrite:write},['p',false]];
 const rows=[event(t,120,16),event(t,120,50),event(t+1,240,0),event(t+2,360,9,'codex-auto-review')];
 const data=summarize({rows,meta:{updated},projectIndex:{status:'ok',items:[{key:'p',name:'Demo'}]}});
 assert.equal(data.meta.duplicates,1);assert.equal(data.projects.attributed,240);
 const group=data.projects.items[0].pricing[0];assert.equal(group.cacheWrite,16);assert.equal(group.c,100);
 assert.equal(data.accounts[0][0].tally.n,240);
});
test('A rolling slot crossing Beijing midnight is attributed to the real days in both snapshot formats',()=>{
 const t=Date.parse('2026-12-29T16:00:00Z'),updated=Date.parse('2026-12-30T04:25:00Z');
 const rows=[-1,1].map((n,i)=>[t+n,'owner','m','pro',Math.floor(updated/1000)+1000,5,[100+i,100,50,20,0],{cacheWrite:i},['p',false]]);
 const b=summarize({rows,meta:{updated},projectIndex:{status:'ok',items:[{key:'p',name:'Demo'}]}});
 const today='2026-12-30',summary=projectMath.build(b.projects,today);
 const view=scope=>usageView.analyze(summary,b.projects,usageView.range(scope,today),{updated});
 const calendar=projectCalendar.project(view('24h'));
 assert.equal(calendar.count,2);assert.equal(calendar.selected('2026-12-29').total.n,120);
 assert.equal(calendar.selected(today).total.cacheWrite,1);
 assert.equal(calendar.view.total.n,240);
 const old=view('24h'),part=old.parts[0];
 const combined={...part,n:240,i:100,c:100,o:40,requests:2,until:old.parts.at(-1).until};
 delete combined.day;delete combined.cacheWrite;
 const legacy=projectCalendar.project({...old,parts:[combined]},view('today'));
 assert.equal(legacy.selected(today).total.n,120);assert.equal(legacy.selected('2026-12-29').total.n,120);
});
test('Per-event cache write metadata is optional and stays outside the duplicate fingerprint',t=>{
 const dir=fs.mkdtempSync(path.join(process.env.QUOTA_TEST_PARENT||os.tmpdir(),'usage-writes-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const input=path.join(dir,'query.jsonl'),meta={input_tokens:100,cached_input_tokens:20,output_tokens:15,total_tokens:115};
 const lines=[0,15,undefined].map((write,i)=>JSON.stringify({type:'event_msg',timestamp:'2026-01-01T00:00:00Z',payload:{type:'token_count',info:{last_token_usage:{...meta,cache_write_input_tokens:write},total_token_usage:{total_tokens:(i+1)*115}}}}));
 fs.writeFileSync(input,lines.join('\n'));
 const events=require('./scan.cjs').indexFile(input).events;
 assert.deepEqual(events.map(e=>e[7].cacheWrite),[0,15,undefined]);
 assert(events.every(e=>e[6].length===5));
});
test('Rolling 24h and Beijing today bucket each deduplicated call once with request-level prices',()=>{
 const updated=Date.parse('2026-12-30T04:35:17.500Z'),midnight=Date.parse('2026-12-29T16:00Z'),since=updated-86400000;
 const usage=(time,j,key='p',model='gpt-6.3-astra',guess=false)=>[
   time,'owner',model,'pro',Math.floor(updated/1000)+1000,3,[1000*j,100,50,20,0],{},[key,guess]
 ];
 const duplicate=usage(midnight,4);
 const rows=[usage(since-1,1),usage(since,2),usage(midnight-1,3),duplicate,duplicate,
   usage(midnight+3600000,5,'q','gpt-6.2-sol',true),usage(updated,6),usage(updated,7,'p','codex-auto-review'),
   usage(updated,8,'unlinked')];
 const d=summarize({rows,meta:{updated},projectIndex:{status:'ok',items:[{key:'p',name:'One'},{key:'q',name:'Two'}]}});
 const analyze=(scope,include=true,m='',project='all')=>{
   const view=projectMath.build(d.projects,'2026-12-30',include,m);
   return usageView.analyze(view,d.projects,usageView.range(scope,'2026-12-30','2026-12-29'),{updated,include,project});
 };
 const today=analyze('today'),rolling=analyze('24h');
 assert.equal(d.meta.duplicates,1);
 assert.equal(today.bins.length,13);assert.equal(today.bins[0].values.requests,1);
 assert.equal(today.bins.at(-1).values.requests,1);
 assert.equal(today.total.n,360);assert.equal(today.total.active,2);assert.equal(today.total.cache,50);
 assert.equal(rolling.total.n,600);assert.equal(rolling.total.requests,5);
 assert.equal(rolling.bins.length,24);assert.equal(rolling.bins[0].values.n,120);
 assert.equal(rolling.bins.at(-1).values.n,120);
 assert.equal(analyze('today',false).total.requests,2);
 assert.equal(analyze('today',true,'gpt-6.2-sol').total.n,120);
 assert.equal(analyze('24h',true,'','p').total.n,480);
 assert.equal(analyze('all').total.n,720);
 assert.equal(analyze('past').total.n,360);
 for(const v of [rolling,today]){
   assert.equal(v.bins.reduce((sum,b)=>sum+b.values.n,0),v.total.n);
   for(const dim of ['project','model','detail']){
     const entries=v.getRows(dim);
     assert.equal(entries.reduce((sum,r)=>sum+r.n,0),v.total.n);
     assert(Math.abs(entries.reduce((sum,r)=>sum+r.usd,0)-v.total.usd)<1e-10);
   }
 }
});
test('Empty buckets, absent coverage, legacy data and unpriced models have distinct display values',()=>{
 const today='2026-12-30',updated=Date.parse('2026-12-30T04:30:00Z');
 const catalog={items:[{key:'old',name:'old',days:{[today]:244}}]};
 const source=projectMath.build(catalog,today);
 const view=(scope,incomplete=false)=>usageView.analyze(source,catalog,usageView.range(scope,today,today),{updated,incomplete});
 assert.equal(view('24h'),null);
 assert.equal(view('today').unit,'day');
 assert.equal(view('today').total.n,244);assert.equal(view('today').total.usd,null);
 assert.equal(view('today').total.requests,null);assert.equal(view('today').total.cache,null);
 assert.equal(view('7').bins.length,7);
 const empty=view('7').bins[0].values,missing=view('7',true).bins[0].values;
 assert.equal(empty.n,0);assert.equal(empty.requests,0);assert.equal(empty.cache,null);
 assert.equal(missing.n,null);assert.equal(missing.requests,null);assert.equal(missing.usd,null);
});
test('Day, week and month ranges are inclusive and keep empty bins across leap days and years',()=>{
 const today='2024-03-03',updated=Date.parse('2024-03-03T00:00Z');
 const r=scope=>usageView.range(scope,today,'2023-12-31');
 assert.equal(r('week').start,'2024-02-26');
 assert.equal(r('7').start,'2024-02-26');assert.equal(r('month').start,'2024-03-01');
 assert.equal(r('past').stop,'2024-03-02');
 assert.equal(usageView.range('custom',today,'',{from:today,to:'2024-03-01'}),null);
 assert.equal(usageView.range('custom',today,'',{from:'2024-02-31',to:today}),null);
 const catalog={items:[{key:'one',name:'One',days:{'2023-12-31':15,'2024-02-29':25,[today]:60}}]};
 const v=projectMath.build(catalog,today);
 const week=usageView.analyze(v,catalog,r('all'),{updated});
 assert.equal(week.unit,'week');assert.equal(week.bins[0].to,'2023-12-31');
 assert.equal(week.bins.at(-1).values.n,85);
 const year=usageView.analyze(v,catalog,usageView.range('all',today,'2023-01-10'),{updated});
 assert.equal(year.unit,'month');assert.equal(year.bins.length,15);
 assert.equal(year.bins.at(-1).values.n,60);
 assert.equal(year.bins.at(-2).to,'2024-02-29');
 assert.equal(year.bins.at(-3).values.n,0);
 assert.equal(year.total.n,100);
});

test('Startup snapshot is bounded to its Beijing date, CODEX_HOME and source, with a safe fallback',t=>{
 const dir=fs.mkdtempSync(path.join(process.env.QUOTA_TEST_PARENT||os.tmpdir(),'quota-cache-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const {dashboardCache}=require('./scan.cjs');
 const desktop=dashboardCache('fixture-home-a',dir,'desktop');
 const at=Date.parse('2026-12-30T15:58:00Z');
 const d=summarize({rows:events(4),meta:{updated:at,skipped:0,errors:0},projectIndex:{status:'ok',items:[]}});
 assert.equal(desktop.read(at),undefined);
 assert.equal(desktop.write(d),true);
 const loaded=desktop.read(at+1000);
 assert.equal(loaded.meta.preview,true);assert.equal(d.meta.preview,undefined);
 assert.deepEqual(loaded.accounts,JSON.parse(JSON.stringify(d.accounts)));
 assert.equal(desktop.write(loaded),false);
 assert.equal(dashboardCache('fixture-home-b',dir,'desktop').read(at),undefined);
 assert.equal(dashboardCache('fixture-home-a',dir,'web').read(at),undefined);
 assert.equal(desktop.read(at-1),undefined);
 assert.equal(desktop.read(at+120000),undefined);
 assert.equal(desktop.write({...d,meta:{...d.meta,errors:1}}),false);
 assert.equal(desktop.read(at).meta.updated,at);
 const files=fs.readdirSync(dir);assert.equal(files.length,1);
 fs.writeFileSync(path.join(dir,files[0]),'truncated');
 assert.equal(desktop.read(at),undefined);
});
