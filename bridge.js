'use strict';
(()=>{
 const invoke=(op,...args)=>window.__TAURI__.core.invoke('ui',{op,args});
 const handlers=Object.create(null);
 window.__quotaDispatch=({event,data})=>handlers[event]?.(data);
 if(location.pathname.endsWith('/float.html')){
   window.quotaFloat=Object.freeze({action:name=>invoke('bar',name),warning:h=>handlers.warning=h,visible:h=>handlers.visible=h,update:h=>handlers.bar=h});
   return;
 }
 for(const [name,v] of Object.entries(window.__quotaMigration||{})){
   try{if(!localStorage.getItem(name))localStorage.setItem(name,v)}catch{}
 }
 delete window.__quotaMigration;
 handlers.suspended=state=>motion.suspend(state);
 const win=window.__quotaTitlebar&&window.__TAURI__.window.getCurrentWindow();
 window.quotaDesktop=Object.freeze({
   titlebar:win?Object.freeze({
     minimize:()=>win.minimize(),toggle:()=>win.toggleMaximize(),
     maximized:()=>win.isMaximized(),close:()=>win.close()
   }):null,
   signals:(op,id)=>invoke('signals',op,id),onSignals:h=>handlers.signals=h,
   options:(name,val)=>invoke('opts',name,val),changed:h=>handlers.info=h,
   preview:style=>invoke('preview',style),
   fold:()=>invoke('fold'),select:(...args)=>invoke('select',...args),
   tab:show=>invoke('tab',show),command:h=>handlers.command=h,
   read:(force,known)=>invoke('read',!!force,known),save:csv=>invoke('save',csv)
 });
 document.addEventListener('click',e=>{
   const a=e.target.closest('a[href]');
   if(a){e.preventDefault();invoke('site',a.href)}
 });
 window.addEventListener('DOMContentLoaded',()=>invoke('ready'),{once:true});
})();

