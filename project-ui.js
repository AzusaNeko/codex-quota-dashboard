const projectPage=(()=>{
 const host=$('projectPane'),M=projectMath;
 let key='all',period='half',mode='total',day='',include=true,query='',enabled=false;
 let summary,focus,chart,today,resize,showCost=false,weekUsage,accountLabel;
 function weekLine(key,model='',headline=false){
   const {n,pc}=weekUsage.read(key,model);
   const value=pc==null?(weekUsage.available?'样本不足':'暂无数据'):pc>0&&pc<.01?'＜0.01%':pc.toFixed(2)+'%';
   const detail=accountLabel+' · '+(pc==null?'本轮暂无足够的满周估算样本':
     '今日在本轮匹配到 '+num(n)+' Token ÷ 估算满周 '+num(Math.round(weekUsage.full))+' Token。仅估算本机已匹配用量。');
   return '<small class="pWeekShare" title="'+esc(detail)+'">'+(headline&&pc==null?'—':(pc>0&&pc>=.01?'约 ':'')+value)+'</small>';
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
 let reverse=false,modelKey='';
 const modelName=m=>m==='unknown'?'未识别模型':m;
 let modelScope='total',byCost=false;
 const percent=r=>r==null?'—':r>0&&r<.001?'＜0.1%':(r*100).toFixed(1)+'%';
 function showModels(){
   const scopes={total:['累计','',today],today:['今日',today,today],past:['历史','',M.shift(today,-1)],
     range:['日历区间',chart.start,chart.stop],picked:['选中日 '+dateLabel(day),day,day]};
   const [title,start,stop]=scopes[modelScope];
   const {rows,total}=reverse?M.compareProjects(summary,start,stop,showCost&&byCost):M.compareModels(focus.price,start,stop,showCost&&byCost);
   const dimension=reverse?'项目':'模型';
   const exportTitle=reverse?'项目分布':'模型对比';
   const rowLabel=(a,i)=>{
     const name=reverse?a.name:modelName(a.model);
     return '<button class="pDrill" data-row="'+i+'" title="'+(reverse?'查看项目':'查看模型')+' '+esc(name)+'">'+esc(name)+'</button>';
   };
   const note=showCost?' · 标准 API 等值 · 1 美元 ≈ '+fx+' 元':'';
   const qty=n=>'<td class="num" title="'+num(n)+' Token">'+fmt(n)+'</td>';
   const share=(v,style)=>'<td class="num"><div class="pShare '+style+'"><i><b data-bar-width="'+((v||0)*100)+'"></b></i>'+percent(v)+'</div></td>';
   const grouped=$('pBreakdown');
   grouped.innerHTML=`<summary>${reverse?'模型在各项目的分布':'模型分布'} <span>${rows.length} 个${dimension} · ${title} ${fmt(total.n)} Token${note}</span>${showCost&&total.unknown?'<strong>'+fmt(total.unknown)+' Token 未计价</strong>':''}</summary>
   <div class="between pModelTools"><div class="pSegments">${Object.entries(scopes).map(([id,[caption]])=>'<button data-span="'+id+'" aria-pressed="'+(modelScope===id)+'">'+caption+'</button>').join('')}</div>
   <div class="toolbar">${showCost?'<select aria-label="'+dimension+'排序" id="pOrder"><option value="n">按 Token 排序</option><option value="usd">按费用排序</option></select>':''}
   <button id="pModelCSV" class="link" ${rows.length?'':'disabled'}>导出${exportTitle}</button></div></div>
   <div class="tablewrap pModels${reverse?' pDistribution':''}"><table><thead><tr><th>${dimension}</th><th class="num">总 Token</th><th class="num">${reverse?'占该模型用量':'用量占比'}</th>${modelScope==='today'?'<th class="num">占周额度</th>':''}${showCost?'<th class="num">API 等值</th><th class="num">费用占比</th>':''}<th class="num">普通输入</th><th class="num">缓存输入</th><th class="num">输出</th><th class="num">请求数</th></tr></thead>
   <tbody>${rows.map((a,i)=>'<tr><td><span class="pRankNo">'+(i+1)+'</span>'+rowLabel(a,i)+'</td>'+qty(a.n)+share(a.share,'')+(modelScope==='today'?'<td class="num">'+weekLine(reverse?a.key:focus.key,a.model)+'</td>':'')+(showCost?'<td class="num">'+priceLine(a)+'</td>'+share(a.costShare,'inCost'):'')+
     (a.requests?qty(a.i)+qty(a.c)+qty(a.o)+'<td class="num">'+num(a.requests)+'</td>':'<td colspan="4">缺少分项</td>')+'</tr>').join('')||'<tr><td class="empty" colspan="'+((showCost?9:7)+(modelScope==='today'?1:0))+'">该时段暂无用量</td></tr>'}</tbody></table></div>
   <p>${esc(focus.name)} · ${start?(start===stop?stop:start+' 至 '+stop):'截至 '+stop} · ${reverse?'占比按该模型在本时段已归属项目的 Token 合计计算，仅列出有用量的项目。':'总 Token 包含普通输入、缓存输入和输出。'}${showCost?'费用占比仅计已定价模型，按标准价逐次折算，含长上下文差价，不含加速、工具和额外缓存写入费。非实际扣款。':''}</p>`;
   sizeBars(grouped);
   for(const b of grouped.querySelectorAll('[data-row]'))b.onclick=()=>{
     const row=rows[Number(b.dataset.row)];
     if(reverse)pickProject(row.key);else pickModel(row.model);
   };
   for(const btn of grouped.querySelectorAll('[data-span]'))btn.onclick=()=>{modelScope=btn.dataset.span;showModels()};
   if(showCost){
     $('pOrder').value=byCost?'usd':'n';
     $('pOrder').onchange=e=>{byCost=e.target.value==='usd';showModels()};
   }
   $('pModelCSV').onclick=()=>{
     const csv=[['项目名称',reverse?'所选模型':'模型','范围','起始日','截止日','总Token',reverse?'占该模型已归属用量':'用量占比','普通输入','缓存输入','输出','请求数','含推断工作树']];
     if(showCost)csv[0].push('API等值（元）','已计价费用占比','未计价Token','美元兑人民币汇率');
     if(modelScope==='today')csv[0].push(...quotaColumns);
     for(const a of rows){
       const line=[reverse?a.name:focus.name,a.model,title,start,stop,a.n,(a.share*100).toFixed(4)+'%',...(a.requests?[a.i,a.c,a.o,a.requests]:['','','','']),include?'是':'否'];
       if(showCost)line.push(amount(a)===null?'':amount(a).toFixed(4),a.costShare==null?'':(a.costShare*100).toFixed(4)+'%',a.unknown,fx);
       if(modelScope==='today')line.push(...quotaFields(reverse?a.key:focus.key,a.model));
       csv.push(line);
     }
     return saveCsv(csv,exportTitle);
   };
 }
 function keepVisible(cell){
   if(!cell)return;
   const sc=$('pScroller'),x=cell.getBoundingClientRect(),p=sc.getBoundingClientRect();
   if(x.left<p.left+31||x.right>p.right-3)sc.scrollLeft+=x.left-p.left-p.width*.5;
 }
 const dateLabel=d=>d?d.slice(5).replace('-','/'):'—';
 const dayValue=p=>p.days[day]||0;
 const storageKey='projectUsage.v1';
 const orders=[['7','近 7 天用量'],['1','今日用量'],['30','近 30 天用量'],['last','最近活跃'],['default','项目原顺序']];
 let projectOrder='7',fullNumbers=false;
 const fmt=v=>v?tok(v):'0';
 try{
   const state=JSON.parse(localStorage.getItem(storageKey));
   if(state&&typeof state.key==='string')key=state.key;
   if(state?.range==='year'||state?.range==='half'||/^\d{4}$/.test(state?.range||''))period=state.range;
   if(orders.some(([id])=>id===state?.projectOrder))projectOrder=state.projectOrder;
   fullNumbers=state?.fullNumbers===true;
   include=state?.include!==false;
   showCost=state?.showCost===true;
   reverse=state?.reverse===true;
   if(typeof state?.modelKey==='string')modelKey=state.modelKey;
 }catch{}
 function remember(){
   try{localStorage.setItem(storageKey,JSON.stringify({key,range:period,include,showCost,reverse,modelKey,projectOrder,fullNumbers}))}catch{}
 }
 function switchTo(show,byModel=reverse){
   window.quotaDesktop?.tab(show);
   enabled=show;host.hidden=!show;closeTip();
   if(!show){resize?.disconnect();return}
   if(byModel!==reverse)query='';
   reverse=byModel;pageKey=reverse?'models':'projects';
   remember();syncHeading();render(true);window.scrollTo(0,0);
 }
 function frame(){
   $('projectTools').innerHTML=`<div class="pPickers"><label class="control pSelector" id="projectSelector" hidden></label>
     <label class="control" id="projectOrderWrap" title="项目下拉框排序，按北京时间统计，包含今天" hidden>${icon('sort')}<select id="projectOrder" aria-label="项目列表排序">${orders.map(([id,label])=>'<option value="'+id+'">'+label+'</option>').join('')}</select></label></div>
     <label class="pCheck"><input id="pGuesses" type="checkbox" title="排除时不统计仅按唯一同名目录匹配的旧工作树">含推断工作树</label>
     <label class="pCheck pPriceSwitch"><input id="pCostToggle" type="checkbox" role="switch">显示人民币估算</label>`;
   host.innerHTML='<div id="pContent"></div>';
   $('projectOrder').onchange=e=>{projectOrder=e.target.value;remember();render()};
   $('pCostToggle').onchange=e=>{showCost=e.target.checked;remember();render()};
   $('pGuesses').onchange=e=>{include=e.target.checked;remember();render()};
 }
 function render(resetScroll=false){
   if(!enabled)return;
   $('tip').hidden=true;
   if(!$('pContent'))frame();
   resize?.disconnect();
   const d=data?.projects;
   $('pGuesses').checked=include;$('pCostToggle').checked=showCost;
   $('projectSelector').hidden=!d?.items?.length;
   $('projectOrderWrap').hidden=reverse||!d?.items?.length;
   $('projectOrder').value=projectOrder;
   if(!d||d.status!=='ok'||!d.items.length){
     summary=null;$('export').disabled=true;
     const message=!data?'正在读取本机项目…':d?.status==='missing'?'未找到本地 Codex 项目索引。请确认已在这台电脑使用 Codex 桌面应用。':d?.status==='ok'?'还没有登记本机项目。':'项目索引暂时不可用，其他额度统计不受影响。请稍后刷新。';
     $('pContent').innerHTML='<div class="empty panel">'+message+'</div>';return;
   }
   const priorDay=today;
   today=stamp(now()).slice(0,10);
   // Keep models with inferred-only usage selectable even when estimates are hidden.
   const full=M.build(d,today,true);
   const models=M.compareModels(full.all.price,'',today).rows;
   if(!models.some(x=>x.model===modelKey))modelKey=models[0]?.model||'';
   if(reverse&&!modelKey){
     summary=null;$('projectSelector').hidden=true;$('export').disabled=true;
     $('pContent').innerHTML='<div class="empty panel">尚无已归属项目的模型用量。</div>';return;
   }
   summary=reverse||!include?M.build(d,today,include,reverse?modelKey:''):full;
   focus=reverse?summary.all:summary.list.find(p=>p.key===key)||summary.all;
   if(reverse)focus.name=modelName(modelKey);else key=focus.key;
   const context=reverse?'model:'+modelKey:key;
   const activePeriod=list()[0];
   accountLabel=$('account').selectedOptions[0]?.textContent||(activePeriod?plan(activePeriod):'未选择账号');
   weekUsage=M.weekUsage(activePeriod,now(),include,reverse?modelKey:'');
   const quotaNote=weekUsage.ready?'估算满周 '+fmt(weekUsage.full)+' Token · '+quality(activePeriod):
     weekUsage.available?'满周样本不足':'暂无有效周额度数据';
   const year=today.slice(0,4);
   const years=[...new Set([year,...Object.keys(full.all.days).map(s=>s.slice(0,4))])].sort().reverse();
   if(/^\d{4}$/.test(period)&&!years.includes(period))period='half';
   chart=M.calendar(focus.days,today,period);
   if(!day||day===priorDay||day<chart.start||day>chart.stop)day=chart.stop;
   const activeCount=summary.list.filter(p=>p.total).length;
   const prev=$('pScroller')?.scrollLeft,oldTable=$('pRowsWrap')?.scrollTop||0;
   const wasSearching=document.activeElement===$('pQuery'),caret=$('pQuery')?.selectionStart;
   const option=(v,s)=>'<option value="'+esc(v)+'">'+esc(s)+'</option>';
   const card=(label,v,more,price)=>`<div class="pCard"><small>${label}</small><div class="big" title="${num(v)} Token">${tok(v,true)}</div>${priceLine(price)}<small>${more}</small></div>`;
   $('projectSelector').innerHTML=icon(reverse?'layers':'folder')+`<select id="pSelect" aria-label="${reverse?'查看模型':'查看项目'}">${reverse?models.map(m=>option(m.model,modelName(m.model))).join(''):option('all','全部项目')+M.pickerOrder(summary.list,today,projectOrder).map(x=>option(x.key,x.name)).join('')}</select>`;
   const stats=reverse||key==='all'?activeCount+' / '+summary.list.length+' 个项目有用量':focus.count+' 个活跃日 · 最近 '+(focus.last||'暂无记录');
   $('pContent').innerHTML=`<section class="panel projectPanel">
   <div class="pSummary">
     ${card('今日 Token',focus.today,today,focus.price.today)}${card('历史 Token',focus.past,'截至 '+M.shift(today,-1),focus.price.past)}
     ${card('累计 Token',focus.total,stats,focus.price.total)}
     <div class="pCard pWeekCard"><small>今日占周额度（估算）</small>${weekLine(focus.key,'',true)}<small>${weekUsage.ready?'':(weekUsage.available?'样本不足 · ':'暂无数据 · ')}${esc(accountLabel)}</small></div>
   </div>
   <div class="pWeekNote"><span>本机全部账号 · 仅已登记项目</span><span title="${esc(quotaNote)}">周额度仅按所选账号本轮用量估算 · ${esc(quotaNote)}</span></div>
   <div class="pHeat"><div class="between pHeatHead"><div><h2>用量热力图</h2><p id="pCaption">${esc(focus.name)} · ${chart.keys.length} 个活跃日 · 区间用量 ${fmt(chart.total)} Token</p></div>
   <div class="toolbar"><button id="pToday" class="btn">今天</button><label class="control">${icon('calendar')}<select id="pRange" aria-label="日历范围">${option('half','近 26 周')+option('year','近 365 天')+years.map(y=>option(y,y+' 年')).join('')}</select></label></div></div>
   <div class="pHeatBody"><div class="pCells"><div id="pScroller"><div class="pGrid ${chart.n>30?'pAnnual':''}" id="pGrid"></div></div>
   <div class="between pLegend"><span>按有用量的日期分档 · 选择日期查看项目排名</span><span>少 ${[0,1,2,3,4].map(l=>'<i class="pLevel'+l+'"></i>').join('')} 多</span></div>
   </div><div id="pFocus"></div></div></div></section>
   <details id="pBreakdown" class="panel" ${($('pBreakdown')?.dataset.key===context?$('pBreakdown').open:true)?'open':''} data-key="${esc(context)}"></details>
   <section class="panel pTable"><div class="between rowhead"><h2>${reverse?esc(focus.name)+' · ':''}项目明细<span class="count" id="pCount"></span></h2><div class="toolbar">
   <input id="pQuery" type="search" placeholder="搜索项目" aria-label="搜索项目"><select id="pSort" aria-label="项目排序">
   ${option('total','按累计用量')+option('today','按今日用量')+option('weekShare','按今日占周额度')+option('past','按历史用量')+option('picked','按选中日用量')+option('last','按最近活跃')}</select></div></div>
   <div id="pRowsWrap" class="tablewrap"><table><thead><tr><th>项目名称</th><th class="num">今日 Token</th><th class="num">今日占周额度</th><th class="num">历史 Token</th><th class="num">累计 Token</th><th class="num" id="pPickedHead"></th><th class="num">活跃天数</th><th>峰值日期</th></tr></thead><tbody id="pRows"></tbody></table></div></section>
   <div class="pFoot">本机项目合计含归档记录，排除自动审查。所有模型中未归属项目的 ${fmt(d.excluded)} Token 不计入项目合计。${focus.guessed?'累计用量中'+(include?'含':'已排除')+'按唯一目录名推断的工作树用量 '+fmt(focus.guessed)+' Token。':''}开发强度按每日 Token 统计，不代表实际工时。只展示项目级汇总。</div>`;
   if(reverse){
     const heat=$('pContent').querySelector('.pHeat');
     heat.classList.add('panel');$('pBreakdown').after(heat);
   }
   $('pSelect').title=focus.name;
   $('pSelect').value=reverse?modelKey:key;$('pRange').value=period;$('pSort').value=mode;$('pQuery').value=query;
   $('pSelect').onchange=e=>reverse?pickModel(e.target.value):pickProject(e.target.value);
   $('pRange').onchange=e=>{period=e.target.value;day='';remember();render(true)};
   $('pToday').onclick=()=>{period='half';day=today;remember();render(true)};
   $('pSort').onchange=e=>{mode=e.target.value;table()};
   $('pQuery').oninput=e=>{query=e.target.value;table()};
   if(wasSearching){$('pQuery').focus({preventScroll:true});$('pQuery').setSelectionRange(caret,caret)}
   drawCalendar();detail();showModels();table();$('pRowsWrap').scrollTop=oldTable;
   const scroll=$('pScroller');scroll.scrollLeft=resetScroll||prev==null?scroll.scrollWidth:prev;
   const ensure=()=>keepVisible(scroll.querySelector('[aria-pressed=true]'));
   ensure();resize=new ResizeObserver(ensure);resize.observe(scroll);
 }
 function pickModel(id){
   modelKey=id;query='';switchTo(true,true);
   window.scrollTo(0,0);
 }
 function pickProject(id){
   if(reverse)query='';
   key=id;switchTo(true,false);
   window.scrollTo(0,0);
 }
 function pickDay(d,rank=false){
   if(!d)return;
   day=d;
   if(rank){mode='picked';$('pSort').value=mode}
   const grid=$('pGrid');
   grid.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed','false');
   const cell=grid.querySelector('[data-day="'+day+'"]');
   cell?.setAttribute('aria-pressed','true');
   keepVisible(cell);
   detail();showModels();table();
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
   const grid=$('pGrid');grid.innerHTML=html;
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
   $('pFocus').innerHTML=`<div class="between pFocusTop"><strong>${day}</strong>
    <div class="segments" role="group" aria-label="用量显示方式">
     <button data-format="short" aria-pressed="${!fullNumbers}" title="按万、亿显示">简写</button>
     <button data-format="exact" aria-pressed="${fullNumbers}" title="显示完整数字和用量分项">详情</button>
    </div></div>
   <div class="pDaily" title="${num(v)} Token">${daily} <em>Token</em>${priceLine(focus.price.days[day])}</div>
   <small class="pDailyRank">${ranking<0?'当日无记录':'区间第 '+(ranking+1)+' 位'}</small>
   ${breakdown}<div class="pRankTitle">用量最高的日期</div>
   ${best.map((d,i)=>`<button class="pRank" data-peak="${d}" title="${d} · ${num(focus.days[d])} Token"><span>${i+1}</span>${dateLabel(d)}<i><b data-bar-width="${focus.days[d]*100/focus.days[best[0]]}"></b></i><strong>${fullNumbers?num(focus.days[d]):fmt(focus.days[d])}</strong></button>`).join('')||'<small>该区间暂无记录</small>'}`;
   sizeBars($('pFocus'));
   $('pFocus').onclick=e=>{
     const format=e.target.closest('[data-format]');
     if(format){
       fullNumbers=format.dataset.format==='exact';remember();detail();
       $('pFocus').querySelector('[aria-pressed=true]').focus({preventScroll:true});return;
     }
     const b=e.target.closest('[data-peak]');if(b)pickDay(b.dataset.peak,true);
   };
 }
 function listed(){
   const score=x=>mode==='weekShare'?weekUsage.read(x.key).n||0:mode==='picked'?dayValue(x):mode==='last'?(Date.parse(x.last)||0):x[mode];
   return summary.list.filter(p=>p.name.toLowerCase().includes(query.trim().toLowerCase())).sort((a,b)=>score(b)-score(a)||b.total-a.total||a.name.localeCompare(b.name,'zh-CN'));
 }
 function table(){
   const entries=listed(),max=Math.max(1,...entries.map(p=>p.total));
   $('pCount').textContent=entries.length+' 个项目';
   $('pPickedHead').textContent='选中日 '+dateLabel(day);
   const column=(n,a)=>'<td class="num" title="'+num(n)+' Token">'+fmt(n)+priceLine(a)+'</td>';
   $('pRows').innerHTML=entries.map(p=>`<tr class="${!reverse&&key===p.key?'pSelected':''}" data-pkey="${esc(p.key)}">
    <td><button class="pName" title="查看 ${esc(p.name)} 的日历">${esc(p.name)}</button><div class="pMeter"><i data-bar-width="${100*p.total/max}"></i></div></td>
    ${column(p.today,p.price.today)}<td class="num">${weekLine(p.key)}</td>${column(p.past,p.price.past)}${column(p.total,p.price.total)}${column(dayValue(p),p.price.days[day])}
    <td class="num">${p.count}</td><td>${p.peak?'<button class="link" data-peak="'+p.peak+'">'+p.peak+'</button>':'—'}</td></tr>`).join('')||'<tr><td colspan="8" class="empty">没有匹配的项目</td></tr>';
   sizeBars($('pRows'));
   $('pRows').onclick=e=>{
     const row=e.target.closest('[data-pkey]');if(!row)return;
     if(e.target.dataset.peak){day=e.target.dataset.peak;period=day.slice(0,4);mode='picked'}
     pickProject(row.dataset.pkey);
   };
 }
 const quotaColumns=['周额度账号','今日在本轮计入Token','估算满周Token','今日占周额度（估算）'];
 function quotaFields(key,model=''){
   const {n,pc}=weekUsage.read(key,model);
   return [accountLabel,n??'',weekUsage.full?Math.round(weekUsage.full):'',pc===null?'':pc.toFixed(4)+'%'];
 }
 async function download(){
   if(!summary)return;
   const entries=reverse||key==='all'?summary.list:[focus];
   const out=[['项目名称','统计日（北京时间）','今日Token','历史Token（今天以前）','累计Token','活跃天数','峰值日期','按日日期','当日Token','含推断工作树']];
   if(reverse)out[0].push('所选模型');
   if(showCost)out[0].push('今日API等值（元）','历史API等值（元）','累计API等值（元）','当日API等值（元）','累计未计价Token','当日未计价Token','美元兑人民币汇率');
   const value=a=>amount(a)===null?'':amount(a).toFixed(4);
   out[0].push(...quotaColumns);
   for(const p of entries){
     const days=Object.keys(p.days).sort().reverse();
     for(const [i,d] of (days.length?days:['']).entries()){
       out.push([p.name,today,...(i===0?[p.today,p.past,p.total,p.count,p.peak]:['','','','','']),d,p.days[d]||0,include?'是':'否']);
       if(reverse)out.at(-1).push(modelKey);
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
 return {render,switchTo,download};
})();
