// A period is always the original record. Filtering never prorates official quota.
const metricDefs={
 n:['已用 Token',r=>r.tally.requests?r.tally.n:null,'n'],
 money:['API 等值',r=>r.tally.requests?amount(r.tally):null,'money'],
 est:['满周 Token 估算',r=>r.est?.n,'est'],
 quotaMoney:['满周 API 等值',r=>r.est?.usd,'est'],
 remaining:['剩余额度',r=>r.closed?r.left:100-r.pc,'remaining'],
 pc:['已用比例',r=>r.pc,'remaining'],
 curve:['额度消耗趋势',null,'remaining'],
 requests:['请求次数',r=>r.tally.requests||null,'requests'],
 cache:['缓存命中率',r=>r.tally.i+r.tally.c?100*r.tally.c/(r.tally.i+r.tally.c):null,'cache']
};
const metricValue=r=>metricDefs[metric][1]?.(r);
const metricFormat=(v,precise=false)=>{
 if(v==null)return '—';
 if(metric==='money'||metric==='quotaMoney')return money(v);
 if(metric==='requests')return num(v)+(precise?' 次':'');
 if(metric==='remaining'||metric==='pc'||metric==='cache')return neat(v)+'%';
 return precise?num(Math.round(v))+' Token':tok(v);
};
const chartHints={
 remaining:'本轮按最新额度读数显示，历史取每轮末次剩余。额度读数可能包含其他设备的消耗。',
 n:'本机在该周期内记录的普通输入、缓存输入和输出之和，不含自动审查。',
 money:'按本机各次请求的标准 API 价格折算成人民币，未定价模型不计入金额。仅供估算。',
 est:'本机完整 1% 区间的 Token 合计除以有效百分点，再乘 100。样本不足时不外推。'
};
// The ledger and local usage pages share the same KPI, disclosure and plot geometry.
function metricTile({id,name,value,note='',hint='',title='',badge='',selected=false,project=false}){
 return `<div class="kpi">
   <div class="metricHeading"><span class="metricLabel">${name}</span>
     ${hint?'<button class="infoBtn" data-hint="'+id+'" title="'+esc(hint)+'" aria-label="'+name+'统计说明">'+icon('help')+'</button>':''}
     ${badge}
   </div>
   <button class="metric" ${project?'data-stat':'data-kpi'}="${id}" aria-label="${esc(name+' '+String(value).replace(/<[^>]+>/g,''))}" aria-pressed="${selected}" title="${esc(title)}">
    <strong class="big">${value}</strong>${note?'<span class="metricNote">'+note+'</span>':''}
   </button>
 </div>`;
}
function chartDivider(id,target,visible){
 const text=visible?'收起图表':'展开图表';
 return '<div class="chartDivider"><button class="iconbtn" id="'+id+'" aria-controls="'+target+'" aria-label="'+text+'" title="'+text+'" aria-expanded="'+visible+'">'+icon('up')+'</button></div>';
}
function gridPlot(axis,items,minWidth,scrollId){
 return `<div class="chartbox"><div class="axis">${axis.map(n=>'<span>'+n+'</span>').join('')}</div>
  <div id="${scrollId}" class="chartScroll"><div class="plot" data-min="${minWidth}">
    <div class="lines">${axis.map(()=>'<i></i>').join('')}</div>${items}
  </div></div></div>`;
}
function showResetTime(r){
 const host=$('resetTime'),label=$('resetLabel'),date=$('resetAt');
 $('overviewMeta').hidden=host.hidden=!r;
 $('todayUsage').hidden=!r||!active(r);
 if(!r)return;
 const pending=r.rollingZero?.pending;
 label.textContent=pending?'重置时间待定':active(r)?'下次重置':'原定重置';
 date.hidden=!!pending;
 date.textContent=pending?'':dt(r.end);
 if(pending)date.removeAttribute('datetime');
 else date.dateTime=new Date(r.end).toISOString();
 host.title=pending?'官方周窗口尚未固定':label.textContent+' · '+stamp(r.end)+'（北京时间）';
}
function overviewPanel(r){
 const a=r.tally,ended=!active(r),selected=metricDefs[metric][2];
 const source=r.source==='official'?'官方':'本机';
 const next=r.rollingZero?.pending?'结束时间待确定':stamp(r.end);
 const price=a.requests?amount(a):null;
 const today=isoDay(now());
 const todayCalls=list().flatMap(p=>p.days).filter(([d])=>d===today);
 const todayTotal=todayCalls.reduce((sum,[,part])=>sum+part.n,0);
 $('todayTotal').textContent=todayCalls.length?tok(todayTotal):'—';
 $('todayUsage').title=todayCalls.length?'今日累计 '+num(todayTotal)+' Token · 北京时间 00:00 起，含重置前用量':'今日暂无本机计量调用';
 const tag=label=>'<span class="sourceBadge">'+label+'</span>';
 const todayInPeriod=r.days.find(([day])=>day===today)?.[1].n||0;
 const earlier=todayTotal-todayInPeriod;
 const tokenHint=ended?chartHints.n:'本轮已用从 '+dt(r.start)+' 起算，今日累计从北京时间 00:00 起算。'+
   (earlier>0?'今日累计中有 '+num(earlier)+' Token 来自今天的其他周期。':
     a.n>todayInPeriod?'本轮已用中有 '+num(a.n-todayInPeriod)+' Token 来自今天之前。':'')+
   '两项都只统计当前账号的本机用量，不含自动审查。';
 const kpi=(id,name,value,note,title,badge='')=>metricTile({id,name,value,note,title,badge,selected:selected===id,hint:id==='n'?tokenHint:chartHints[id]});
 const pace=ended||data.meta.preview||!r.pace?'':r.pace.eta&&r.pace.eta<r.end?'预计 '+dt(r.pace.eta)+' 用完':r.pace.rate?'预计够用至重置':'近期无增长';
 return `<section class="panel analysis" aria-label="周期指标">
 <div class="kpis">
   ${kpi('remaining',ended?'末次剩余':'剩余额度',neat(100-r.pc)+'<span>%</span>','',plan(r)+' · '+source+'读数 '+stamp(r.last)+' · 已用 '+neat(r.pc)+'% · '+next,tag(source))}
   ${kpi('n',ended?'该轮已用 Token':'本轮已用 Token',a.requests?tok(a.n,true):'—','',
     (a.requests?num(a.n)+' Token · '+num(a.requests)+' 次调用':'暂无本机计量')+(!ended&&todayCalls.length?' · 今日累计 '+num(todayTotal)+' Token（北京时间 00:00 起）':''))}
   ${kpi('money','API 等值',money(price),!a.requests?'':price==null?'未定价':a.unknown?'部分未定价':'',price==null?'无可用金额':money(price)+' · 1 美元 = '+fx+' 元',tag('估算'))}
   ${kpi('est','满周 Token 估算',r.est?tok(r.est.n,true):'—',
     !r.est?'样本不足':gapWarning(r)||r.est.level==='低'?'<span class="warn">'+quality(r)+'</span>':'',
     r.est?num(Math.round(r.est.n))+' Token · '+quality(r)+' · '+r.span+' 个有效点':'等待完整的 1% 区间')}
 </div>
 ${chartDivider('toggleChart','plot',chartVisible)}
 <div class="chartFold"><div class="foldInner">
 <div class="chartTools between" id="overviewTools">
   <div class="flex chartTitle"><h2 id="chartName"></h2>${pace?'<span class="paceHint" title="按近期速度估算">'+pace+'</span>':''}</div>
   <div class="toolbar">
     <div id="zoom" class="segments" hidden></div>
     <label class="control chartPick"><select id="chartMode" aria-label="图表指标">
       ${Object.entries(metricDefs).filter(([key])=>!['requests','cache'].includes(key)).map(([key,[name]])=>'<option value="'+key+'">'+name+'</option>').join('')}
     </select></label>
   </div>
 </div>
 <div id="plot"></div></div></div>
 </section>`;
}
function bars(periods){
 const records=periods.slice().reverse(),values=records.map(metricValue);
 const percent=['remaining','pc','cache'].includes(metric),currency=['money','quotaMoney'].includes(metric);
 const max=values.reduce((v,x)=>Math.max(v,x||0),0);
 if(!values.some(x=>x!=null)){
   return '<div class="plotwait">'+(metric==='est'||metric==='quotaMoney'?'当前周期暂无可用的满周估算样本':'当前范围暂无可绘制的数据')+'</div>';
 }
 const u=currency?fx:1,power=10**Math.floor(Math.log10((max*u||1)/4));
 const step=percent?25:Math.max(currency ? .01 : 1,Math.ceil(max*u/(4*power))*power);
 const high=step*4;
 const tick=x=>percent?neat(x)+'%':currency?'¥'+tok(x):tok(x);
 const axis=Array.from({length:5},(_,i)=>tick((4-i)*step));
 const crossesYear=stamp(records[0].start).slice(0,4)!==stamp(periods[0].start).slice(0,4);
 const bars=records.map((r,i)=>{
   const v=values[i],warning=(metric==='est'||metric==='quotaMoney')&&gapWarning(r);
   const desc=stamp(r.start).slice(0,16)+' · '+plan(r)+' · '+metricDefs[metric][0]+' '+metricFormat(v,true);
   const repeatedDay=i>0&&isoDay(records[i-1].start)===isoDay(r.start);
   const when=repeatedDay?stamp(r.start).slice(11,16):crossesYear?stamp(r.start).slice(2,10).replaceAll('-','/'):axisDate(r.start);
   return `<button class="bar${warning?' uncertain':''}" data-open="${r.id}" aria-label="${esc(desc)}">
    ${v==null?'<span class="missing">—</span>':'<span class="column'+(v===0?' zero':'')+'" data-bar-height="'+100*v*u/high+'"></span>'}
    <time>${when}</time></button>`;
 }).join('');
 return gridPlot(axis,bars,records.length*(crossesYear?64:39),'scroll');
}
function barTooltip(b){
 const r=list().find(x=>x.id===b.dataset.open);if(!r)return;
 const value=metricValue(r);
 const note=value==null?(['quotaMoney','money'].includes(metric)&&r.tally.unknown?'包含未定价模型':'暂无可用数据'):metricFormat(value,true);
 showTip(b,stamp(r.start)+' · '+plan(r)+'\n'+metricDefs[metric][0]+'　'+note+'\n已用 '+neat(r.pc)+'% · '+r.span+' 个有效点'+
   (['quotaMoney','est'].includes(metric)?'\n'+quality(r):''));
}
let curveData=null;
function livePlot(r){
 const last=r.last,start=Math.max(r.first,zoom?last-zoom*3600000:0);
 const points=(r.curve||r.timeline).filter(p=>p.t>=start);
 const p=active(r)?r.pace:null,prev=list()[list().indexOf(r)+1];
 const stats=[
   ['消耗速度',p?neat(p.rate)+' 点 / 小时':active(r)?'等待连续读数':'—',p?'近 '+p.minutes+' 分钟平均':'需至少连续观测 10 分钟'],
   ['预计用完',paceText(r),'按近期速度推算'],
   ['上轮末次剩余',prev?residual(prev):'—',prev?stamp(prev.last):'暂无上轮记录'],
   ['满周估算较上轮',deltaText(r),r.comparison?(!r.comparison.samePlan?'套餐已变化':r.comparison.weak?'样本少或有缺口':'按可用 Token 比较'):'两轮都需有效样本']
 ];
 const speed='<div class="speed">'+stats.map(([k,v,n])=>'<div title="'+n+'"><span>'+k+'</span><b>'+v+'</b></div>').join('')+'</div>';
 if(points.length<2||last<=start)return '<div class="plotwait">等待更多额度读数</div>'+speed;
 let low=100,high=0;
 for(const b of points){low=Math.min(low,b.pc);high=Math.max(high,b.pc)}
 low=Math.max(0,Math.floor(low-1));high=Math.min(100,Math.ceil(high+1));
 const x=t=>1000*(t-start)/(last-start),y=pc=>(high-pc)*160/Math.max(1,high-low);
 const paths=['','',''];
 for(let i=1;i<points.length;i++){
   const a=points[i-1],b=points[i],uncertain=b.pc-a.pc>1||b.t-a.t>900000||b.pc<a.pc;
   paths[uncertain?2:b.live?0:1]+='M'+x(a.t).toFixed(2)+' '+y(a.pc).toFixed(2)+'H'+x(b.t).toFixed(2)+'V'+y(b.pc).toFixed(2);
 }
 curveData={points,start,last,low,high,index:points.length-1};
 const axis=Array.from({length:5},(_,i)=>'<span>'+neat(high-(high-low)*i/4)+'%</span>').join('');
 const stamps=Array.from({length:5},(_,i)=>{
   const t=start+i*(last-start)/4;
   return '<span>'+(isoDay(last)!==isoDay(start)?dt(t):stamp(t).slice(11,last-start<300000?19:16))+'</span>';
 }).join('');
 return `<div class="chartbox"><div class="axis">${axis}</div><div class="curveFrame">
   <button id="curvePlot" data-open="${r.id}" aria-label="已用比例曲线，左右键查阅读数，回车查看周期详情">
   <span class="lines"><i></i><i></i><i></i><i></i><i></i></span>
   <svg viewBox="0 0 1000 160" preserveAspectRatio="none" aria-hidden="true">
    ${paths.map((d,i)=>d?'<path class="stroke'+i+'" fill="none" vector-effect="non-scaling-stroke" d="'+d+'"/>':'').join('')}
   </svg><span id="cross" hidden><i></i></span></button>
   <div class="timeAxis between">${stamps}</div></div></div>
   <div class="legend"><span><i class="series"></i>官方读数</span><span><i class="series local"></i>本机记录</span>
   <span>虚线为读数间隔或跳变</span><span class="endNote">${dt(r.start)} 起</span></div>${speed}`;
}
function showReading(index){
 if(!curveData)return;
 const {points,start,last,low,high}=curveData;
 const p=points[index];if(!p)return;
 curveData.index=index;
 const bar=$('cross');bar.hidden=false;
 bar.style.left=(p.t-start)*100/(last-start)+'%';
 bar.firstElementChild.style.top=(high-p.pc)*100/(high-low)+'%';
 showTip(bar.firstElementChild,stamp(p.t)+' · '+(p.live?'官方':'本机')+'\n已用 '+neat(p.pc)+'%　剩余 '+neat(100-p.pc)+'%');
}
function drawChart(periods=filteredPeriods()){
 const plot=$('plot');if(!plot)return;
 curveData=null;closeTip();
 const toggle=$('toggleChart'),live=metric==='curve';
 if($('chartMode'))$('chartMode').value=metric;
 $('chartName').textContent=live?'已用比例 · '+(zoom?zoom+' 小时':'全周期'):pageKey==='history'?metricDefs[metric][0]+' · 按周期':'各周期对比';
 $('overviewTools').hidden=!chartVisible;
 toggle.title=chartVisible?'收起图表':'展开图表';
 toggle.setAttribute('aria-label',toggle.title);toggle.setAttribute('aria-expanded',String(chartVisible));
 for(const btn of document.querySelectorAll('[data-kpi]'))btn.setAttribute('aria-pressed',String(btn.dataset.kpi===metricDefs[metric][2]));
 motion.fold(plot,chartVisible);
 if($('zoom'))$('zoom').hidden=!live||!chartVisible;
 if(!chartVisible)return;
 if($('zoom'))motion.patch($('zoom'),live?[[0,active(periods[0])?'本轮':'全周期'],[24,'24 小时'],[1,'1 小时']].map(([h,s])=>'<button data-zoom="'+h+'" aria-pressed="'+(h===zoom)+'">'+s+'</button>').join(''):'');
 const old=plot.dataset.metric;plot.dataset.metric=metric;
 const changed=motion.patch(plot,live?livePlot(periods[0]):bars(periods));
 if(changed&&old&&old!==metric)motion.enter(plot,0,180);
 if(live)motion.line(plot,changed);
 if($('scroll')){
   const area=plot.querySelector('.plot');area.style.minWidth=area.dataset.min+'px';
   sizeBars(plot);if(changed&&old!==metric)$('scroll').scrollLeft=$('scroll').scrollWidth;
 }
 const curve=$('curvePlot');
 if(curve){
   curve.onpointermove=e=>{
     const bounds=curve.getBoundingClientRect(),{points,start,last}=curveData;
     const t=start+(last-start)*(e.clientX-bounds.left)/bounds.width;
     let a=0,b=points.length-1;
     while(a<b){const m=(a+b)>>1;if(points[m].t<t)a=m+1;else b=m}
     showReading(a>0&&t-points[a-1].t<points[a].t-t?a-1:a);
   };
   curve.onkeydown=e=>{
     const diff={ArrowLeft:-1,ArrowRight:1}[e.key];if(!diff)return;
     e.preventDefault();showReading(curveData.index+diff);
   };
   curve.onfocus=()=>showReading(curveData.index);
   curve.onblur=curve.onpointerleave=()=>{closeTip();$('cross').hidden=true};
 }
}
function bindCharts(){
 const root=$('body');
 root.addEventListener('click',e=>{
   const target=e.target.closest('button,[data-open]');if(!target)return;
   const {kpi,zoom:scale,open,hint}=target.dataset;
   if(open){const r=list().find(r=>r.id===open);if(r)details(r);return}
   if(hint){modal('指标说明','<p>'+esc(target.title)+'</p><button class="link" id="moreHelp">查看全部统计口径 '+icon('arrow')+'</button>','guide');return}
   if(kpi){if(metric===kpi&&chartVisible)return;metric=kpi;chartVisible=true}
   else if(scale!=null){if(zoom===Number(scale))return;zoom=Number(scale)}
   else if(target.id==='toggleChart')chartVisible=!chartVisible;
   else return;
   savePref('chart',chartVisible?'open':'closed');drawChart();
 });
 root.addEventListener('change',e=>{
   if(e.target.id==='chartMode'){
     metric=e.target.value;chartVisible=true;savePref('chart','open');drawChart();
   }
 });
 for(const ev of ['pointerover','focusin'])root.addEventListener(ev,e=>{
   const b=e.target.closest('.bar');if(b)barTooltip(b);
 });
 for(const ev of ['pointerout','focusout'])root.addEventListener(ev,e=>{
   if(e.target.closest('.bar'))closeTip();
 });
}
