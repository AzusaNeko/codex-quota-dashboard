'use strict';
const {app,BrowserWindow,Menu,Tray,Notification,ipcMain,dialog,shell,session,screen}=require('electron');
const {utilityProcess}=require('electron');
const path=require('node:path');
const os=require('node:os');
const fs=require('node:fs');
const {pathToFileURL}=require('node:url');
const mac=process.platform==='darwin';
if(process.platform==='win32')app.disableHardwareAcceleration();
const title='Codex 额度看板';
const index=path.join(__dirname,'index.html');
const source=process.env.CODEX_HOME||path.join(os.homedir(),'.codex');
const userData=path.join(app.getPath('appData'),'CodexQuotaDesktop');
app.setPath('userData',userData);
if(!mac)app.setAppUserModelId('Local.CodexQuota.Desktop');
let main,worker,state={busy:false},releaseTimer,loadingDashboard=false,projectTab=false;
const {reader,history}=require('./official.cjs');
const {alertFor}=require('./analytics.cjs');
let feed={status:'waiting',at:0},ledger,client,requeue=false,pollTimer;
function updateApp(){
 if(worker){requeue=true;return}
 scan();
}
function startFeed(){
 const file=path.join(userData,'official-usage-v1.jsonl');
 try{ledger=history(file)}catch{feed.status='storage';ledger={rows:[],save(e){this.rows.push(e);throw Error('cannot persist')}}}
 feed.at=ledger.rows.at(-1)?.[0]||0;
 const cwd=path.join(userData,'codex-reader');
 fs.mkdirSync(cwd,{recursive:true});
 client=reader(cwd,e=>{
    const before=ledger.rows.findLast(row=>row[1]===e[1]);
    if(resetObserved(before,e)){
      signalNotice('官方接口已读到新额度周期，当前剩余 '+(100-e[5])+'%。原因以账号记录为准。','calendar');
    }
    let status='ok';
    try{ledger.save(e)}catch{status='storage'}
    feed={status,at:e[0]};updateApp();
 },status=>{feed.status=status;updateApp()});
 if(prefs.live===false||process.env.QUOTA_OFFLINE==='1')feed.status='off';else client.read();
 pollTimer=setInterval(()=>{if(prefs.live!==false&&process.env.QUOTA_OFFLINE!=='1')client.read()},60000);pollTimer.unref();
}
function refresh(){news?.sync(true);if(prefs.live!==false&&process.env.QUOTA_OFFLINE!=='1')client?.read(true);updateApp()}
let splitTeams=false;
function selectedPeriod(){
 const accounts=state.data?.accounts||[];
 if(splitTeams){
   const match=state.data?.originalTeams?.find(a=>a[0].owner===selected);
   if(match)return match[0];
 }
 return accounts.find(a=>a[0].owner===selected)?.[0]||accounts.find(a=>a[0].category!=='unknown')?.[0]||accounts[0]?.[0];
}
function alerts(){
 if(prefs.alerts===false||leaving)return;
 const r=selectedPeriod();
 if(!r)return;
 prefs.warned??={};
 const alert=alertFor(r,prefs.warned,Date.now());
 if(!alert)return;
 persist();
 if(bar&&!bar.isDestroyed())bar.webContents.send('bar:warning',alert);
 if(Notification.isSupported()){
   try{const n=new Notification({title:'Codex 额度提醒',body:'本轮剩余 '+alert.left+'%，已达到 '+alert.threshold+'% 提醒线。点击查看用量。',silent:true});
   n.on('click',()=>expand());n.show()}catch{}
 }
}

