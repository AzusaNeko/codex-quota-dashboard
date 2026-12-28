'use strict';
const {app,BrowserWindow,Menu,ipcMain,dialog,shell,session,screen}=require('electron');
const {Worker}=require('node:worker_threads');
const path=require('node:path');
const os=require('node:os');
const fs=require('node:fs');
const {pathToFileURL}=require('node:url');
const title='Codex 额度看板';
const index=path.join(__dirname,'index.html');
const source=process.env.CODEX_HOME||path.join(os.homedir(),'.codex');
const userData=path.join(app.getPath('appData'),'CodexQuotaDesktop');
app.setPath('userData',userData);
app.setAppUserModelId('Local.CodexQuota.Desktop');
let main,worker,state={busy:false};
const settings=path.join(userData,'window.json');
function scan(){
 if(worker)return;
 state={busy:true,data:state.data};
 const job=worker=new Worker(path.join(__dirname,'scan.cjs'),{workerData:{quota:true,root:source}});
 const fail=()=>{state={busy:false,data:state.data,error:'读取失败，请检查本机 Codex 会话目录权限后点击刷新。'}};
 job.on('message',msg=>{
   if(msg.progress)state.progress=msg.progress;
   if(msg.data)state={busy:false,data:msg.data};
 });
 job.on('error',fail);
 job.on('exit',()=>{if(state.busy)fail();worker=null});
}
function verify(e){
 if(!main||main.isDestroyed()||e.sender!==main.webContents||
    e.senderFrame!==main.webContents.mainFrame||e.senderFrame.url!==pathToFileURL(index).href)
    throw Error('Invalid sender');
}
function show(){
 if(!main||main.isDestroyed())return;
 if(main.isMinimized())main.restore();
 main.show();main.focus();
}
async function start(){
 Menu.setApplicationMenu(null);
 session.defaultSession.setPermissionRequestHandler((_w,_p,cb)=>cb(false));
 session.defaultSession.setPermissionCheckHandler(()=>false);
 session.defaultSession.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*','ws://*/*','wss://*/*']},(_e,cb)=>cb({cancel:true}));
 const {width,height}=screen.getPrimaryDisplay().workAreaSize;
 let last={};try{last=JSON.parse(fs.readFileSync(settings,'utf8'))}catch{}
 const size=(n,fallback,max)=>Math.min(Number.isInteger(n)&&n>0?n:fallback,max);
 main=new BrowserWindow({title,icon:path.join(__dirname,'app.ico'),show:false,backgroundColor:'#f4f6fa',
   width:size(last.width,1410,width),height:size(last.height,930,height),
   minWidth:Math.min(width,810),minHeight:Math.min(height,560),
   webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,sandbox:true,nodeIntegration:false,webviewTag:false,devTools:false}
 });
 main.on('close',()=>{
   const {width,height}=main.getNormalBounds();
   try{fs.writeFileSync(settings,JSON.stringify({width,height,max:main.isMaximized()}))}catch{}
 });
 main.webContents.on('will-navigate',event=>event.preventDefault());
 main.webContents.setWindowOpenHandler(({url})=>{
   if(['https://developers.openai.com/api/docs/pricing','https://help.openai.com/en/articles/20001625-understanding-chatgpt-and-codex-shared-usage-limits'].includes(url))
     shell.openExternal(url).catch(()=>{});
   return {action:'deny'};
 });
 main.webContents.on('render-process-gone',(_e,details)=>{
   if(details.reason!=='clean-exit'&&main&&!main.isDestroyed()){
     dialog.showErrorBox(title,'窗口异常退出，请重新打开看板。');app.quit();
   }
 });
 ipcMain.handle('quota:read',(e,force)=>{
   verify(e);
   if(force===true||(!state.error&&Date.now()-(state.data?.meta.updated||0)>60000))scan();
   return state;
 });
 ipcMain.handle('quota:export',async(e,csv)=>{
   verify(e);
   if(typeof csv!=='string'||!csv.startsWith('\ufeff"推算重置时间"')||csv.length>8000000)return false;
   const date=new Date(Date.now()+28800000).toISOString().slice(0,10);
   const result=await dialog.showSaveDialog(main,{title:'导出额度记录',defaultPath:path.join(app.getPath('downloads'),'Codex-额度记录-'+date+'.csv'),filters:[{name:'CSV 表格',extensions:['csv']}]});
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
 main.once('ready-to-show',()=>{if(last.max)main.maximize();show()});
 scan();
 await main.loadFile(index);
}
if(!app.requestSingleInstanceLock())app.quit();
else {
 app.on('second-instance',show);
 app.on('window-all-closed',()=>{worker?.terminate();app.quit()});
 app.whenReady().then(start).catch(e=>{dialog.showErrorBox(title,'启动失败\n'+e.message);app.quit()});
}
