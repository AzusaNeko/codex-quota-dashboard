const projectPage=(()=>{
 const host=$('projectPane'),M=projectMath;
 let key='all',period='half',mode='total',day='',include=true,query='',enabled=false;
 let summary,focus,chart,today,resize,showCost=false,weekUsage,accountLabel;
 function weekLine(key,model=''){
   const {n,pc}=weekUsage.read(key,model);
   const value=pc==null?(weekUsage.available?'样本不足':'暂无数据'):pc>0&&pc<.01?'＜0.01%':pc.toFixed(2)+'%';
   const detail=accountLabel+' · '+(pc==null?'本轮暂无足够的满周估算样本':
     '今日在本轮匹配到 '+num(n)+' Token ÷ 估算满周 '+num(Math.round(weekUsage.full))+' Token。仅估算本机已匹配用量。');
   return '<small class="pWeekShare" title="'+esc(detail)+'">'+((pc>0&&pc>=.01?'约 ':'')+value)+'</small>';
 }
 const amount=a=>a?.unknown&&a.unknown===a.n?null:(a?.usd||0)*fx;
 function costLabel(a){
   const n=amount(a);
   if(n===null)return '未计价';
   return (a?.unknown?'部分 ':'')+(n>0&&n<.01?'＜¥0.01':'¥'+yuan.format(n));
 }
 function priceLine(a){
   if(!showCost)return '';
   const detail=a?.unknown?'，其中 '+num(a.unknown)+' Token 未计价':'';
   return '<small class="pCost" title="标准 API 等值'+detail+'">'+costLabel(a)+'</small>';
 }
 const modelName=m=>m==='unknown'?'未识别模型':m;
 const fmt=v=>v?tok(v):'0';
 const dateLabel=d=>d?d.slice(5).replace('-','/'):'—';
 const dayValue=p=>p.days[day]||0;
 const option=(v,s)=>'<option value="'+esc(v)+'">'+esc(s)+'</option>';
 const orders=[['7','近 7 天用量'],['1','今日用量'],['30','近 30 天用量'],['last','最近活跃'],['default','项目原顺序']];
 const ranges={today:'今日','24h':'近 24 小时','7':'近 7 天','30':'近 30 天',week:'本周',month:'本月',all:'全部时间',past:'今天以前',custom:'自定义日期',calendar:'热力图区间',picked:'选中日期'};
 const storageKey='projectUsage.v1';
 let reverse=false,modelKey='',projectOrder='7',fullNumbers=false;
 let view,stat='n',visible=saved('usageChart')!=='closed',measured,rangeOptions,weekTitle='';
 let dayOnly=false;
 const validMapScope=id=>id==='half'||id==='year'||/^\d{4}$/.test(id||'');
 let settings={};
 try{settings=JSON.parse(localStorage.getItem(storageKey))||{}}catch{}
 if(orders.some(([id])=>id===settings.projectOrder))projectOrder=settings.projectOrder;
 fullNumbers=settings.fullNumbers===true;
 include=settings.include!==false;showCost=settings.showCost===true;
 if(['half','year'].includes(settings.range)||/^\d{4}$/.test(settings.range||''))period=settings.range;
 reverse=settings.reverse===true;
 if(/^\d{4}-\d\d-\d\d$/.test(settings.day||''))day=settings.day;
 const pagePrefs=(base,v)=>({
   project:typeof v?.project==='string'?v.project:base.project,
   model:typeof v?.model==='string'?v.model:base.model,
   scope:Object.hasOwn(ranges,v?.scope)?v.scope:base.scope,
   from:typeof v?.from==='string'?v.from:'',
   to:typeof v?.to==='string'?v.to:''
 });
 const pages=[
   pagePrefs({project:typeof settings.key==='string'?settings.key:'all',model:'',scope:'half'},settings.pages?.[0]),
   pagePrefs({project:'all',model:settings.modelKey||'',scope:'all'},settings.pages?.[1])
 ];
 if(validMapScope(settings.pages?.[0]?.scope))pages[0].scope=settings.pages[0].scope;
 const current=()=>pages[Number(reverse)];
 const quotaColumns=['周额度账号','今日在本轮计入Token','估算满周Token','今日占周额度（估算）'];
 const results=createUsageTable(drill,heat,quotaFields,quotaColumns);
 let initialized=false,catalogCache;
 const layouts=new Map();
 const C=projectCalendarMath;
 let mapData,activePeriod;
 const mapUI=createProjectCalendar(host,{
   metric:id=>{stat=id},
   format:full=>{fullNumbers=full;remember()},
   pick:d=>{day=d;dayOnly=true;remember();renderResults()},
   resetDay:()=>{dayOnly=false;mapUI.setScope(false);renderResults()},
   detail:d=>{
     day=d;dayOnly=true;results.reset('detail');mapUI.setScope(true);renderResults();
     $('pResult').scrollIntoView({block:'nearest'});
   },
   today:()=>{
     const p=current();
     if(today<mapData.start||today>mapData.stop)p.scope='half';
     day=today;dayOnly=true;remember();render(true);
   },
   rank:openDayRanking
 });
 function calendarFor(v,project){
   const legacy=v.unit==='hour'&&v.parts.some(x=>!x.day&&x.time.slice(0,10)!==x.until.slice(0,10));
   const todayView=legacy?usageView.analyze(summary,data.projects,usageView.range('today',today),{updated:data.meta.updated,project,include}):null;
   return C.project(v,todayView);
 }
 function openDayRanking(date,id){
   const all=usageView.analyze(summary,data.projects,activePeriod,{updated:data.meta.updated,project:'all',include});
   const view=calendarFor(all,'all').selected(date);
   const ranked=view.getRows('project').map(r=>({...r,...C.totals(r.parts)})).filter(r=>r[id]!=null)
     .sort((a,b)=>b[id]-a[id]||b.n-a.n||a.name.localeCompare(b.name,'zh-CN'));
   const label={n:'Token 用量',requests:'请求次数',cache:'缓存命中率'}[id];
   const rows=ranked.map((r,i)=>'<tr><td>'+(i+1)+'</td><td class="wrapName">'+esc(r.name)+'</td><td class="num">'+C.exact(id,r[id])+'</td></tr>').join('');
   modal('当日项目排名','<p>'+date+' · '+esc(modelKey||'全部模型')+' · 全部项目</p><div class="tablewrap"><table><thead><tr><th>排名</th><th>项目</th><th class="num">'+label+'</th></tr></thead><tbody>'+
     (rows||'<tr><td class="empty" colspan="3">当日暂无有效记录</td></tr>')+'</tbody></table></div>','usageDetail');
 }
 function calendarExport(){
   if(!mapData||!view)return;
   const rows=[['项目名称','模型','日期','当日Token','请求次数','新增输入','输出','缓存写入','缓存命中','缓存命中率','含推断工作树']];
   if(showCost)rows[0].push('API等值（元）','未定价Token','美元兑人民币汇率');
   for(const {date,valid,stats:m} of mapData.cells){
     if(!valid||dayOnly&&day!==date)continue;
     const row=[key==='all'?'全部项目':focus.name,modelKey||'全部模型',date,m?.n??'',m?.requests??'',m?.i??'',m?.o??'',m?.cacheWrite??'',m?.c??'',m?.cache==null?'':C.percentage(m.cache,true),include?'是':'否'];
     if(showCost)row.push(m?.usd==null?'':(m.usd*fx).toFixed(4),m?.unknown??'',fx);
     rows.push(row);
   }
   return saveCsv(rows,'项目热力图');
 }
 function remember(){
   try{localStorage.setItem(storageKey,JSON.stringify({key:pages[0].project,range:period,day,include,showCost,reverse,
     modelKey:pages[1].model,projectOrder,fullNumbers,pages}))}catch{}
 }
 function switchTo(show,byModel=reverse,drilling=false){
   window.quotaDesktop?.tab(show);
   enabled=show;host.hidden=!show;closeTip();results.close();resize?.disconnect();
   mapUI.dismiss();if(!show)return;
   const changed=byModel!==reverse;
   if(changed&&initialized)layouts.set(reverse,{stat,visible,period,day,dayOnly,result:results.save()});
   reverse=byModel;pageKey=reverse?'models':'projects';
   const previous=layouts.get(reverse);
   if(previous&&changed&&!drilling){
     ({stat,visible,period,day,dayOnly}=previous);
     results.restore(previous.result);
   }else if(changed||!initialized||drilling){
     results.reset(primaryTab());stat='n';dayOnly=false;
   }
   syncHeading();render(true);remember();
 }
 function primaryTab(){
   const p=current();
   return reverse?!p.model?'model':'project':p.project==='all'?'project':'model';
 }
 function drill(kind,row){
   const target=kind==='model',p=pages[Number(target)],prior=current();
   Object.assign(p,{scope:prior.scope,from:prior.from,to:prior.to,model:target?row.model:'',project:target?'all':row.key});
   if(!reverse&&dayOnly)Object.assign(p,{scope:'custom',from:day,to:day});
   else if(target&&!reverse&&validMapScope(prior.scope))Object.assign(p,{scope:'custom',from:mapData.start,to:mapData.stop});
   if(!target&&reverse&&['calendar','picked'].includes(prior.scope)){
     Object.assign(p,{scope:'custom',from:prior.scope==='picked'?day:chart.start,to:prior.scope==='picked'?day:chart.stop});
   }
   motion.beforePage(pageKey);
   switchTo(true,target,true);
   motion.afterPage(pageKey);
 }
 function chooseRange(scope){
   const p=current();
   p.scope=scope;if(!reverse){dayOnly=false;day=''}
   if(scope==='custom'){p.from=p.from||M.shift(today,-6);p.to=p.to||today}
   if(scope==='picked'||scope==='calendar')results.reset('detail');
   else results.reset(results.tab()==='heat'?primaryTab():results.tab());
   remember();render(true);
 }
 function frame(){
   initialized=true;
   $('projectOrder').innerHTML=orders.map(([k,v])=>option(k,v)).join('');
   $('projectOrder').onchange=e=>{projectOrder=e.target.value;remember();render()};
   $('pCostToggle').onchange=e=>{showCost=e.target.checked;remember();render()};
   $('pGuesses').onchange=e=>{include=e.target.checked;remember();render()};
   $('pArchive').onclick=()=>{hideFilterPanel();archive()};
   $('projectTools').addEventListener('change',e=>{
     const p=current();
     if(!reverse&&['pFrom','pTo'].includes(e.target.id)){dayOnly=false;day=''}
     switch(e.target.id){
       case 'pTime':chooseRange(e.target.value);return;
       case 'pSelect':p.project=e.target.value;results.reset(p.project!=='all'?'model':'project');break;
       case 'pModel':p.model=e.target.value;results.reset(p.model?'project':'model');break;
       case 'pFrom':p.from=e.target.value;break;
       case 'pTo':p.to=e.target.value;break;
       default:return;
     }
     remember();render(true);
   });
   $('projectTools').onclick=e=>{
     if(e.target.closest('#pReset')){
       const p=current();
       if(!reverse){
         Object.assign(p,{scope:'half',model:'',project:'all',from:'',to:''});
         day='';dayOnly=false;results.reset('project');remember();render(true);return;
       }
       Object.assign(p,{scope:'all',model:'',project:'all',from:'',to:''});
       results.reset(primaryTab());stat='n';remember();render(true);
     }
   };
   host.addEventListener('click',e=>{
     if(!reverse)return;
     const b=e.target.closest('button');if(!b)return;
     const {bin,hint,stat:id}=b.dataset;
     if(bin!=null){usageChart.detail(view.bins[+bin],showCost);return}
     if(hint){modal('指标说明','<p>'+usageChart.hints[hint]+'</p><button id="moreHelp" class="link">统计口径 '+icon('arrow')+'</button>','guide');return}
     if(id){if(id===stat&&visible)return;stat=id;visible=true}
     else if(b.id==='pToggleChart')visible=!visible;
     else return;
     savePref('usageChart',visible?'open':'closed');
     drawTrend();
   });
   for(const ev of ['pointerover','focusin'])host.addEventListener(ev,e=>{
     const b=e.target.closest('[data-bin]');if(b)usageChart.tip(b,view,stat,reverse);
   });
   for(const ev of ['pointerout','focusout'])host.addEventListener(ev,e=>{if(e.target.closest('[data-bin]'))closeTip()});
   resize=motion.resizeObserver(()=>{
     if(!reverse){mapUI.fit();return}
     if(measured?.plot.isConnected&&measured.plot.clientWidth)measured.layout();
     if($('pGrid'))fitCalendar();
   });
 }
 function controls(models,catalog){
   const p=current(),canRoll=catalog.recent?.updated===data.meta.updated;
   if(!canRoll&&p.scope==='24h')p.scope='today';
   const keys=reverse?Object.keys(ranges):['today','24h','7','30','week','month','all','past','custom'];
   const normal=keys.filter(id=>id!=='24h'||canRoll).map(id=>option(id,id==='picked'?dateLabel(day)+' 当日':ranges[id])).join('');
   const time=reverse?normal:rangeOptions+normal;
   const projects=M.pickerOrder(summary.list,today,projectOrder);
   const project=`<label class="control pSelector" title="项目 · ${orders.find(o=>o[0]===projectOrder)[1]}">${icon('folder')}
    <select id="pSelect" aria-label="查看项目">${option('all','全部项目')+projects.map(x=>option(x.key,x.name)).join('')}</select></label>`;
   const model=`<label class="control pSelector" title="筛选模型">${icon('layers')}<select id="pModel" aria-label="查看模型">${option('','全部模型')+models.map(m=>option(m.model,modelName(m.model))).join('')}</select></label>`;
   const custom=p.scope==='custom'?`<div class="pDates"><input type="date" id="pFrom" aria-label="开始日期" max="${today}"><span>至</span><input type="date" id="pTo" aria-label="截止日期" max="${today}"></div>`:'';
   const reset=!reverse||key!=='all'||modelKey||p.scope!=='all';
   const share=weekUsage.read(focus.key);
   weekTitle=accountLabel+' · 今日在本轮 '+(share.n==null?'暂无数据':num(share.n)+' Token')+' · '+(weekUsage.ready?'满周估算 '+tok(weekUsage.full)+' Token · '+quality(list()[0]):'样本不足');
   const week=p.scope==='today'?'<button id="pQuota" class="pQuota" title="'+esc(weekTitle)+'">今日占周额度 '+weekLine(focus.key)+icon('info')+'</button>':'';
   const dates=`<label class="control ${reverse?'':'projectTime'}">${icon('calendar')}<select id="pTime" aria-label="用量时间范围">${time}</select></label>${custom}`;
   motion.patch($('projectTools'),`${dates}
    <span class="divider"></span>${reverse?model+project:project+model}
    ${reset?'<button class="iconbtn" id="pReset" aria-label="重置筛选" title="重置筛选">'+icon('reset')+'</button>':''}
    <span class="pScopeLabel" title="本机已登记项目，包含全部账号。仅周额度占比按所选账号计算">本机 · 全账号</span>${week}`);
   if($('pTime'))$('pTime').value=p.scope;
   $('pSelect').value=key;$('pModel').value=modelKey;
   $('pSelect').title=(key==='all'?'全部项目':focus.name)+' · '+orders.find(o=>o[0]===projectOrder)[1];
   if($('pFrom')){$('pFrom').value=p.from;$('pTo').value=p.to}
   if($('pQuota'))$('pQuota').onclick=()=>modal('今日占周额度','<p>'+esc(weekTitle)+'</p><p>按筛选设置中的账号估算，重置前的用量不计入。项目总量仍含全部本机账号。</p>','guide');
 }
 function drawTrend(){
   closeTip();resize.disconnect();
   measured=usageChart.draw(view,stat,reverse,visible);
   if(measured)resize.observe(measured.plot);
   if($('pScroller'))resize.observe($('pScroller'));
 }
 function render(resetScroll=false){
   if(!enabled)return;
   if(!initialized)frame();
   closeTip();resize.disconnect();
   const d=data?.projects;
   $('pCostToggle').checked=showCost;$('pGuesses').checked=include;$('projectOrder').value=projectOrder;
   $('pArchive').disabled=$('export').disabled=!d?.items?.length||d.status!=='ok';
   if(!reverse){
     $('export').title='导出当前筛选下的日历数据';
     $('export').querySelector('span').textContent='导出日历数据';
   }
   if(!d||d.status!=='ok'||!d.items.length){
     mapUI.release();mapData=null;view=summary=null;$('projectTools').replaceChildren();
     const msg=!data?'正在读取项目…':d?.status==='ok'?'暂无已登记项目':'项目索引不可用';
     host.innerHTML='<div class="panel empty">'+msg+'</div>';return;
   }
   const priorDay=today,p=current();
   today=usageView.stamp(data.meta.updated).slice(0,10);
   if(catalogCache?.source!==d||catalogCache.date!==today){
     const full=M.build(d,today,true);
     catalogCache={source:d,date:today,full,models:M.compareModels(full.all.price,'',today).rows,views:new Map()};
   }
   const {full,models}=catalogCache;
   if(!models.some(x=>x.model===p.model))p.model='';
   if(!full.list.some(x=>x.key===p.project))p.project='all';
   modelKey=p.model;key=p.project;
   const subset=include+'|'+modelKey;
   if(catalogCache.subset!==subset){
     catalogCache.subset=subset;
     catalogCache.summary=modelKey||!include?M.build(d,today,include,modelKey):full;
   }
   summary=catalogCache.summary;
   focus=summary.list.find(x=>x.key===key)||summary.all;
   accountLabel=$('account').selectedOptions[0]?.textContent||'无额度账号';
   weekUsage=M.weekUsage(list()[0],data.meta.updated,include,modelKey);
   const year=today.slice(0,4),dates=Object.keys(full.all.days).sort();
   const years=[...new Set([year,...dates.map(s=>s.slice(0,4))])].sort().reverse();
   rangeOptions=option('half','近 26 周')+option('year','近 365 天')+years.map(y=>option(y,y+' 年')).join('');
   if(/^\d{4}$/.test(period)&&!years.includes(period))period='half';
   if(reverse){
     chart=M.calendar(focus.days,today,period);
     if(!day||day<chart.start||day>chart.stop||day===priorDay&&p.scope!=='picked')day=chart.stop;
   }else{
     if(p.scope==='calendar')p.scope=period;
     if(p.scope==='picked'){p.scope='custom';p.from=p.to=day||today}
     if(/^\d{4}$/.test(p.scope)&&!years.includes(p.scope))p.scope='half';
   }
   if(resetScroll&&$('projectTools').firstElementChild)motion.morph($('filters'),()=>controls(models,d));
   else controls(models,d);
   const periodRange=reverse?usageView.range(p.scope,today,dates[0],{...chart,from:p.from,to:p.to,picked:day}):
     C.range(p.scope,today,dates[0],{from:p.from,to:p.to});
   activePeriod=periodRange;
   const scope=JSON.stringify([reverse,subset,key,periodRange?.scope,periodRange?.start,periodRange?.stop,fx]);
   const revision=scope+'|'+data.meta.updated;
   const cache=catalogCache.views.get(reverse);
   if(cache?.revision===revision)view=cache.view;
   else{
     view=usageView.analyze(summary,d,periodRange,{updated:data.meta.updated,project:key,include,incomplete:!!(data.meta.errors||data.meta.skipped||!data.meta.files)});
     catalogCache.views.set(reverse,{revision,view});
   }
   if(!view){
     mapUI.release();mapData=null;$('export').disabled=true;
     host.innerHTML='<div class="panel empty">请检查日期范围，截止日不能晚于今天。</div>';return;
   }
   if(stat==='usd'&&(!showCost||!reverse)||stat==='active'&&reverse&&showCost)stat='n';
   const alert=[data.meta.errors||data.meta.skipped?'部分记录未读取':'',view.total.partial?'部分历史缺少分项':'',
      showCost&&view.total.unknown?tok(view.total.unknown)+' Token 未定价':''].filter(Boolean).join(' · ');
   const before=$('pDataScroll'),pos=before&&!resetScroll?[before.scrollLeft,before.scrollTop]:[0,0];
   const same=host.dataset.scope===scope;host.dataset.scope=scope;
   if(!reverse){
     measured=null;
     const cached=catalogCache.views.get(false);
     mapData=cached.calendar??=calendarFor(view,key);
     if(!day||day<mapData.start||day>mapData.stop||!dayOnly&&day===priorDay)day=mapData.stop;
     mapUI.render({calendar:mapData,stat,day,dayOnly,full:fullNumbers,scope});
     resize.observe($('pScroller'));
   }else{
     mapUI.release();
     motion.patch(host,'<div id="pContent">'+(alert?'<div class="notice">'+icon('info')+alert+'</div>':'')+
       usageChart.panel(view,stat,reverse,showCost,visible)+'<section id="pResult" class="panel tablePanel"></section></div>',{keep:'#pResult,#pPlot',same});
     drawTrend();
   }
   renderResults();
   if($('pDataScroll')){$('pDataScroll').scrollLeft=pos[0];$('pDataScroll').scrollTop=pos[1]}
 }
 function renderResults(){
   const scope=!reverse&&dayOnly?'picked':current().scope;
   const rows=reverse?view:dayOnly?mapData.selected(day):mapData.view;
   results.render({view:rows,byModel:reverse,onHeat:()=>{current().scope='calendar';remember();render(true)},project:key,
     projectName:key==='all'?'全部项目':focus.name,model:modelKey,showCost,include,weekUsage,weekLine,scope});
 }
 function heat(panel){
   const frame=`<div class="pHeat">
     <div class="between pHeatHead"><span id="pCaption">${chart.keys.length} 个活跃日 · ${fmt(chart.total)} Token</span>
       <div class="toolbar"><button id="pToday" class="btn">今天</button>
         <label class="control">${icon('calendar')}<select id="pRange" aria-label="日历范围">${rangeOptions}</select></label>
         </div>
     </div>
     <div class="pHeatBody"><div class="pCells">
       <div id="pScroller"><div id="pGrid" class="pGrid ${chart.n>30?'pAnnual':''}"></div></div>
       <div class="between pLegend"><button class="link" id="pAnalyzeRange">分析区间 ${icon('arrow')}</button>
       <span>少 ${[0,1,2,3,4].map(l=>'<i class="pLevel'+l+'"></i>').join('')} 多</span></div>
     </div><div id="pFocus"></div></div>
     <div class="pDayActions toolbar"><button class="btn" id="pAnalyzeDay">查看当日明细</button><button class="btn" id="pRankProjects">当日项目排名</button></div>
   </div>`;
   panel.insertAdjacentHTML('beforeend',frame);
   $('pRange').value=period;
   $('pRange').onchange=e=>{period=e.target.value;day='';dayOnly=false;remember();render(true)};
   $('pToday').onclick=()=>{if(today>chart.stop||today<chart.start)period='half';day=today;dayOnly=false;remember();render(true)};
   $('pAnalyzeRange').onclick=()=>chooseRange('calendar');
   $('pAnalyzeDay').onclick=()=>chooseRange('picked');
   $('pRankProjects').onclick=()=>{mode='picked';query='';archive()};
   const exporter=$('pExport');
   exporter.disabled=!chart.keys.length;
   exporter.onclick=()=>{
     const rows=[['项目名称','模型','日期','当日Token','含推断工作树']];
     if(showCost)rows[0].push('API等值（元）','未定价Token','美元兑人民币汇率');
     for(const c of chart.cells.filter(x=>x.valid)){
       const a=focus.price.days[c.date];
       const row=[key==='all'?'全部项目':focus.name,modelKey||'全部模型',c.date,c.value,include?'是':'否'];
       if(showCost)row.push(amount(a)===null?'':amount(a).toFixed(4),a?.unknown||0,fx);
       rows.push(row);
     }
     return saveCsv(rows,'项目热力图');
   };
   drawCalendar();detail();fitCalendar();
   resize.observe($('pScroller'));
 }
 function fitCalendar(){
   const grid=$('pGrid');
   keepVisible(grid.querySelector('[aria-pressed=true]'));
 }
 function keepVisible(cell){
   if(!cell)return;
   const sc=$('pScroller'),x=cell.getBoundingClientRect(),p=sc.getBoundingClientRect();
   if(x.left<p.left+31||x.right>p.right-3)sc.scrollLeft+=x.left-p.left-p.width*.5;
 }
 function pickDay(d,rank=false){
   if(!d)return;
   day=d;
   if(rank)mode='picked';
   if(current().scope==='picked'){remember();render();return}
   const grid=$('pGrid');
   grid.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed','false');
   const cell=grid.querySelector('[data-day="'+day+'"]');
   cell?.setAttribute('aria-pressed','true');
   keepVisible(cell);
   detail();
 }
 function drawCalendar(){
   let html='<div class="pWeekdays">'+['一','','三','','五','','日'].map(v=>'<span>'+v+'</span>').join('')+'</div>';
   let month='',lastMark=-5;
   for(let w=0;w<chart.n;w++){
     const cells=chart.cells.slice(w*7,w*7+7),head=cells.find(c=>c.valid&&c.date.slice(0,7)!==month);
     let label='';
     if(head&&w-lastMark>2){month=head.date.slice(0,7);label=Number(month.slice(5))+'月';lastMark=w}
     html+='<div class="pWeek"><span class="pMonth">'+label+'</span>';
     for(const c of cells){
       if(!c.valid){html+='<i class="pBlank"></i>';continue}
       const desc=c.date+' · '+fmt(c.value)+' Token'+(showCost?' · '+costLabel(focus.price.days[c.date]):'');
       html+='<button type="button" class="pDay pLevel'+c.level+'" data-day="'+c.date+'" aria-label="'+desc+'" aria-pressed="'+(c.date===day)+'" tabindex="'+(c.date===day?0:-1)+'"></button>';
     }
     html+='</div>';
   }
   const grid=$('pGrid');grid.classList.toggle('pAnnual',chart.n>30);
   motion.patch(grid,html);
   const show=b=>{
     const tip=$('tip'),rect=b.getBoundingClientRect();
     tip.textContent=b.getAttribute('aria-label');tip.hidden=false;
     const panel=grid.closest('.pCells').getBoundingClientRect();
     const left=Math.max(6,panel.left),right=Math.min(document.documentElement.clientWidth,panel.right)-5;
     const center=rect.left+rect.width/2;
     tip.style.left=Math.max(left,Math.min(center-tip.offsetWidth/2,right-tip.offsetWidth))+'px';
     const above=rect.top-tip.offsetHeight-7;
     tip.style.top=(above>=6?above:Math.min(rect.bottom+7,innerHeight-tip.offsetHeight-6))+'px';
   };
   const hide=()=>$('tip').hidden=true;
   grid.onpointerover=e=>{if(e.target.dataset.day)show(e.target)};
   grid.onpointerout=hide;grid.onfocusout=hide;
   grid.onclick=e=>{if(e.target.dataset.day){hide();pickDay(e.target.dataset.day,true)}};
   grid.onkeydown=e=>{
     const by={ArrowLeft:-7,ArrowRight:7,ArrowUp:-1,ArrowDown:1}[e.key];if(!by||!e.target.dataset.day)return;
     e.preventDefault();
     const b=grid.querySelector('[data-day="'+M.shift(e.target.dataset.day,by)+'"]');
     if(b){pickDay(b.dataset.day,true);b.focus({preventScroll:true});show(b)}
   };
 }
 function detail(){
   for(const b of $('pGrid').querySelectorAll('[data-day][tabindex="0"]'))b.tabIndex=-1;
   const b=$('pGrid').querySelector('[data-day="'+day+'"]');if(b)b.tabIndex=0;
   const v=dayValue(focus),ranking=chart.keys.indexOf(day);
   const best=chart.keys.slice(0,3);
   const daily=fullNumbers?num(v):tok(v,true);
   const parts=fullNumbers?focus.price.parts.filter(p=>p.day===day):[];
   const sum=k=>parts.reduce((s,p)=>s+(p[k]||0),0);
   const breakdown=fullNumbers&&v?(sum('i')+sum('c')+sum('o')===v?
     '<div class="pDailyParts">'+[['普通输入','i'],['缓存输入','c'],['输出','o'],['调用次数','requests']].map(([title,k])=>
       '<div class="between"><span>'+title+'</span><b>'+num(sum(k))+'</b></div>').join('')+'</div>':
     '<div class="hint">历史记录缺少完整分项</div>'):'';
   $('pFocus').classList.toggle('pExact',fullNumbers);
   const panel=$('pFocus'),previous=panel.dataset.day;
   panel.dataset.day=day;
   const changed=motion.patch(panel,`<div class="between pFocusTop"><strong>${day}</strong>
    <div class="segments" role="group" aria-label="用量显示方式">
     <button data-format="short" aria-pressed="${!fullNumbers}" title="按万、亿显示">简写</button>
     <button data-format="exact" aria-pressed="${fullNumbers}" title="显示完整数字和用量分项">详情</button>
    </div></div>
   <div class="pDaily" title="${num(v)} Token">${daily} <em>Token</em>${priceLine(focus.price.days[day])}</div>
   <small class="pDailyRank">${ranking<0?'当日无记录':'区间第 '+(ranking+1)+' 位'}</small>
   ${breakdown}<div class="pRankTitle">用量最高的日期</div>
   ${best.map((d,i)=>`<button class="pRank" data-peak="${d}" title="${d} · ${num(focus.days[d])} Token"><span>${i+1}</span>${dateLabel(d)}<i><b data-bar-width="${focus.days[d]*100/focus.days[best[0]]}"></b></i><strong>${fullNumbers?num(focus.days[d]):fmt(focus.days[d])}</strong></button>`).join('')||'<small>该区间暂无记录</small>'}`);
   if(changed&&previous)motion.enter(panel,previous===day?0:4,155);
   sizeBars(panel);
   $('pFocus').onclick=e=>{
     const format=e.target.closest('[data-format]');
     if(format){
       fullNumbers=format.dataset.format==='exact';remember();detail();
       $('pFocus').querySelector('[aria-pressed=true]').focus({preventScroll:true});return;
     }
     const b=e.target.closest('[data-peak]');if(b)pickDay(b.dataset.peak,true);
   };
 }
 function archive(){
   if(!summary)return;
   modal('项目跨期汇总',`<section class="pTable">
    <div class="between rowhead"><span class="count" id="pCount"></span><div class="toolbar">
      <input id="pQuery" type="search" placeholder="搜索项目" aria-label="搜索项目">
      <select id="pSort" aria-label="项目排序">
      ${option('total','累计用量')+option('today','今日用量')+option('weekShare','今日占周额度')+option('past','历史用量')+option('picked','选中日用量')+option('last','最近活跃')}</select>
      <button class="btn" id="pArchiveCsv">${icon('download')}导出</button></div></div>
    <div id="pRowsWrap" class="tablewrap"><table><thead><tr><th>项目名称</th><th class="num">今日 Token</th><th class="num">今日占周额度</th><th class="num">历史 Token</th><th class="num">累计 Token</th><th class="num" id="pPickedHead"></th><th class="num">活跃天数</th><th>峰值日期</th></tr></thead><tbody id="pRows"></tbody></table></div>
    <p>全部账号 · ${esc(modelKey||'全部模型')} · 周额度按 ${esc(accountLabel)} 估算</p></section>`,'archive');
   $('pSort').value=mode;$('pQuery').value=query;
   $('pQuery').oninput=e=>{query=e.target.value;table()};
   $('pSort').onchange=e=>{mode=e.target.value;table()};
   $('pArchiveCsv').onclick=()=>download(listed());table();
 }
 function listed(){
   const score=x=>mode==='weekShare'?weekUsage.read(x.key).n||0:mode==='picked'?dayValue(x):mode==='last'?(Date.parse(x.last)||0):x[mode];
   return summary.list.filter(p=>p.name.toLowerCase().includes(query.trim().toLowerCase())).sort((a,b)=>score(b)-score(a)||b.total-a.total||a.name.localeCompare(b.name,'zh-CN'));
 }
 function table(){
   const entries=listed(),max=Math.max(1,...entries.map(p=>p.total));
   $('pArchiveCsv').disabled=!entries.length;
   $('pCount').textContent=entries.length+' 个项目';
   $('pPickedHead').textContent='选中日 '+dateLabel(day);
   const column=(n,a)=>'<td class="num" title="'+num(n)+' Token">'+fmt(n)+priceLine(a)+'</td>';
   $('pRows').innerHTML=entries.map(p=>`<tr class="${key===p.key?'pSelected':''}" data-pkey="${esc(p.key)}">
    <td><button class="pName" title="查看 ${esc(p.name)} 的日历">${esc(p.name)}</button><div class="pMeter"><i data-bar-width="${100*p.total/max}"></i></div></td>
    ${column(p.today,p.price.today)}<td class="num">${weekLine(p.key)}</td>${column(p.past,p.price.past)}${column(p.total,p.price.total)}${column(dayValue(p),p.price.days[day])}
    <td class="num">${p.count}</td><td>${p.peak?'<button class="link" data-peak="'+p.peak+'">'+p.peak+'</button>':'—'}</td></tr>`).join('')||'<tr><td colspan="8" class="empty">没有匹配的项目</td></tr>';
   sizeBars($('pRows'));
   $('pRows').onclick=e=>{
     const row=e.target.closest('[data-pkey]');if(!row)return;
     if(e.target.dataset.peak){day=e.target.dataset.peak;period=day.slice(0,4);mode='picked'}
     $('modal').close();
     current().project=row.dataset.pkey;
     if(reverse){current().scope='calendar';results.reset('heat')}
     else{
       if(e.target.dataset.peak)current().scope=day.slice(0,4);
       dayOnly=!!e.target.dataset.peak;results.reset('model');
     }
     remember();render(true);
   };
 }
 function quotaFields(key,model=''){
   const {n,pc}=weekUsage.read(key,model);
   return [accountLabel,n??'',weekUsage.full?Math.round(weekUsage.full):'',pc===null?'':pc.toFixed(4)+'%'];
 }
 async function download(entries){
   if(!summary)return;
   if(!entries&&!reverse)return calendarExport();
   entries??=key==='all'?summary.list:[focus];
   const out=[['项目名称','统计日（北京时间）','今日Token','历史Token（今天以前）','累计Token','活跃天数','峰值日期','按日日期','当日Token','含推断工作树']];
   if(modelKey)out[0].push('所选模型');
   if(showCost)out[0].push('今日API等值（元）','历史API等值（元）','累计API等值（元）','当日API等值（元）','累计未计价Token','当日未计价Token','美元兑人民币汇率');
   const value=a=>amount(a)===null?'':amount(a).toFixed(4);
   out[0].push(...quotaColumns);
   for(const p of entries){
     const days=Object.keys(p.days).sort().reverse();
     for(const [i,d] of (days.length?days:['']).entries()){
       out.push([p.name,today,...(i===0?[p.today,p.past,p.total,p.count,p.peak]:['','','','','']),d,p.days[d]||0,include?'是':'否']);
       if(modelKey)out.at(-1).push(modelKey);
       if(showCost){
         const a=p.price;
         out.at(-1).push(...(i===0?[value(a.today),value(a.past),value(a.total)]:['','','']),
           value(a.days[d]),i===0?a.total.unknown:'',a.days[d]?.unknown||0,fx);
       }
       out.at(-1).push(...(i===0?quotaFields(p.key):quotaColumns.map(()=>'')));
     }
   }
   return saveCsv(out,'项目用量');
 }
 return {render,switchTo,download,isEditing:()=>!!enabled&&(results.isEditing()||document.activeElement?.matches('#pFrom,#pTo'))};
})();