const {endpoint,resetObserved}=require('./signals.cjs');
const {monitor}=require('./signal-monitor.cjs');
let news;
function signalNotice(body,cmd='signals'){
 if(leaving||prefs.tibo!==true||prefs.tiboAlerts===false||!Notification.isSupported())return;
 try{
   const n=new Notification({title:cmd==='signals'?'Codex 公开重置消息':'Codex 账号重置',body,silent:true});
   n.on('click',()=>expand(cmd));n.show();
 }catch{}
}
function setupSignals(){
 const net=session.fromPartition('quota-public-signals');
 net.setPermissionCheckHandler(()=>false);
 net.setPermissionRequestHandler((_w,_p,cb)=>cb(false));
 net.webRequest.onBeforeRequest((e,cb)=>cb({cancel:e.url!==endpoint||e.method!=='GET'}));
 const publish=payload=>{
   if(main&&!main.isDestroyed()&&!main.webContents.isLoadingMainFrame())main.webContents.send('signals:data',payload);
   barData();
 };
 news=monitor({
   file:path.join(userData,'public-signals-v1.json'),offline:process.env.QUOTA_OFFLINE==='1',
   enabled:prefs.tibo===true,alerts:prefs.tiboAlerts!==false,
   fetcher:(...args)=>net.fetch(...args),publish,notify:signalNotice
 });
 ipcMain.handle('signals:request',async(e,op,id)=>{
   verify(e);
   if(op==='sync')await news.sync(true);
   if(op==='site')await shell.openExternal('https://tibo.watch/');
   if(op==='post'&&typeof id==='string'&&/^x:\d{8,23}$/.test(id)&&news.state().events.some(a=>a.id===id)){
     await shell.openExternal('https://x.com/thsottiaux/status/'+id.slice(2));
   }
   return news.state();
 });
}

const settings=path.join(userData,'window.json');
function scan(){
 if(worker||leaving)return;
 state={busy:true,data:state.data};
 const fail=()=>{state={busy:false,data:state.data,error:'读取失败，请检查本机 Codex 会话目录权限后点击刷新。'};barData()};
 // A short-lived process releases the scanner's native buffers as well as its JS heap.
 let job;
 try{job=worker=utilityProcess.fork(path.join(__dirname,'scan.cjs'),[],{serviceName:'Quota Index'})}
 catch{fail();return}
 job.once('spawn',()=>job.postMessage({root:source,feed,official:ledger?.rows||[]}));
 job.on('message',msg=>{
   if(leaving||worker!==job)return;
   if(msg.progress)state.progress=msg.progress;
   if(msg.data){state={busy:false,data:msg.data};job.postMessage('received');barData();alerts()}
 });
 job.on('error',fail);
 job.on('exit',()=>{if(state.busy&&!leaving)fail();worker=null;if(requeue&&!leaving){requeue=false;scan()}});
}
function verify(e){
 if(!main||main.isDestroyed()||e.sender!==main.webContents||
    e.senderFrame!==main.webContents.mainFrame||e.senderFrame.url!==pathToFileURL(index).href)
    throw Error('Invalid sender');
}

