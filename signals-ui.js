
// Incoming text is third-party content. Only the main process can open verified post IDs.
const sourceStrip=document.createElement('div');
sourceStrip.id='tiboStrip';$('body').before(sourceStrip);
let publicFeed={status:'loading',events:[]},signalSelection='',fromCalendar=false,newsFilter='all',syncing=false;
const signalLabel={planned:'临时预告',completed:'公开完成消息',hint:'可能重置',note:'观察记录',credit:'重置卡',cancelled:'已撤回',delayed:'延期',expired:'已过期'};
const syncLabel={loading:'正在同步',offline:'接口暂不可用',disabled:'未启用',stale:'快照已过期',ok:'同步正常'};
const safeText=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function upcoming(){
 return publicFeed.status==='ok'&&publicFeed.active?.target>Date.now()&&Date.now()-publicFeed.snapshot<=900000?publicFeed.active:null;
}
function statement(){
 const s=publicFeed.statement,now=Date.now();
 return publicFeed.status==='ok'&&s&&now-s.t<86400000&&now-publicFeed.snapshot<=900000?s:null;
}
function scheduleText(e){
 return e.target?(e.when||'预计')+' '+dt(e.target):'时间未明确';
}
function signalTag(e){
 if(e.stage==='planned'){
   if(e.expired||e.target&&e.target<=Date.now())return '预告已过期';
   if(e.superseded)return '已有后续消息';
   if(e.id===statement()?.id)return '原话预告';
   if(e.id!==upcoming()?.id)return '预告待核实';
 }
 return signalLabel[e.stage]||'公开消息';
}
function color(e){
 if(e.stage==='credit')return 'violet';
 if(e.stage==='planned'&&e.id===upcoming()?.id)return 'orange';
 return 'gray';
}
function explanation(e){
 if(e.stage==='credit')return '提及重置卡，可能需要手动使用。请在 Codex 中查看是否获得。';
 if(e.stage==='completed')return '来源标记为公开重置完成。各账号生效时间可能不同。';
 if(e.stage==='cancelled')return '消息提及取消或否定，暂停此前的预告提醒。';
 if(e.stage==='delayed')return '消息提及延期，等待新的明确时间。';
 if(e.stage==='hint')return '提及重置可能性，时间或适用范围尚不明确。';
 if(e.stage==='planned'){
   if(e.wording)return '原话译文「'+safeText(e.wording)+'」。此处的“明天”沿用发帖时的说法。';
   const t=e.target?scheduleText(e)+'（北京时间）':'尚无可可靠换算的时间';
   return '公开预告，'+t+'。'+(e.expired?'预计时刻已过，请查阅个人重置记录。':e.superseded?'请查看后续消息。':'是否适用请查阅原帖。');
 }
 if(/something was pressed/i.test(e.quote)&&/10[-–]15 minutes/i.test(e.quote))return '发帖人表示已执行操作，全球可能需 10 至 15 分钟才有感知。未明确涵盖哪些账号。';
 return '公开讨论或补充信息，暂不据此推算重置时间。';
}
function signalCalendar(){
 const items=publicFeed.events.filter(e=>e.stage!=='note'||/reset|pressed/i.test(e.quote));
 return Object.groupBy(items,e=>isoDay(e.target||e.t));
}
function noticeDots(notices){
 return '<span class="newsdots">'+[...new Set(notices.map(color))].map(k=>'<i class="'+k+'"></i>').join('')+'</span>';
}
function signalDay(items){
 return items.map(e=>'<button class="daynews" data-signal="'+safeText(e.id)+'"><span class="flag '+color(e)+'">'+signalTag(e)+'</span><span>Tibo.watch · '+(e.target?scheduleText(e):dt(e.t)+' 发帖')+'</span>'+icon('arrow')+'</button>').join('');
}
function countdown(){
 const a=upcoming();
 if(!a)return '';
 const mins=Math.ceil((a.target-Date.now())/60000);
 return '距预告时间 '+(mins>=60?Math.floor(mins/60)+' 小时 ':'')+(mins%60)+' 分钟';
}
function ticker(){
 const a=upcoming(),quote=statement(),off=publicFeed.status==='disabled';
 const summary=off?'可选接入第三方公开消息':a?scheduleText(a)+'（北京时间） · '+countdown():quote?safeText(quote.text):publicFeed.status==='ok'?'暂无明确的临时重置时间':syncLabel[publicFeed.status]+' · 暂停预告';
 sourceStrip.innerHTML='<button id="openSignals" class="signalStrip '+(a||quote?'upcoming':'')+'"><span class="signalLogo"><svg viewBox="0 0 24 24" class="ico" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="2"/><path d="M8 7a6 6 0 0 0 0 10M16 7a6 6 0 0 1 0 10M5 4a10 10 0 0 0 0 16M19 4a10 10 0 0 1 0 16"/></svg>Tibo.watch</span><span class="signalSummary">'+summary+'</span><small>'+(off?'了解并启用':publicFeed.snapshot?'快照 '+dt(publicFeed.snapshot):'第三方消息')+'</small>'+icon('arrow')+'</button>';
 $('openSignals').onclick=()=>openSignals();
}
function openSignals(id='',back=false){
 fromCalendar=back;calendarOpen=false;
 signalSelection=id||upcoming()?.id||statement()?.id||'';
 newsFilter='all';
 modal('Tibo 重置消息','');showNews();
}
function showNews(){
 const a=upcoming(),quote=statement(),off=publicFeed.status==='disabled';
 const scroll=$('modal').scrollTop;
 const items=publicFeed.events.filter(e=>newsFilter==='all'||(newsFilter==='planned'?['planned','delayed','cancelled','expired'].includes(e.stage):newsFilter===e.stage));
 const selected=items.find(e=>e.id===signalSelection)||items[0];
 const group=(e)=>'<span class="flag '+color(e)+'">'+signalTag(e)+'</span>';
 const controls=off?'<button class="btn primary" id="enableSignals">启用公开消息</button>':'<button class="btn" id="newsSync" '+(syncing?'disabled':'')+'>'+icon('refresh')+(syncing?'同步中':'重新同步')+'</button>';
 const headline=off?'可在「设置与更新」随时关闭':a?scheduleText(a)+' · '+countdown():quote?safeText(quote.text):publicFeed.status==='ok'?'暂无明确的临时重置时间':'暂时不提供预告倒计时';
 let html=(fromCalendar?'<button class="link" id="returnMonth">‹ 返回重置日历</button>':'')+
 '<div id="tiboInfo"><div class="between"><button id="sourceSite" class="link">Tibo.watch ↗</button><span class="hint">第三方汇总 · '+syncLabel[publicFeed.status]+'</span></div>'+
 '<h3>'+headline+'</h3><p>'+(off?'开启后每 5 分钟访问第三方公开接口，服务会看到网络地址。不会发送账号、用量或密钥。':'快照时间 '+(publicFeed.snapshot?stamp(publicFeed.snapshot):'—')+'（北京时间）。公开消息不改变个人额度、重置日或满周估算。')+'</p>'+
 '<div class="between">'+controls+'<button class="link" id="newsSettings">同步与通知设置</button></div></div>';
 if(!off){
   html+='<div class="menu newsTabs">'+[['all','全部'],['planned','预告与变更'],['completed','完成消息'],['credit','重置卡']].map(([k,txt])=>'<button class="'+(newsFilter===k?'selected':'')+'" data-filter="'+k+'">'+txt+'</button>').join('')+'</div>';
   if(selected){
     signalSelection=selected.id;
     html+='<article class="post"><div class="between">'+group(selected)+'<small>'+stamp(selected.t)+' 发帖 · '+safeText(selected.origin)+'</small></div>'+
     '<p><b>中文要点</b>　'+explanation(selected)+'</p><div class="quote">'+safeText(selected.quote)+'</div><div class="between"><small>'+(selected.scope?'原帖限定 '+safeText(selected.scope):'适用范围请核对原帖')+'</small><button class="link" id="postLink">在 X 查看原帖 ↗</button></div></article>';
     html+='<div class="newsCount">共 '+items.length+' 条 · 按发帖时间排序</div><div id="signalList">'+items.map(e=>'<button class="newsRow" aria-pressed="'+(e.id===selected.id)+'" data-news="'+safeText(e.id)+'">'+group(e)+'<span>'+safeText(e.quote)+'</span><time>'+dt(e.t)+'</time></button>').join('')+'</div>';
   }else html+='<p class="empty">暂无此类消息</p>';
 }
 const prev=$('signalList')?.scrollTop||0;
 $('content').innerHTML=html;
 $('modal').scrollTop=scroll;
 if($('signalList'))$('signalList').scrollTop=prev;
 if($('returnMonth'))$('returnMonth').onclick=()=>{calendarOpen=true;paintCalendar()};
 $('sourceSite').onclick=()=>window.quotaDesktop.signals('site');
 $('newsSettings').onclick=openUpdates;
 if($('postLink'))$('postLink').onclick=()=>window.quotaDesktop.signals('post',selected.id);
 if($('enableSignals'))$('enableSignals').onclick=()=>changeOption('tibo',true);
 if($('newsSync'))$('newsSync').onclick=async()=>{
   syncing=true;showNews();
   try{receiveSignals(await window.quotaDesktop.signals('sync'))}
   finally{syncing=false;if($('tiboInfo'))showNews()}
 };
 for(const b of $('content').querySelectorAll('[data-filter]'))b.onclick=()=>{newsFilter=b.dataset.filter;signalSelection='';showNews()};
 for(const b of $('content').querySelectorAll('[data-news]'))b.onclick=()=>{signalSelection=b.dataset.news;showNews()};
}
function receiveSignals(payload){
 publicFeed=payload;ticker();
 if(!$('modal').open)return;
 if($('tiboInfo'))showNews();
 else if(calendarOpen){const scroll=$('modal').scrollTop;paintCalendar();$('modal').scrollTop=scroll}
}
window.quotaDesktop.onSignals(receiveSignals);
window.quotaDesktop.signals('read').then(receiveSignals).catch(()=>receiveSignals({status:'offline',events:[]}));
