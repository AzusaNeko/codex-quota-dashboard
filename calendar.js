
// Calendar dates are pinned to Beijing time, matching the quota ledger.
let calMonth='',calDay='',wantCalendar=false,calendarOpen=false;
const isoDay=t=>stamp(t).slice(0,10);
function moveMonth(s,delta){
 const [y,m]=s.split('-').map(Number);
 return new Date(Date.UTC(y,m-1+delta,1)).toISOString().slice(0,7);
}
function openCalendar(focusNext=false){
 if(!list().length){wantCalendar=focusNext;if(!data)return}
 const r=list()[0],today=isoDay(Date.now());
 calDay=focusNext&&r&&active(r)&&!r.rollingZero?.pending?isoDay(r.end):today;calMonth=calDay.slice(0,7);
 calendarOpen=true;paintCalendar();
}
function paintCalendar(){
 const today=isoDay(Date.now()),a=list(),live=a.find(active);
 const forecast=live&&!live.rollingZero?.pending?isoDay(live.end):'';
 const marks=Object.groupBy(a,r=>isoDay(r.start));
 const notices=signalCalendar();
 const [year,month]=calMonth.split('-').map(Number);
 const first=Date.UTC(year,month-1,1),offset=(new Date(first).getUTCDay()+6)%7;
 const days=new Date(Date.UTC(year,month,0)).getUTCDate();
 let html='<div class="between calnav"><div class="flex"><button id="prevMonth" class="btn" aria-label="上个月">‹</button><strong>'+year+' 年 '+month+' 月</strong><button id="nextMonth" class="btn" aria-label="下个月">›</button></div><div class="toolbar"><button class="btn" id="today">今天</button><button class="btn" id="forecast" '+(forecast?'':'disabled')+'>下次重置</button></div></div><div class="days">';
 for(const name of '一二三四五六日')html+='<div class="weekday">'+name+'</div>';
 for(let i=0;i<Math.ceil((offset+days)/7)*7;i++){
   const d=new Date(first+(i-offset)*86400000).toISOString().slice(0,10);
   const inMonth=d.startsWith(calMonth),n=marks[d]?.length||0,next=forecast===d;
   const desc=[n?n===1?'已重置':n+'次重置':'',next?'预计':''].filter(Boolean).join(' · ');
   const markers=noticeDots(notices[d]||[]);
   html+='<button data-day="'+d+'" aria-label="'+d+' '+desc+' '+(notices[d]?.length||0)+' 条公开消息" aria-pressed="'+(calDay===d)+'" class="day'+(!inMonth?' other':'')+(n?' pastreset':'')+(next?' nextreset':'')+(d===today?' istoday':'')+'"><span>'+Number(d.slice(-2))+'</span><small>'+desc+'</small>'+markers+'</button>';
 }
 html+='</div><div class="legend callegend"><span><i class="dot historicReset"></i>历史重置（按窗口推算）</span><span><i class="dot"></i>预计下次</span><span>北京时间</span></div>';
 html+='<div class="calday">'+calDay.replaceAll('-',' / ')+(calDay===today?'　今天':'')+'</div>';
 if(calDay===forecast)html+='<div class="between calitem">'+tag(live)+'<span>预计 '+stamp(live.end).slice(11,16)+' 重置</span><span class="muted">如提前重置将自动更新</span></div>';
 for(const item of marks[calDay]||[]){
  html+='<div class="between calitem">'+tag(item)+'<span>'+stamp(item.start).slice(11,16)+(item.rollingZero?' 首见归零':' 重置')+'</span><span>已用 '+item.pc+'%'+(item.closed?' · 余 '+item.left+'%':'')+'</span><span>'+tok(item.tally.n)+' Token</span><span class="'+(item.span<5||gapWarning(item)?'warn':'info')+'">'+(item.est?'满周约 '+tok(item.est.n)+' · ':'')+quality(item)+'</span><button class="link" data-detail="'+item.id+'">明细 '+icon('arrow')+'</button></div>';
 }
 if(notices[calDay])html+=signalDay(notices[calDay]);
 if(!marks[calDay]&&calDay!==forecast&&!notices[calDay])html+='<p class="calempty">这一天没有记录到重置。</p>';
 html+='<div class="hint calnote">蓝色和绿色来自个人用量。橙点为公开预告，紫点为重置卡，灰点为其他或过期消息。第三方消息不代表本人已到账。</div>';
 modal('重置日历 · '+(a[0]?plan(a[0]):'暂无数据'),html);
 for(const b of $('content').querySelectorAll('[data-signal]'))b.onclick=()=>openSignals(b.dataset.signal,true);
 const showDay=d=>{calMonth=d.slice(0,7);calDay=d;paintCalendar()};
 $('today').onclick=()=>showDay(today);$('forecast').onclick=()=>showDay(forecast);
 for(const [id,delta] of [['prevMonth',-1],['nextMonth',1]])$(id).onclick=()=>{
   const month=moveMonth(calMonth,delta);
   const candidates=[...Object.keys(marks),...Object.keys(notices),forecast].filter(d=>d.startsWith(month)).sort();
   showDay(candidates.at(-1)||month+'-01');
 };
 for(const b of $('content').querySelectorAll('[data-day]'))b.onclick=()=>showDay(b.dataset.day);
 for(const b of $('content').querySelectorAll('[data-detail]'))b.onclick=()=>{
   const item=a.find(x=>x.id===b.dataset.detail);if(!item)return;
   calendarOpen=false;details(item);
   $('content').insertAdjacentHTML('afterbegin','<button id="backCalendar" class="link">‹ 返回重置日历</button>');
   $('backCalendar').onclick=()=>{calendarOpen=true;paintCalendar()};
 };
}
$('modal').addEventListener('close',()=>{if(!$('modal').open)calendarOpen=false});
$('calendar').onclick=()=>openCalendar(false);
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