let bar,tray,drag=null,leaving=false,ready=false,queued='none',selected='',fx=null;
let prefs={};
const barPage=path.join(__dirname,'float.html'),smallIcon=path.join(__dirname,mac?'trayTemplate.png':'app.ico');
function persist(){
 try{fs.writeFileSync(settings,JSON.stringify(prefs))}catch{}
}
function position(reset=false){
 const candidate=Number.isInteger(prefs.x)&&Number.isInteger(prefs.y)&&!reset;
 const area=(candidate?screen.getDisplayNearestPoint({x:prefs.x,y:prefs.y}):screen.getPrimaryDisplay()).workArea;
 const width=Math.min(area.width-8,prefs.tibo===true?(prefs.compact?659:904):(prefs.compact?541:761)),height=prefs.compact?45:54;
 const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
 const x=clamp(candidate?prefs.x:area.x+area.width-width-20,area.x,area.x+area.width-width);
 const y=clamp(candidate?prefs.y:area.y+64,area.y,area.y+area.height-height);
 return {x,y,width,height};
}
function barData(){
 if(!bar||bar.isDestroyed()||bar.webContents.isLoadingMainFrame())return;
 const r=selectedPeriod();
 if(!r&&!state.data&&!state.error&&!news)return;
 const plan=({pro:'Pro 200',prolite:'Pro 100',team:'Team',business:'Business',plus:'Plus',pro_max:'Pro 500'})[r?.plan]||'Codex';
 const n=news?.state();
 const signal=n&&n.status!=='disabled'?{status:n.status,active:n.active?{target:n.active.target,when:n.active.when}:null}:null;
 bar.webContents.send('bar:data',{plan,fx,signal,r:r?{pc:r.pc,tally:r.tally,est:r.est,span:r.span,missed:r.missed,source:r.source,pace:r.pace,last:r.last,end:r.end}:null,error:!!state.error});
 if(tray&&!tray.isDestroyed())tray.setToolTip(title+(r?' · '+plan+' 剩余 '+(100-r.pc)+'%':''));
}
// A manual unpin is temporary. Passive hide/minimize must never undo it.
function pinned(){
 return !bar||bar.isDestroyed()||bar.isAlwaysOnTop();
}
function setPinned(enabled){
 if(!bar||bar.isDestroyed())return;
 if(pinned()!==enabled)bar.setAlwaysOnTop(enabled);
 announce();
}
let minimizedToTray=false;
function setCompact(enabled){
 prefs.compact=enabled;bar.setBounds(position());persist();announce();
}
function resetBarPosition(){
 const b=position(true);
 prefs.x=b.x;prefs.y=b.y;bar.setBounds(b);persist();
}
function minimizeBar(){
 if(leaving||!bar||bar.isDestroyed()||!tray||tray.isDestroyed())return;
 minimizedToTray=true;
 drag=null;
 bar.hide();
 hideDashboard();
}
function restoreOrOpen(){
 if(minimizedToTray)fold();
 else expand();
}
function fold(){
 if(leaving||!bar||bar.isDestroyed())return;
 hideDashboard();
 minimizedToTray=false;
 bar.showInactive();barData();
}
function saveBounds(win){
 const {width,height}=win.getNormalBounds();
 Object.assign(prefs,{width,height,max:win.isMaximized()});persist();
}
function hideDashboard(){
 if(loadingDashboard)queued='none';
 if(!main||main.isDestroyed())return;
 const win=main;
 win.hide();
 clearTimeout(releaseTimer);
 releaseTimer=setTimeout(()=>{
   if(main!==win||win.isDestroyed()||win.isVisible()||leaving)return;
   saveBounds(win);
   main=null;
   win.destroy();
 },10000);
 releaseTimer.unref();
}
function expand(cmd='show'){
 if(leaving)return;
 clearTimeout(releaseTimer);
 if(!ready||loadingDashboard){queued=cmd;return}
 if(!main||main.isDestroyed()){
   queued=cmd;loadingDashboard=true;
   const win=createDashboard();
   win.loadFile(index).then(()=>{
     loadingDashboard=false;
     if(main!==win||win.isDestroyed()||leaving)return;
     const next=queued;queued='none';
     if(next!=='none')expand(next);
   }).catch(()=>{
     loadingDashboard=false;
     if(main!==win||leaving)return;
     main=null;win.destroy();fold();
     dialog.showErrorBox(title,'看板打开失败，请稍后重试。');
   });
   return;
 }
 if(mac)app.show();
 if(main.isMinimized())main.restore();
 if(prefs.max&&!main.isMaximized())main.maximize();
 minimizedToTray=false;
 if(!main.isVisible()){
   main.show();
   // Windows may consume the first ShowWindow call with a hidden startup flag.
   if(!mac&&!main.isVisible())main.show();
 }
 main.focus();bar.hide();main.webContents.send('dashboard:command',cmd);
}