if(window.__quotaTest)window.addEventListener('DOMContentLoaded',async()=>{
 const log=s=>window.__TAURI__.core.invoke('ui',{op:'test',args:[s]});
 const expect=(v,label)=>{if(!v)throw Error(label)};
 const click=id=>document.getElementById(id).click();
 const wait=async f=>{for(let i=0;i<150;i++){if(await f())return;await new Promise(r=>setTimeout(r,120))}throw Error('timeout '+String(f).slice(0,120))};
 try{
   await wait(()=>typeof data!=='undefined'&&data?.accounts?.length>0);
   const logo=document.querySelector('.brand img.logo');
   await logo.decode();
   expect(logo.naturalWidth===96&&logo.naturalHeight===96,'dashboard logo');
   await log('brand image decoded: '+logo.naturalWidth+'px');
   expect(data.projects?.attributed===1440,'fixture total');
   expect(document.querySelector('[data-kpi=remaining] .big').textContent.includes('95%'),'weekly quota');
   if(localStorage.getItem('smoke-reopen')){
     await wait(()=>!document.getElementById('projectPane').hidden);
     expect(document.getElementById('pSelect').selectedOptions[0].textContent==='Demo','restored project');
     await log('PASS');return;
   }
   await document.fonts.ready;
   await log('viewport '+innerWidth+'x'+innerHeight+' DPR '+devicePixelRatio+' · first ledger and chart '+Math.round(performance.now())+'ms');
   if(innerWidth>=780&&innerWidth<=1090){
     const rail=document.getElementById('railToggle');
     expect(rail.getAttribute('aria-expanded')==='false','initial compact rail');
     click('railToggle');
     const right=document.getElementById('sidebar').getBoundingClientRect().right;
     for(const selector of ['.workspace','#pageTitle','#filters','.kpi','#plot','.tablePanel']){
       expect(document.querySelector(selector).getBoundingClientRect().left>=right-1,'sidebar covers '+selector);
     }
     click('historyTab');click('overviewTab');
     expect(rail.getAttribute('aria-expanded')==='true','keep sidebar open on navigation');
     expect(document.documentElement.scrollWidth<=document.documentElement.clientWidth+1,'expanded rail fits');
     click('railToggle');
     await log('narrow sidebar: non-overlapping header, filters, metrics, chart and table');
   }
   if(window.quotaDesktop.titlebar){
     const header=document.querySelector('header.top'),buttons=[...header.querySelectorAll('#windowControls button')];
     expect(buttons.map(b=>b.id).join(',')==='winMinimize,winMaximize,winClose','titlebar button order');
     expect(header.offsetHeight===document.querySelector('.brand').offsetHeight,'one aligned titlebar');
     const [min,max,close]=buttons.map(b=>b.getBoundingClientRect());
     const settings=document.getElementById('filterSettings').getBoundingClientRect();
     expect(min.left>settings.right&&min.top===max.top&&min.top===close.top&&close.right<=innerWidth,'caption buttons fit');
     click('filterSettings');
     const panel=document.getElementById('filterPanel').getBoundingClientRect();
     expect(Math.abs(panel.right-settings.right)<2&&panel.top>=settings.bottom&&panel.top-settings.bottom<14,'filters anchored under settings');
     click('closeFilters');
     const toggle=buttons[1];
     click('winMaximize');await wait(()=>toggle.title==='还原');
     expect(await window.quotaDesktop.titlebar.maximized(),'native maximize');
     click('winMaximize');await wait(()=>toggle.title==='最大化');
     expect(!await window.quotaDesktop.titlebar.maximized(),'native restore');
     const doubleClick=el=>el.dispatchEvent(new MouseEvent('mousedown',{button:0,detail:2,bubbles:true}));
     doubleClick(document.getElementById('pageTitle'));await wait(()=>toggle.title==='还原');
     doubleClick(header);await wait(()=>toggle.title==='最大化');
     await log('integrated titlebar: native maximize, restore, double-click and filter alignment');
     const minimized=log('MINIMIZE');
     click('winMinimize');await minimized;
   }
   expect(document.documentElement.scrollWidth<=document.documentElement.clientWidth+1,'no page overflow');
   expect(document.querySelectorAll('.metric').length===4,'four metrics');
   const reset=document.getElementById('resetTime');
   expect(reset.closest('#filters')&&!reset.hidden&&document.getElementById('resetAt').textContent===dt(list()[0].end),'reset in top filter row');
   expect(!document.querySelector('[data-kpi=remaining] .metricNote'),'no duplicate reset note');
   const todayLabel=document.getElementById('todayUsage');
   expect(!todayLabel.hidden&&todayLabel.nextElementSibling===reset&&todayLabel.getBoundingClientRect().right<reset.getBoundingClientRect().left,'today before reset');
   expect(!document.querySelector('[data-kpi=n] .metricNote'),'no duplicated daily token label');
   const mini=document.querySelector('.mini i');
   expect(mini&&Math.abs(mini.getBoundingClientRect().width/mini.parentElement.getBoundingClientRect().width-.05)<.015,'weekly progress width');
   const bar=document.querySelector('.bar .column');
   expect(bar&&bar.offsetHeight>3,'period chart height');
   expect(list().length===2&&document.querySelectorAll('#rows tr').length===2,'one real reset per window');
   expect(list()[0].rollingZero?.count===5&&!list()[0].rollingZero?.pending,'rolling zeros merged');
   document.querySelector('#rows [aria-label$="明细"]').click();
   expect(document.getElementById('content').innerText.includes('首次观测归零'),'observed reset details');
   click('close');
   await log('rolling zero snapshots merged, reset history and detail verified');
   click('toggleChart');expect(document.getElementById('plot').hidden,'collapse chart');
   click('toggleChart');expect(!document.getElementById('plot').hidden,'expand chart');
   expect(['calendar','compareModel'].every(id=>document.getElementById(id).closest('header')),'header shortcuts');
   for(const id of ['remaining','money','est','n']){
     const button=document.querySelector('[data-kpi="'+id+'"]');button.click();
     if(id==='remaining'){
       expect(document.getElementById('chartMode').value==='remaining'&&document.querySelectorAll('#plot .bar').length===2,'remaining bars');
       const col=document.querySelector('#plot .bar:last-child .column');
       expect(Math.abs(col.offsetHeight/col.parentElement.offsetHeight-.95)<.015,'remaining bar percentage');
     }
     expect(button.getAttribute('aria-pressed')==='true'&&document.getElementById('plot').children.length,'metric '+id);
   }
   for(const id of ['models','mix','records']){
     document.querySelector('[data-tab="'+id+'"]').click();
     expect(document.querySelector('#rows tr'),'table '+id);
     expect(await exportDetails(),'native CSV '+id);
   }
   click('historyTab');expect(document.querySelectorAll('#rows tr').length===1,'closed history');
   click('overviewTab');
   await log('overview ready: metric selection, ledger tabs, native CSV exports, history and collapse');
   click('compareModel');expect(document.getElementById('modelCompare').open,'compare');click('cmpClose');
   click('calendar');expect(document.querySelector('.calday'),'calendar');click('close');openCalendar(true);expect(document.querySelector('.nextreset'),'forecast');click('close');await log('calendar and comparison');
   const priorFeed=publicFeed,personalEnd=list()[0].end;
   const post={id:'x:200000017',stage:'planned',t:Date.now(),quote:'We will reset again tomorrow',wording:'明天重置',origin:'公开转引'};
   receiveSignals({status:'ok',snapshot:Date.now(),events:[post],active:null,statement:{id:post.id,t:post.t,text:post.wording}});
   expect(document.querySelector('.signalSummary').textContent==='明天重置'&&!countdown(),'untimed strip');
   click('openSignals');
   expect(document.querySelector('#tiboInfo h3').textContent==='明天重置'&&document.querySelector('.quote').textContent===post.quote,'untimed details');
   expect(!upcoming()&&list()[0].end===personalEnd&&Object.keys(signalCalendar()).join()===isoDay(post.t),'no inferred reset');
   click('close');receiveSignals(priorFeed);await log('quote displayed without inferred reset or countdown');
   click('options');await optionsReady;
   const pin=document.getElementById('pinOption');
   expect(pin&&optionsState?.pinned===true&&pin.checked,'initial pin state');
   const pref=document.getElementById('motionMode');
   expect(pref&&pref.value==='standard','default animation setting');
   for(const mode of ['reduced','off','standard']){
     pref.value=mode;pref.dispatchEvent(new Event('change'));
     await wait(()=>optionsState?.motion===mode);
     expect(motion.preference===mode,'apply '+mode);
     if(mode==='off')expect(document.getAnimations().length===0,'no animations when off');
   }
   await log('motion preferences: standard, reduced, off and back');
   click('pinOption');await wait(()=>optionsState?.pinned===false&&!pin.checked);
   await log('strip unpinned');
   click('pinOption');await wait(()=>optionsState?.pinned===true&&pin.checked);
   await log('strip pinned again');
   const compact=document.getElementById('compactOption');
   expect(compact&&optionsState?.compact===false&&!compact.checked,'initial compact state');
   click('compactOption');await wait(()=>optionsState?.compact===true&&compact.checked);
   click('compactOption');await wait(()=>optionsState?.compact===false&&!compact.checked);
   click('close');
   await log('compact mode');click('projectTab');
   const select=(id,value)=>{const el=document.getElementById(id);el.value=value;el.dispatchEvent(new Event('change',{bubbles:true}))};
   const openTab=name=>document.querySelector('[data-view="'+name+'"]').click();
   select('pTime','all');
   expect(document.querySelector('[data-stat=n] .big').textContent==='1,440','all project tokens');
   document.querySelector('.pDrill').click();
   const stats=Array.from(document.querySelectorAll('[data-stat]')).map(el=>el.dataset.stat);
   expect(stats.join()==='n,requests,cache,heat'&&!document.querySelector('[data-view=heat]'),'project metric and heat tabs');
   for(const id of ['requests','cache','n']){
     document.querySelector('[data-stat="'+id+'"]').click();
     expect(document.querySelector('#pPlot .bar'),'trend '+id);
     const point=document.querySelector('#pPlot .bar:last-child');
     point.dispatchEvent(new Event('pointerover',{bubbles:true}));
     const tip=document.getElementById('tip').textContent.split('\n');
     expect(tip.length===2&&tip[1].includes({requests:'次请求',cache:'%',n:'Token'}[id]),'single metric tooltip '+id);
     expect(!!document.querySelector('.cacheCurve')===(id==='cache'),'cache line only');
   }
   select('pTime','24h');
   expect(document.querySelectorAll('#pPlot .bar').length===24,'24 hourly positions');
   openTab('detail');expect(await document.getElementById('pExport').onclick(),'usage CSV');
   const priorProject=document.getElementById('pSelect').value;
   document.querySelector('[data-stat=heat]').click();
   expect(document.querySelector('#pPlot .pHeat')&&!document.querySelector('#pPlot .bar')&&document.querySelectorAll('#pTabs button').length===3,'independent heatmap');
   document.querySelector('.pRank').click();
   expect(document.getElementById('pTableScope').textContent.includes(document.querySelector('.pDay[aria-pressed=true]').dataset.day),'date filters the table');
   expect(await document.getElementById('pHeatExport').onclick(),'heatmap CSV');
   function checkCalendar(count){
     const grid=document.querySelector('#pGrid');
     const days=Array.from(grid.querySelectorAll('.pDay'));
     const weeks=grid.querySelectorAll('.pWeek').length;
     const boxes=days.map(d=>d.getBoundingClientRect());
     const columns=new Set(boxes.map(b=>Math.round(b.left)));
     const rows=new Set(boxes.map(b=>Math.round(b.top)));
     expect(days.length===count&&columns.size===weeks&&rows.size===7,'calendar grid '+count+' days, '+columns.size+' columns by '+rows.size+' rows');
     expect(boxes.every(b=>b.width>=9&&b.height>=12&&b.width<4*b.height)&&grid.offsetHeight<270,'calendar cell geometry');
     expect(grid.querySelectorAll('[aria-pressed=true]').length===1,'calendar selection');
   }
   expect(document.getElementById('projectOrder').value==='7','default recent week ranking');
   document.querySelector('[data-format=exact]').click();
   expect(document.querySelector('.pDailyParts')&&document.querySelector('.pExact .pDaily'),'exact day breakdown');
   document.querySelector('[data-format=short]').click();
   await log('recent project order and day format controls');
   checkCalendar(182);
   const range=document.getElementById('pRange');
   range.value='year';range.dispatchEvent(new Event('change'));
   checkCalendar(365);
   range.value='half';range.dispatchEvent(new Event('change'));
   click('pToday');checkCalendar(182);
   await log('calendar grid verified, 26 weeks and 365 days');
   document.querySelector('[data-stat=n]').click();
   expect(document.getElementById('pTime').value==='24h'&&document.getElementById('pSelect').value===priorProject&&document.querySelectorAll('#pPlot .bar').length===24,'restore trend after heatmap');
   select('pTime','today');expect(document.querySelector('#pQuota').textContent.includes('今日占周额度'),'weekly share');
   select('pTime','all');openTab('model');click('filterSettings');click('pCostToggle');click('closeFilters');
   expect(document.querySelector('.pField-usd').textContent==='¥0.10','price');
   document.querySelector('.pDrill').click();
   expect(document.querySelector('#pageTitle').textContent==='模型分析'&&document.querySelector('#pResult .pShare').textContent==='100.0%','shares');
   expect(document.querySelector('[data-stat=usd]'),'model cost metric');
   document.querySelector('.pDrill').click();click('pCostToggle');
   await log('analysis: linked time, project/model, 24h chart, usage details and exports');
   await document.getElementById('export').onclick();
   await log('project export');const time=data.meta.updated;click('reload');await wait(()=>data.meta.updated>time);
   localStorage.setItem('smoke-reopen','1');await log('REOPEN');
   if(window.quotaDesktop.titlebar)click('winClose');
 }catch(e){await log('FAIL '+String(e).slice(0,140))}
});