const optsButton=document.createElement('button');
optsButton.className='folded'; optsButton.id='options';
optsButton.textContent='设置与更新';
$('help').before(optsButton);
optsButton.onclick=()=>openUpdates();
let optionsState,optionsReady,optionRequest=0;
function setOptions(info){
 optionsState=info;
 const restore=info.pinned===false;
 $('foldLabel').textContent=restore?'恢复置顶':'悬浮条';
 $('fold').title=restore?'恢复悬浮条置顶并收起看板':'收起为桌面悬浮条';
 $('fold').classList.toggle('restorePin',restore);
 optsButton.textContent=info.stage==='ready'?'设置与更新 · 有新版':'设置与更新';
 if(!$('updateState'))return;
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
 }catch{if(id===optionRequest&&$('updateState'))$('updateState').textContent='操作未完成，请稍后再试。'}
}
function openUpdates(){
 modal('设置与更新',
  '<section class="widgetSettings"><h3>悬浮条</h3>'+
  '<label class="between line">悬浮条置顶<input type="checkbox" id="pinOption"></label>'+
  '<label class="between line">紧凑模式<input type="checkbox" id="compactOption"></label>'+
  '<div class="between"><button class="link" id="resetPosition">恢复默认位置</button><button class="btn" id="showBar">显示悬浮条</button></div>'+
  '<small id="positionStatus" role="status">即时生效。下次启动默认置顶。</small></section>'+
  '<h3>数据同步与提醒</h3>'+
  '<label class="between line">每分钟读取 Codex 官方周额度<input type="checkbox" id="liveMode" class="settingCheck"></label>'+
  '<label class="between line">低额度通知（剩余 20%、10%、5%）<input type="checkbox" id="warningMode" class="settingCheck"></label>'+
  '<p>使用已登录的 Codex CLI，断网或未安装时显示本机数据。提醒按账号与周期去重，需系统允许通知。</p>'+
  '<label class="between line">同步 Tibo.watch 公开重置消息<input id="tibo" type="checkbox" class="settingCheck"></label>'+
  '<label class="between line">预告、提前一小时、完成与个人重置提醒<input id="tiboAlerts" type="checkbox" class="settingCheck"></label>'+
  '<p>每 5 分钟匿名读取 tibo.watch 的第三方公开接口，服务会看到网络地址。原帖转引可能滞后或遗漏，不影响个人用量与周期。消息保存在本机。</p>'+
  '<h3>启动与更新 · v'+(optionsState?.version||'')+'</h3>'+
  '<label class="between line">登录 '+(optionsState?.mac?'macOS':'Windows')+' 后启动悬浮条<input type="checkbox" id="startup" class="settingCheck"></label>'+
  '<label class="between line">'+(optionsState?.mac?'自动检查并下载新版镜像':'自动检查、下载并在退出时更新')+'<input type="checkbox" id="automatic" class="settingCheck"></label>'+
  '<p>启动后和每 6 小时检查一次 GitHub 正式版。只下载通过签名验证的更新。'+(optionsState?.mac?'下载后点「打开更新镜像」，应用会退出。将新版拖到「应用程序」替换旧版。':'关闭主窗口会收起到悬浮条，选择托盘菜单的「更新并退出」才会退出。')+'</p>'+
  '<div class="plotdetail"><div id="updateState" role="status"></div></div>'+
  '<div class="between"><button id="repo" class="link">查看 GitHub 源码</button><button class="btn primary" id="updateAction">检查更新</button></div>'+
  '<h3>隐私</h3><p>额度由 Codex CLI 向 OpenAI 查询。更新检查和下载只访问 GitHub 及其发布资源服务器，不上传用量、会话或密钥。关闭自动更新后仍可手动检查。</p>');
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