const {createUpdater,allowed,releases}=require('./updates.cjs');
const version=require('./package.json').version;
const login=mac?{}:{name:'CodexQuotaDesktop',path:process.execPath,args:['--autostart']};
let updates;
function autoStart(){
 if(mac)return app.getLoginItemSettings().openAtLogin;
 // Chromium may classify --autostart as a switch and omit it from args.
 const info=app.getLoginItemSettings(login);
 const item=info.launchItems?.find(v=>v.name===login.name&&v.scope==='user'&&
   path.resolve(v.path).toLowerCase()===path.resolve(login.path).toLowerCase());
 return item?item.enabled:info.openAtLogin;
}
function appInfo(){
 return {mac,pinned:pinned(),compact:!!prefs.compact,tibo:prefs.tibo===true,tiboAlerts:prefs.tiboAlerts!==false,live:prefs.live!==false,alerts:prefs.alerts!==false,...updates.status(),auto:prefs.auto!==false,startup:autoStart()};
}
function announce(){
 if(main&&!main.isDestroyed()&&!main.webContents.isLoadingMainFrame()){
   main.webContents.send('desktop:info',appInfo());
 }
}
function setupUpdates(){
 const updateSession=session.fromPartition('quota-release');
 updateSession.setPermissionRequestHandler((_w,_p,cb)=>cb(false));
 updateSession.webRequest.onBeforeRequest((e,cb)=>{
   let ok=false;try{ok=allowed(e.url)}catch{}
   cb({cancel:!ok});
 });
 updates=createUpdater({version,launch:mac?async file=>{
   const error=await shell.openPath(file);
   if(error)throw Error('disk image');
 }:undefined,dir:path.join(userData,'updates'),fetcher:(...args)=>updateSession.fetch(...args),changed:announce});
 const check=()=>{if(prefs.auto!==false&&process.env.QUOTA_OFFLINE!=='1')updates.check()};
 setTimeout(check,12000).unref();
 setInterval(check,6*3600000).unref();
 ipcMain.handle('desktop:options',async(e,name,enabled)=>{
   verify(e);
   if(name==='pinned'&&typeof enabled==='boolean')setPinned(enabled);
   if(name==='compact'&&typeof enabled==='boolean')setCompact(enabled);
   if(name==='resetPosition')resetBarPosition();
   if(name==='showBar')fold();
   if(name==='check')updates.check();
   if(['tibo','tiboAlerts'].includes(name)&&typeof enabled==='boolean'){
     prefs[name]=enabled;persist();news.set(prefs.tibo===true,prefs.tiboAlerts!==false);
     if(bar&&!bar.isDestroyed()){bar.setBounds(position());barData()}
   }
   if(name==='live'&&typeof enabled==='boolean'){
     prefs.live=enabled;persist();
     if(!enabled){client.close();feed.status='off'}else{feed.status='waiting';client.read(true)}
     updateApp();
   }
   if(name==='alerts'&&typeof enabled==='boolean'){prefs.alerts=enabled;persist();if(enabled)alerts()}
   if(name==='startup'&&typeof enabled==='boolean'){
     app.setLoginItemSettings(mac?{openAtLogin:enabled}:{...login,openAtLogin:enabled,enabled});
   }
   if(name==='auto'&&typeof enabled==='boolean'){
     prefs.auto=enabled;persist();
     if(enabled)updates.check();
   }
   if(name==='install')void installNow();
   if(name==='repo')shell.openExternal(releases.split('/releases/')[0]).catch(()=>{});
   return appInfo();
 });
}
async function installNow(){
 if(updates.status().stage!=='ready')return;
 if(await updates.install(true))app.quit();
}
async function exitDashboard(){
 if(updates.status().stage==='installing')return;
 if(!mac&&prefs.auto!==false&&updates.status().stage==='ready')await updates.install(false);
 app.quit();
}

