// Only the Windows dashboard replaces the native caption. Tauri handles dragging
// and double-clicks, including when the title changes during navigation.
function mountTitlebar(win){
 if(!win)return;
 const header=document.querySelector('header.top'),controls=document.createElement('div');
 header.classList.add('integrated');
 header.dataset.tauriDragRegion='deep';
 document.querySelector('.brand').dataset.tauriDragRegion='deep';
 header.querySelector('.actions').dataset.tauriDragRegion='false';
 controls.dataset.tauriDragRegion='false';
 controls.id='windowControls';
 controls.setAttribute('role','group');
 controls.setAttribute('aria-label','窗口控制');
 Object.assign(paths,{
   minimize:'M5 12h14',
   maximize:'M14 4h6v6 M20 4l-6 6 M10 20H4v-6 M4 20l6-6',
   restore:'M20 4l-6 6m0-6v6h6 M4 20l6-6m0 6v-6H4'
 });
 function label(btn,text,glyph){
   btn.title=text;
   btn.setAttribute('aria-label',text);
   btn.innerHTML=icon(glyph);
 }
 function button(id,text,glyph,action){
   const btn=document.createElement('button');
   btn.type='button';btn.id=id;btn.className='iconbtn';
   label(btn,text,glyph);
   btn.onclick=action;
   controls.append(btn);
   return btn;
 }
 button('winMinimize','最小化','minimize',win.minimize);
 const toggle=button('winMaximize','最大化','maximize',async()=>{await win.toggle();checkCaption()});
 button('winClose','关闭看板','close',win.close);
 header.append(controls);
 let maximized=false,frame=0,revision=0,settle;
 async function syncMaximized(){
   const request=++revision,next=await win.maximized();
   if(request!==revision||next===maximized)return;
   maximized=next;
   label(toggle,next?'还原':'最大化',next?'restore':'maximize');
 }
 function onResize(){
   if(!frame)frame=requestAnimationFrame(()=>{frame=0;syncMaximized()});
 }
 function checkCaption(){
   onResize();
   // When the restored window already fills the work area, maximizing it
   // need not resize the WebView. Re-read native state after the OS command.
   clearTimeout(settle);
   settle=setTimeout(syncMaximized,180);
 }
 // Tauri consumes the double-click in its document mousedown listener.
 // Observe it in capture phase without taking over native dragging.
 window.addEventListener('mousedown',event=>{
   if(event.button===0&&event.detail===2&&
      event.target.closest('[data-tauri-drag-region]')?.dataset.tauriDragRegion==='deep'&&
      !event.target.closest('button'))checkCaption();
 },true);
 window.addEventListener('resize',onResize);
 window.addEventListener('focus',checkCaption);
 checkCaption();
}
mountTitlebar(window.quotaDesktop.titlebar);

$('fold').hidden=false;$('options').hidden=false;
$('fold').onclick=()=>window.quotaDesktop.fold();
window.quotaDesktop.command(name=>{
 if($('modelCompare').open&&name!=='show')$('modelCompare').close();
 if($('modal').open){$('modal').close();calendarOpen=false}
 if(name==='updates')openUpdates();
 if(name==='signals')openSignals();
 if(name==='calendar'){
   if(data)openCalendar(true);else wantCalendar=true;
 }
 load();
});
function syncBar(){
 const r=list()[0];
 window.quotaDesktop.select(r?.owner||'',fx,workspacePicker.split());
 if(wantCalendar){wantCalendar=false;openCalendar(true)}
 else if(calendarOpen&&$('modal').open)paintCalendar();
}

