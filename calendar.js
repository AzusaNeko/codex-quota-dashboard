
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
 calDay=focusNext&&r&&active(r)?isoDay(r.end):today;calMonth=calDay.slice(0,7);
 calendarOpen=true;paintCalendar();
}
function paintCalendar(){
 const today=isoDay(Date.now()),a=list(),live=a.find(active);
 const forecast=live?isoDay(live.end):'';
 const marks=Object.groupBy(a,r=>isoDay(r.start));
 const [year,month]=calMonth.split('-').map(Number);
 const first=Date.UTC(year,month-1,1),offset=(new Date(first).getUTCDay()+6)%7;
 const days=new Date(Date.UTC(year,month,0)).getUTCDate();
 let html='<div class="between calnav"><div class="flex"><button id="prevMonth" class="btn" aria-label="上个月">‹</button><strong>'+year+' 年 '+month+' 月</strong><button id="nextMonth" class="btn" aria-label="下个月">›</button></div><div class="toolbar"><button class="btn" id="today">今天</button><button class="btn" id="forecast" '+(forecast?'':'disabled')+'>下次重置</button></div></div><div class="days">';
 for(const name of '一二三四五六日')html+='<div class="weekday">'+name+'</div>';
 for(let i=0;i<Math.ceil((offset+days)/7)*7;i++){
   const d=new Date(first+(i-offset)*86400000).toISOString().slice(0,10);
   const inMonth=d.startsWith(calMonth),n=marks[d]?.length||0,next=forecast===d;
   const desc=[n?n===1?'已重置':n+'次重置':'',next?'预计':''].filter(Boolean).join(' · ');
   html+='<button data-day="'+d+'" aria-label="'+d+' '+desc+'" aria-pressed="'+(calDay===d)+'" class="day'+(!inMonth?' other':'')+(n?' pastreset':'')+(next?' nextreset':'')+(d===today?' istoday':'')+'"><span>'+Number(d.slice(-2))+'</span><small>'+desc+'</small></button>';
 }
 html+='</div><div class="legend callegend"><span><i class="dot" style="background:#3169e9"></i>历史重置（按窗口推算）</span><span><i class="dot"></i>预计下次</span><span>北京时间</span></div>';
 html+='<div class="calday">'+calDay.replaceAll('-',' / ')+(calDay===today?'　今天':'')+'</div>';
 if(calDay===forecast)html+='<div class="between calitem">'+tag(live)+'<span>预计 '+stamp(live.end).slice(11,16)+' 重置</span><span class="muted">如提前重置将自动更新</span></div>';
 for(const item of marks[calDay]||[]){
  html+='<div class="between calitem">'+tag(item)+'<span>'+stamp(item.start).slice(11,16)+' 重置</span><span>已用 '+item.pc+'%</span><span>'+tok(item.tally.n)+' Token</span><span class="'+(item.span<5||gapWarning(item)?'warn':'info')+'">'+(item.est?'满周约 '+tok(item.est.n)+' · ':'')+quality(item)+'</span><button class="link" data-detail="'+item.id+'">明细 '+icon('arrow')+'</button></div>';
 }
 if(!marks[calDay]&&calDay!==forecast)html+='<p class="calempty">这一天没有记录到重置。</p>';
 html+='<div class="hint calnote">仅标记有本机记录的周期和最近一次预计重置。空白日期不代表额度一定没有变化。</div>';
 modal('重置日历 · '+(a[0]?plan(a[0]):'暂无数据'),html);
 const showDay=d=>{calMonth=d.slice(0,7);calDay=d;paintCalendar()};
 $('today').onclick=()=>showDay(today);$('forecast').onclick=()=>showDay(forecast);
 for(const [id,delta] of [['prevMonth',-1],['nextMonth',1]])$(id).onclick=()=>{
   const month=moveMonth(calMonth,delta);
   const candidates=[...Object.keys(marks),forecast].filter(d=>d.startsWith(month)).sort();
   showDay(candidates.at(-1)||month+'-01');
 };
 for(const b of $('content').querySelectorAll('[data-day]'))b.onclick=()=>showDay(b.dataset.day);
 for(const b of $('content').querySelectorAll('[data-detail]'))b.onclick=()=>{
   const item=a.find(x=>x.id===b.dataset.detail);if(!item)return;
   calendarOpen=false;details(item);
   $('content').insertAdjacentHTML('afterbegin','<button id="backCalendar" class="link" style="margin-bottom:14px">‹ 返回重置日历</button>');
   $('backCalendar').onclick=()=>{calendarOpen=true;paintCalendar()};
 };
}
$('modal').addEventListener('close',()=>{if(!$('modal').open)calendarOpen=false});
$('calendar').onclick=()=>openCalendar(false);
$('fold').onclick=()=>window.quotaDesktop.fold();
window.quotaDesktop.command(name=>{
 if($('modal').open){$('modal').close();calendarOpen=false}
 if(name==='calendar'){
   if(data)openCalendar(true);else wantCalendar=true;
 }
 load();
});
function syncBar(){
 const r=list()[0];
 window.quotaDesktop.select(r?.owner||'',fx);
 if(wantCalendar){wantCalendar=false;openCalendar(true)}
 else if(calendarOpen&&$('modal').open)paintCalendar();
}