function menu(){
 return Menu.buildFromTemplate([
 {label:'打开完整看板',click:()=>expand()},
 {label:'重置日历',click:()=>expand('calendar')},
 {label:'Tibo 重置消息',click:()=>expand('signals')},
 {label:minimizedToTray?'恢复悬浮条':'收起到悬浮条',click:fold},
 {label:mac?'最小化到菜单栏':'最小化到托盘',enabled:!minimizedToTray,click:minimizeBar},
 {type:'separator'},
 {label:'悬浮条置顶',type:'checkbox',checked:pinned(),click:item=>setPinned(item.checked)},
 {label:'紧凑模式',type:'checkbox',checked:!!prefs.compact,click:item=>setCompact(item.checked)},
 {label:'恢复默认位置',click:()=>{resetBarPosition();fold()}},
 {label:'立即刷新',click:refresh},
 {type:'separator'},
 {label:'设置与更新 · v'+version,click:()=>expand('updates')},
 ...(updates.status().stage==='ready'?[{label:(mac?'打开更新镜像 ':'立即更新到 ')+updates.status().next,click:installNow}]:[]),
 {label:!mac&&prefs.auto!==false&&updates.status().stage==='ready'?'更新并退出':'退出看板',click:exitDashboard}]);
}
function makeBar(){
 bar=new BrowserWindow({...position(),title:'Codex 额度悬浮条',icon:smallIcon,show:false,frame:false,transparent:true,
   resizable:false,maximizable:false,minimizable:false,fullscreenable:false,hasShadow:false,skipTaskbar:true,
   alwaysOnTop:true,backgroundColor:'#00000000',
   webPreferences:{preload:path.join(__dirname,'float-preload.cjs'),contextIsolation:true,sandbox:true,nodeIntegration:false,devTools:false}});
 bar.webContents.setWindowOpenHandler(()=>({action:'deny'}));
 bar.webContents.on('will-navigate',e=>e.preventDefault());
 bar.on('closed',()=>{if(!leaving)app.quit()});
 bar.webContents.on('render-process-gone',()=>{if(!leaving)expand()});
 bar.once('ready-to-show',()=>{if(!main?.isVisible()&&!minimizedToTray&&!loadingDashboard)fold()});
 ipcMain.on('bar:action',(e,name)=>{
   if(bar.isDestroyed()||e.sender!==bar.webContents||e.senderFrame!==bar.webContents.mainFrame||e.senderFrame.url!==pathToFileURL(barPage).href)return;
   if(name==='ready')barData();
   if(name==='show'||name==='calendar'||name==='signals')expand(name);
   if(name==='minimize')minimizeBar();
   if(name==='menu')menu().popup({window:bar});
   if(name==='down'){
     const pos=screen.getCursorScreenPoint(),[x,y]=bar.getPosition();
     drag={x:pos.x-x,y:pos.y-y};
   }
   if(name==='drag'&&drag){
     const pos=screen.getCursorScreenPoint();
     prefs.x=pos.x-drag.x;prefs.y=pos.y-drag.y;
     const b=position();bar.setPosition(b.x,b.y,false);
   }
   if(name==='up'&&drag){drag=null;persist()}
 });
 ipcMain.on('dashboard:select',(e,key,rate,split)=>{
   verify(e);
   if(typeof key==='string'&&key.length<40){selected=key;splitTeams=split===true}
   if(Number.isFinite(rate)&&rate>=.01&&rate<=1000&&prefs.fx!==rate){prefs.fx=fx=rate;persist()}
   barData();
 });
 ipcMain.on('dashboard:fold',e=>{verify(e);setPinned(true);fold()});
 tray=new Tray(smallIcon);
 if(mac)bar.setVisibleOnAllWorkspaces(true,{visibleOnFullScreen:false});
 tray.setToolTip(title);
 tray.on('click',()=>{
   if(ready&&main?.isVisible()&&!main.isMinimized()){main.focus();return}
   expand();
 });
 tray.on('right-click',()=>tray.popUpContextMenu(menu()));
 for(const name of ['display-removed','display-metrics-changed'])screen.on(name,()=>{if(!bar.isDestroyed())bar.setBounds(position())});
 setInterval(()=>{if(!state.busy&&Date.now()-(state.data?.meta.updated||0)>=60000)scan();barData()},15000).unref();
 return bar.loadFile(barPage);
}