const optsButton=$('options');
optsButton.onclick=()=>openUpdates();
let optionsState,optionsReady,optionRequest=0;
function setOptions(info){
 optionsState=info;
 motion.apply(info.motion||'standard');
 const restore=info.pinned===false;
 $('foldLabel').textContent=restore?'恢复置顶':'悬浮条';
 $('fold').title=restore?'恢复悬浮条置顶并收起看板':'收起为桌面悬浮条';
 $('fold').classList.toggle('restorePin',restore);
 optsButton.classList.toggle('hasUpdate',info.stage==='ready');
 optsButton.title=info.stage==='ready'?'有新版可用':'设置与更新';
 $('fold').setAttribute('aria-label',$('fold').title);
 if(!$('updateState'))return;
 stripAppearance.sync(info.appearance);
 $('pinOption').checked=info.pinned;
 $('compactOption').checked=info.compact;
 $('startup').checked=info.startup;
 $('tibo').checked=info.tibo;
 $('tiboAlerts').disabled=!info.tibo;$('tiboAlerts').checked=info.tiboAlerts;
 $('liveMode').checked=info.live;
 $('warningMode').checked=info.alerts;
 $('automatic').checked=info.auto;
 $('updateState').textContent=info.info||'等待检查';
 $('updateAction').textContent=info.stage==='ready'?(info.mac?'打开更新镜像':'立即重启更新'):'检查更新';
 $('updateAction').disabled=['checking','downloading','installing'].includes(info.stage);
}
async function changeOption(name,value){
 const id=++optionRequest;
 try{
   const result=await window.quotaDesktop.options(name,value);
   // A slow initial read must not undo a setting changed in the meantime.
   if(id===optionRequest)setOptions(result);
 }catch{
   if(id!==optionRequest)return;
   if(name==='motion'){motion.apply(optionsState?.motion);if($('motionHint'))$('motionHint').textContent='保存失败，已恢复原来的动效设置。'}
   if($('updateState'))$('updateState').textContent='操作未完成，请稍后再试。';
 }
}
function openUpdates(){
 calendarOpen=false;
 modal('设置与更新',
  '<section class="widgetSettings"><h3>悬浮条</h3>'+
  '<label class="between line">悬浮条置顶<input type="checkbox" id="pinOption"></label>'+
  '<label class="between line">紧凑模式<input type="checkbox" id="compactOption"></label>'+
  '<div class="between"><button class="link" id="resetPosition">恢复默认位置</button><button class="btn" id="showBar">显示悬浮条</button></div>'+
  '<small id="positionStatus" role="status">重启后默认置顶。</small></section>'+
  '<section class="motionSetting"><label class="between line">界面动效<select id="motionMode" aria-describedby="motionHint">'+
  '<option value="standard">标准动效</option><option value="reduced">减少动效</option><option value="off">关闭动效</option></select></label>'+
  '<p id="motionHint" role="status"></p></section>'+
  stripAppearance.markup+
  '<h3>数据同步与提醒</h3>'+
  '<label class="between line">官方额度同步<input type="checkbox" id="liveMode" class="settingCheck"></label>'+
  '<label class="between line">低额度提醒 · 20%、10%、5%<input type="checkbox" id="warningMode" class="settingCheck"></label>'+
  '<p>通过本机 Codex 登录读取，离线时保留最近记录。</p>'+
  '<label class="between line">同步 Tibo.watch 公开重置消息<input id="tibo" type="checkbox" class="settingCheck"></label>'+
  '<label class="between line">重置预告与到账提醒<input id="tiboAlerts" type="checkbox" class="settingCheck"></label>'+
  '<p>每 5 分钟访问第三方服务，对方可见网络地址。公开消息不影响个人额度。</p>'+
  '<h3>启动与更新 · v'+(optionsState?.version||'')+'</h3>'+
  '<label class="between line">登录 '+(optionsState?.mac?'macOS':'Windows')+' 后启动悬浮条<input type="checkbox" id="startup" class="settingCheck"></label>'+
  '<label class="between line">'+(optionsState?.mac?'自动检查并下载新版镜像':'自动检查、下载并在退出时更新')+'<input type="checkbox" id="automatic" class="settingCheck"></label>'+
  '<p>每 6 小时检查一次已签名的更新。'+(optionsState?.mac?'下载后点「打开更新镜像」，应用会退出。将新版拖到「应用程序」替换旧版。':'可在托盘菜单选择「更新并退出」。')+'</p>'+
  '<div class="plotdetail"><div id="updateState" role="status"></div></div>'+
  '<div class="between"><button id="repo" class="link">查看 GitHub 源码</button><button class="btn primary" id="updateAction">检查更新</button></div>'+
  '<details class="privacy"><summary>数据与隐私</summary><p>额度由 Codex CLI 向 OpenAI 查询。更新从 GitHub 下载，不上传用量、会话或密钥。关闭自动更新后仍可手动检查。</p></details>','settings');
 stripAppearance.bind();
 $('motionMode').onchange=async e=>{
   const next=e.target.value;
   motion.apply(next);
   await changeOption('motion',next);
 };
 if(optionsState)setOptions(optionsState);
 $('pinOption').onchange=e=>changeOption('pinned',e.target.checked);
 $('compactOption').onchange=e=>changeOption('compact',e.target.checked);
 $('resetPosition').onclick=async()=>{
   const result=await window.quotaDesktop.options('resetPosition');
   setOptions(result);
   if($('positionStatus'))$('positionStatus').textContent='已恢复默认位置，点击「显示悬浮条」查看。';
 };
 $('showBar').onclick=()=>{$('modal').close();changeOption('showBar')};
 $('liveMode').onchange=e=>changeOption('live',e.target.checked);
 $('warningMode').onchange=e=>changeOption('alerts',e.target.checked);
 $('tibo').onchange=e=>changeOption('tibo',e.target.checked);
 $('tiboAlerts').onchange=e=>changeOption('tiboAlerts',e.target.checked);
 $('startup').onchange=e=>changeOption('startup',e.target.checked);
 $('automatic').onchange=e=>changeOption('auto',e.target.checked);
 $('updateAction').onclick=()=>changeOption(optionsState?.stage==='ready'?'install':'check');
 $('repo').onclick=()=>changeOption('repo');
 optionsReady=changeOption('read');
}
window.quotaDesktop.changed(setOptions);
changeOption('read');
