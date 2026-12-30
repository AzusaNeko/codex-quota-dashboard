// A project page owns one persistent grid. Changing metrics touches only the
// selected indicator, cell colors, legend and current date; tables keep focus.
function createProjectCalendar(host,handlers){
 const M=projectCalendarMath;
 const titles={n:'Token 用量',requests:'请求次数',cache:'缓存命中率',i:'新增输入',o:'输出',cacheWrite:'缓存写入',c:'缓存命中'};
 const unit=id=>id==='requests'?'次':id==='cache'?'':'Token';
 const hints={
   n:'合计本机已登记项目的输入与输出 Token。缓存命中已计入输入，缓存写入不再重复相加。排除自动审查和重复计量。',
   requests:'按原有去重规则统计本机计量请求。历史记录没有完整分项时显示“—”。',
   cache:'累计缓存命中 Token ÷ 累计输入 Token。按原始数量计算，不平均每日百分比。没有有效输入或分项不完整时显示“—”。',
   i:'输入 Token 减去缓存读取量。与缓存命中量相加即为总输入。',
   o:'取原始输出 Token 总量，推理输出不再额外相加。',
   cacheWrite:'读取日志中单独记录的 cache_write_input_tokens。明确记录为零时显示 0，部分或全部记录未提供此字段时显示“—”。费用估算不代表写入量。',
   c:'实际从缓存读取的输入 Token 数量。它是命中率的分子，单位为 Token。'
 };
 const short=(id,value)=>id==='cache'?M.percentage(value):M.compact(value);
 const valueText=(id,v,full=false)=>{
   if(v==null)return '—';
   return (full?M.exact(id,v):short(id,v))+(unit(id)?' '+unit(id):'');
 };
 const nextDay=(d,delta)=>projectMath.shift(d,delta);
 const axes=['一','二','三','四','五','六','日'];
 const fields=['n','requests','cache'];
 const secondary=['i','o','cacheWrite','c'];
 let state,gridKey='',cells=[],expanded=saved('projectDetails','closed')==='open';
 let anchor,timer;
 const tip=document.createElement('div');
 tip.id='projectNumberTip';tip.hidden=true;tip.setAttribute('role','tooltip');
 document.body.append(tip);
 function dismiss(){
   clearTimeout(timer);tip.hidden=true;anchor=null;
 }
 function precise(el){
   if(!el||!el.dataset.exact||el.dataset.exact==='—'){dismiss();return}
   if(el===anchor)return;
   dismiss();anchor=el;
   timer=setTimeout(()=>{
     if(anchor!==el||!el.isConnected||document.hidden)return;
     const r=el.getBoundingClientRect();
     if(!r.width||!r.height||r.bottom<=0||r.top>=innerHeight)return;
     tip.textContent=el.dataset.exact;tip.hidden=false;
     const w=tip.offsetWidth,h=tip.offsetHeight,edge=document.documentElement.clientWidth-7;
     const side=r.right+w+10<=edge;
     const x=side?r.right+9:r.left+(r.width-w)/2;
     const y=side?r.top+(r.height-h)/2:r.top>h+9?r.top-h-7:r.bottom+7;
     tip.style.left=Math.max(7,Math.min(edge-w,x))+'px';
     tip.style.top=Math.max(6,Math.min(innerHeight-h-6,y))+'px';
   },200);
 }
 host.addEventListener('pointerover',e=>{
   const target=e.target.closest('[data-exact]');
   if(target)precise(target);
 });
 host.addEventListener('pointerout',e=>{
   const target=e.target.closest('[data-exact]');
   if(target&&!target.contains(e.relatedTarget))dismiss();
 });
 host.addEventListener('focusin',e=>{
   if(e.target.matches('#projectSummary button[role=radio]:focus-visible'))precise(e.target.querySelector('[data-exact]'));
   if(e.target.matches('#projectSummary [data-exact]:focus-visible'))precise(e.target);
 });
 host.addEventListener('focusout',dismiss);
 document.addEventListener('visibilitychange',dismiss);
 window.addEventListener('scroll',dismiss,true);
 window.addEventListener('resize',dismiss);
 function line(id,v,primary){
   const exact=M.exact(id,v);
   const heading='<div class="metricHeading"><span class="metricLabel">'+titles[id]+'</span>'+
     '<button type="button" class="infoBtn" data-explain="'+id+'" aria-label="'+titles[id]+'统计说明">'+icon('help')+'</button></div>';
   const numeral='<strong class="big" data-exact="'+exact+'"'+(primary||v==null?'':' tabindex="0" aria-label="'+titles[id]+' '+exact+'"')+'>'+short(id,v)+'</strong>';
   if(!primary)return '<div class="projectPart" data-part="'+id+'">'+heading+numeral+'</div>';
   const chosen=state.stat===id;
   return '<div class="kpi">'+heading+'<button type="button" class="metric" role="radio" aria-controls="pGrid" data-stat="'+id+'" tabindex="'+(chosen?0:-1)+
    '" aria-checked="'+chosen+'" aria-label="'+titles[id]+' '+exact+'">'+numeral+'</button></div>';
 }
 function drawFrame(same){
   const sums=state.calendar.view.total;
   const main=fields.map(id=>line(id,sums[id],true)).join('');
   const extra=secondary.map(id=>line(id,sums[id],false)).join('');
   const toggleText=expanded?'收起详细统计':'展开详细统计';
   motion.patch(host,'<div id="pContent" class="projectOnly">'+
     '<section class="panel analysis" id="projectSummary">'+
       '<div class="kpis projectKpis" role="radiogroup" aria-label="热力图统计指标">'+main+'</div>'+
       '<div id="pDetails" class="chartFold"'+(expanded?'':' data-folded inert aria-hidden="true"')+'><div class="foldInner"><div class="projectParts">'+extra+'</div></div></div>'+
       '<div class="chartDivider"><button id="pToggleDetails" class="iconbtn" aria-expanded="'+expanded+'" aria-controls="pDetails" aria-label="'+toggleText+'">'+icon('up')+'</button></div>'+
       '<div id="projectCalendar"></div>'+
     '</section><section id="pResult" class="panel tablePanel"></section></div>',{same,keep:'#projectCalendar,#pResult'});
   const box=$('projectSummary');
   for(const [i,el] of [...box.querySelectorAll('.kpi [data-exact],.projectPart [data-exact]')].entries()){
     const key=fields.concat(secondary)[i],str=M.exact(key,sums[key]);el.dataset.exact=str;
     if(i>=fields.length){
       if(str==='—'){el.removeAttribute('tabindex');el.removeAttribute('aria-label')}
       else{el.tabIndex=0;el.setAttribute('aria-label',titles[key]+' '+str)}
     }
   }
   box.onclick=e=>{
     const button=e.target.closest('button');if(!button)return;
     const id=button.dataset.stat,explain=button.dataset.explain;
     if(id){selectMetric(id);return}
     if(explain){dismiss();modal(titles[explain]+'统计说明','<p>'+hints[explain]+'</p>','guide');return}
     if(button.id==='pToggleDetails'){
       expanded=!expanded;savePref('projectDetails',expanded?'open':'closed');
       button.setAttribute('aria-expanded',String(expanded));
       button.setAttribute('aria-label',expanded?'收起详细统计':'展开详细统计');
       $('pDetails').inert=!expanded;
       $('pDetails').toggleAttribute('data-folded',!expanded);
       $('pDetails').setAttribute('aria-hidden',String(!expanded));dismiss();
     }
   };
   box.onkeydown=e=>{
     const id=e.target.dataset.stat;
     if(!id||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(e.key))return;
     e.preventDefault();
     const i=e.key==='Home'?0:e.key==='End'?2:(fields.indexOf(id)+(['ArrowRight','ArrowDown'].includes(e.key)?1:2))%3;
     selectMetric(fields[i]);box.querySelector('[data-stat="'+fields[i]+'"]').focus({preventScroll:true});
   };
 }
 function selectMetric(id){
   if(state.stat===id)return;
   dismiss();closeTip();state.stat=id;handlers.metric(id);
   for(const btn of $('projectSummary').querySelectorAll('[data-stat]')){
     const chosen=btn.dataset.stat===id;
     btn.setAttribute('aria-checked',String(chosen));btn.tabIndex=chosen?0:-1;
   }
   paint();showDate(true);
 }
 function mount(){
   const container=$('projectCalendar');
   if(container.querySelector('#pGrid'))return false;
   container.innerHTML='<div class="between pHeatHead"><span id="pCaption"></span><div class="toolbar">'+
     '<button class="btn" id="pToday">今天</button></div></div>'+
     '<div class="pHeatBody"><div class="pCells">'+
       '<div id="pScroller"><div id="pGrid" class="pGrid" role="group" aria-label="每日用量"></div></div>'+
       '<div class="between pLegend"><span class="calendarScope"><span id="pTableScope"></span><button id="pAnalyzeRange" class="link">查看整个区间</button></span>'+
       '<span class="calendarKey"><span id="pLegendLow"></span>'+[0,1,2,3,4].map(n=>'<i class="pLevel'+n+'"></i>').join('')+'<span id="pLegendHigh"></span></span></div>'+
     '</div><div id="pFocus"></div></div>'+
     '<div class="pDayActions toolbar"><button class="btn" id="pAnalyzeDay">查看当日明细</button><button class="btn" id="pRankProjects">当日项目排名</button></div>';
   $('pToday').onclick=()=>handlers.today();
   $('pAnalyzeRange').onclick=()=>handlers.resetDay();
   $('pAnalyzeDay').onclick=()=>handlers.detail(state.day);
   $('pRankProjects').onclick=()=>handlers.rank(state.day,state.stat);
   const grid=$('pGrid');
   const show=btn=>{if(btn?.dataset.day)showTip(btn,btn.getAttribute('aria-label'))};
   grid.onpointerover=e=>show(e.target.closest('[data-day]'));
   grid.onpointerout=grid.onfocusout=closeTip;
   grid.onclick=e=>{
     const btn=e.target.closest('[data-day]');if(!btn)return;
     closeTip();pick(btn.dataset.day);
   };
   grid.onkeydown=e=>{
     const short=grid.classList.contains('shortRange');
     const delta=(short?{ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7}:{ArrowLeft:-7,ArrowRight:7,ArrowUp:-1,ArrowDown:1})[e.key];
     if(!delta||!e.target.dataset.day)return;
     e.preventDefault();
     const d=nextDay(e.target.dataset.day,delta);
     const btn=grid.querySelector('[data-day="'+d+'"]');
     if(btn){pick(d);btn.focus({preventScroll:true});show(btn)}
   };
   return true;
 }
 function buildGrid(){
   const {calendar}=state,grid=$('pGrid');
   const key=calendar.start+'/'+calendar.stop;
   if(gridKey===key&&cells.length&&cells[0].isConnected)return;
   gridKey=key;
   const short=calendar.count<=70;
   grid.classList.toggle('shortRange',short);
   grid.classList.toggle('pAnnual',calendar.weeks>32);
   grid.style.setProperty('--weeks',calendar.weeks);
   let html=short?axes.map(v=>'<span class="shortWeek">'+v+'</span>').join(''):
      '<div class="pWeekdays">'+axes.map((v,i)=>'<span>'+(i%2?'':v)+'</span>').join('')+'</div>';
   let month='',mark=-5;
   for(let w=0;w<calendar.weeks;w++){
     const week=calendar.cells.slice(w*7,w*7+7);
     if(!short){
       const head=week.find(c=>c.valid&&c.date.slice(0,7)!==month);
       let title='';
       if(head&&w-mark>2){month=head.date.slice(0,7);mark=w;title=Number(month.slice(-2))+'月'}
       html+='<div class="pWeek"><span class="pMonth">'+title+'</span>';
     }
     for(const c of week){
       const label=short?c.date.slice(5).replace('-','/'):'';
       html+=c.valid?'<button type="button" class="pDay" tabindex="-1" data-day="'+c.date+'">'+label+'</button>':'<i class="pBlank"></i>';
     }
     if(!short)html+='</div>';
   }
   motion.patch(grid,html);cells=Array.from(grid.querySelectorAll('[data-day]'));
 }
 function paint(){
   const {stat,calendar}=state,metric=calendar.metrics[stat];
   $('pGrid').setAttribute('aria-label','每日'+titles[stat]);
   $('pLegendLow').textContent=stat==='cache'?'低':'少';
   $('pLegendHigh').textContent=stat==='cache'?'高':'多';
   for(const cell of cells){
     const d=cell.dataset.day,v=calendar.days.get(d)?.[stat];
     const level='pDay pLevel'+metric.level(v);
     if(cell.className!==level)cell.className=level;
     const label=d+' · '+(stat==='cache'?'缓存命中率 ':'')+valueText(stat,v,true);
     if(cell.getAttribute('aria-label')!==label)cell.setAttribute('aria-label',label);
   }
 }
 function fit(){
   const grid=$('pGrid'),scroller=$('pScroller');if(!grid||!scroller||!state)return;
   const weeks=state.calendar.weeks;
   const width=scroller.clientWidth-34;
   if(!grid.classList.contains('shortRange')&&width>0){
     const gap=Math.max(2,Math.min(5,Math.round(width/weeks*.15)));
     const side=Math.max(10,Math.min(innerHeight<680?17:innerHeight<820?20:24,Math.round(width/weeks)-gap));
     if(grid.style.getPropertyValue('--day-size')!==side+'px')grid.style.setProperty('--day-size',side+'px');
     if(grid.style.getPropertyValue('--heat-gap')!==gap+'px')grid.style.setProperty('--heat-gap',gap+'px');
   }
   const cell=grid.querySelector('[aria-pressed=true]');
   if(!cell||scroller.scrollWidth<=scroller.clientWidth+1)return;
   const a=cell.getBoundingClientRect(),b=scroller.getBoundingClientRect();
   if(a.left<b.left+29||a.right>b.right-3)scroller.scrollLeft+=a.left-b.left-b.width*.5;
 }
 function setScope(single){
   state.dayOnly=single;
   $('pTableScope').textContent=single?state.day+' 明细':state.calendar.start+' – '+state.calendar.stop;
   $('pAnalyzeRange').hidden=!single;
 }
 function pick(date){
   state.day=date;showDate(true);fit();setScope(true);handlers.pick(date);
 }
 function showDate(animate=false){
   const {calendar,stat,day,full}=state,days=calendar.days;
   const grid=$('pGrid'),active=grid.querySelector('[data-day="'+day+'"]');
   const old=grid.querySelector('[aria-pressed=true]');
   if(old&&old!==active){old.tabIndex=-1;old.setAttribute('aria-pressed','false')}
   if(active){active.tabIndex=0;active.setAttribute('aria-pressed','true')}
   const panel=$('pFocus'),m=days.get(day),value=m?.[stat];
   const keys=calendar.metrics[stat].keys,rank=keys.indexOf(day);
   const primary=valueText(stat,value,full);
   const extras=full?'<div class="pDailyParts">'+secondary.map(k=>'<div><span>'+titles[k]+'</span><b>'+M.exact(k,m?.[k])+'</b></div>').join('')+'</div>':'';
   const best=keys.slice(0,3);
   const ranking=best.map((d,i)=>'<button class="pRank" data-peak="'+d+'"><span>'+(i+1)+'</span><span>'+d.slice(5).replace('-','/')+'</span><strong>'+
      (full?M.exact(stat,days.get(d)[stat]):short(stat,days.get(d)[stat]))+'</strong></button>').join('');
   const changed=motion.patch(panel,'<div class="between pFocusTop"><strong>'+day+'</strong>'+
     '<div class="segments" role="group" aria-label="用量显示方式">'+
     '<button data-format="short" aria-pressed="'+!full+'">简写</button><button data-format="exact" aria-pressed="'+full+'">详情</button></div></div>'+
     '<div class="pDayMetric"><span class="pDayMetricLabel">'+titles[stat]+'</span><div class="pDaily" data-exact="'+M.exact(stat,value)+'">'+primary+'</div></div>'+
     '<small class="pDailyRank">'+(rank<0?(m?'缺少有效数据':'当日无记录'):'区间第 '+(rank+1)+' 位')+'</small>'+extras+
     '<div class="pRankTitle">'+({n:'用量最高的日期',requests:'请求最多的日期',cache:'命中率最高的日期'})[stat]+'</div>'+
     '<div class="mapRanks">'+(ranking||'<small>该区间暂无有效记录</small>')+'</div>');
   if(changed&&animate){
     motion.enter(panel.querySelector('.pDayMetric'),3,150);
     motion.enter(panel.querySelector('.mapRanks'),3,150);
     motion.enter(panel.querySelector('.pDailyParts'),3,135);
   }
   panel.onclick=e=>{
     const format=e.target.closest('[data-format]');
     if(format){
       if((format.dataset.format==='exact')===state.full)return;
       state.full=!state.full;handlers.format(state.full);showDate(true);return;
     }
     const peak=e.target.closest('[data-peak]');if(peak)pick(peak.dataset.peak);
   };
 }
 function render(next){
   dismiss();
   const same=state?.scope===next.scope&&!!$('projectSummary');
   const before=state?.day;
   state=next;
   drawFrame(same);
   const fresh=mount();
   $('pCaption').textContent=state.calendar.active.length+' 个活跃日';
   buildGrid();paint();showDate(!fresh&&before!==state.day);fit();setScope(state.dayOnly);
   if(fresh)motion.enter($('projectCalendar'),4);
 }
 function release(){dismiss();state=null;cells=[];gridKey=''}
 return {render,release,fit,dismiss,setScope};
}