function registerNotifications(){
 if(process.platform!=='win32'||!app.isPackaged||!process.env.APPDATA)return;
 const programs=path.join(process.env.APPDATA,'Microsoft','Windows','Start Menu','Programs','CodexQuota Dashboard');
 const link=path.join(programs,'Codex 额度看板.lnk');
 try{
   fs.mkdirSync(programs,{recursive:true});
   if(fs.existsSync(link)){
     const item=shell.readShortcutLink(link);
     if(item.target!==process.execPath||item.appUserModelId==='Local.CodexQuota.Desktop')return;
   }
   shell.writeShortcutLink(link,'create',{target:process.execPath,cwd:path.dirname(process.execPath),icon:process.execPath,
     iconIndex:0,appUserModelId:'Local.CodexQuota.Desktop',toastActivatorClsid:'{887A76BA-D15C-4F30-81A9-04586662402D}'});
 }catch{/* The in-app alert remains available if the shell denies registration. */}
}
function createDashboard(){
 const {width,height}=screen.getPrimaryDisplay().workAreaSize;
 const last=prefs;
 const size=(n,fallback,max)=>Math.min(Number.isInteger(n)&&n>0?n:fallback,max);
 const win=main=new BrowserWindow({title,icon:smallIcon,show:false,backgroundColor:'#f4f6fa',
   width:size(last.width,1410,width),height:size(last.height,930,height),
   minWidth:Math.min(width,810),minHeight:Math.min(height,560),
   webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,sandbox:true,nodeIntegration:false,webviewTag:false,devTools:false}
 });
 win.on('close',event=>{
   if(leaving)saveBounds(win);
   else{event.preventDefault();fold()}
 });
 win.webContents.on('will-navigate',event=>event.preventDefault());
 win.webContents.setWindowOpenHandler(({url})=>{
   if(['https://developers.openai.com/api/docs/pricing','https://help.openai.com/en/articles/20001625-understanding-chatgpt-and-codex-shared-usage-limits'].includes(url))
     shell.openExternal(url).catch(()=>{});
   return {action:'deny'};
 });
 win.webContents.on('render-process-gone',(_e,details)=>{
   if(details.reason!=='clean-exit'&&main===win&&!win.isDestroyed()){
     dialog.showErrorBox(title,'窗口异常退出，请重新打开看板。');app.quit();
   }
 });
 win.on('minimize',()=>{if(!leaving&&main===win)fold()});
 return win;
}
async function start(){
 registerNotifications();
 if(mac){
   Menu.setApplicationMenu(Menu.buildFromTemplate([
     {label:title,submenu:[{label:'打开看板',click:()=>expand()},{label:'重置日历',click:()=>expand('calendar')},{role:'hide'},{role:'quit'}]},
     {role:'editMenu'},{role:'windowMenu'}
   ]));
   app.on('activate',()=>{if(ready)restoreOrOpen()});
 }else Menu.setApplicationMenu(null);
 session.defaultSession.setPermissionRequestHandler((_w,_p,cb)=>cb(false));
 session.defaultSession.setPermissionCheckHandler(()=>false);
 session.defaultSession.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*','ws://*/*','wss://*/*']},(_e,cb)=>cb({cancel:true}));
 try{prefs=JSON.parse(fs.readFileSync(settings,'utf8'))||{}}catch{}
 delete prefs.pin;
 if(Number.isFinite(prefs.fx)&&prefs.fx>=.01&&prefs.fx<=1000)fx=prefs.fx;
 ipcMain.on('dashboard:tab',(e,value)=>{verify(e);projectTab=value===true});
 ipcMain.handle('quota:read',(e,force,known)=>{
   verify(e);
   if(force===true)refresh();else if(!state.error&&Date.now()-(state.data?.meta.updated||0)>60000)scan();
   if(known&&known===state.data?.meta.updated)return {busy:state.busy,error:state.error,progress:state.progress};
   return {...state,resumeOwner:selected,projectTab};
 });
 ipcMain.handle('quota:export',async(e,csv)=>{
   verify(e);
   if(typeof csv!=='string'||csv.length>8000000)return false;
   const comparison=csv.startsWith('\ufeff"对比组别"');
   const distribution=csv.startsWith('\ufeff"项目名称","所选模型"');
   const modelExport=csv.startsWith('\ufeff"项目名称","模型"');
   const projectExport=csv.startsWith('\ufeff"项目名称"');
   if(!comparison&&!projectExport&&!csv.startsWith('\ufeff"推算重置时间"'))return false;
   const date=new Date(Date.now()+28800000).toISOString().slice(0,10);
   const result=await dialog.showSaveDialog(main,{title:distribution?'导出项目分布':modelExport?'导出模型对比':projectExport?'导出项目用量':comparison?'导出同模型对比':'导出额度记录',defaultPath:path.join(app.getPath('downloads'),(distribution?'Codex-项目分布-':modelExport?'Codex-模型对比-':projectExport?'Codex-项目用量-':comparison?'Codex-同模型对比-':'Codex-额度记录-')+date+'.csv'),filters:[{name:'CSV 表格',extensions:['csv']}]});
   if(result.canceled||!result.filePath)return false;
   try{
     if(path.extname(result.filePath).toLowerCase()!=='.csv')throw Error();
     await fs.promises.writeFile(result.filePath,csv,'utf8');
     return true;
   }catch{
     dialog.showErrorBox('无法导出','请检查文件名以 .csv 结尾，并确认保存位置可写。');
     return false;
   }
 });
 setupSignals();
 startFeed();
 scan();
 setupUpdates();
 await makeBar();
 ready=true;if(queued!=='none')expand(queued);else fold();
}
if(!app.requestSingleInstanceLock())app.quit();
else {
 app.on('second-instance',(_e,args)=>{if(!args.includes('--autostart'))restoreOrOpen()});
 app.on('before-quit',()=>{leaving=true;clearTimeout(releaseTimer);worker?.kill();clearInterval(pollTimer);client?.close();news?.close();tray?.destroy()});
 app.on('window-all-closed',()=>{app.quit()});
 app.whenReady().then(start).catch(e=>{dialog.showErrorBox(title,'启动失败\n'+e.message);app.quit()});
}
